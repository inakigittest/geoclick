"""IRepositorio on Supabase: PostgREST over HTTP with the secret key (server only)."""

import json
from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Any, Literal, Protocol
from urllib.parse import quote
from uuid import UUID

import httpx
from pydantic import BaseModel

from .config import Settings

TIMEOUT_S = 5.0
BUCKET = "resultados"


class Perfil(BaseModel):
    """The caller's account, as the API needs it to decide what they may do."""

    id: UUID
    nombre: str
    correo: str
    tipo_cuenta: Literal["persona", "organizacion"]
    rol: Literal["usuario", "admin_org", "admin"]
    estado: Literal["pendiente_pago", "activa", "suspendida"]
    organizacion_id: UUID | None
    saldo_creditos: int
    tipo_usuario: Literal["normal", "avanzado"]
    area_max_km2: float


class DatabaseError(Exception):
    """The database did not answer as expected; the caller turns it into a 503."""


class ProviderExists(Exception):
    """A provider with that name is already there."""


class Rejected(Exception):
    """A rejection raised by privado.rechazar: its code, its data and a sentence in Spanish."""

    def __init__(self, code: str, data: dict[str, Any], hint: str) -> None:
        super().__init__(code)
        self.code = code
        self.data = data
        self.hint = hint


@dataclass(frozen=True)
class Request:
    """A query as the frontend asks for it (NewQuery), in the database's terms."""

    area: dict[str, Any]
    date_from: date
    date_to: date
    services: list[str]
    compare: tuple[date, date] | None = None

    def rpc_args(self, user_id: UUID) -> dict[str, Any]:
        return {
            "p_perfil": str(user_id),
            "p_area": self.area,
            "p_desde": self.date_from.isoformat(),
            "p_hasta": self.date_to.isoformat(),
            "p_servicios": self.services,
            "p_comparar_desde": self.compare[0].isoformat() if self.compare else None,
            "p_comparar_hasta": self.compare[1].isoformat() if self.compare else None,
        }


class Database(Protocol):
    async def ping(self) -> bool: ...

    async def get_profile(self, user_id: UUID) -> Perfil | None: ...

    async def review_query(self, user_id: UUID, request: Request) -> dict[str, Any]: ...

    async def reserve_query(self, user_id: UUID, request: Request) -> UUID: ...

    async def get_query(self, query_id: UUID, user_token: str) -> dict[str, Any] | None: ...

    async def read_json(self, path: str) -> dict[str, Any]: ...

    async def sign(self, paths: list[str], seconds: int, names: dict[str, str] | None = None) -> dict[str, str]: ...

    async def get_report(self, query_id: UUID) -> str | None: ...

    async def insert_provider(self, row: dict[str, Any], user_token: str) -> dict[str, Any]: ...

    async def get_order(self, order_id: UUID, user_token: str) -> dict[str, Any] | None: ...

    async def order_by_token(self, token: str) -> dict[str, Any] | None: ...

    async def register_charge(self, order_id: UUID, token: str, url: str) -> dict[str, Any]: ...

    async def confirm_payment(self, order_id: UUID, approved: bool, reference: str) -> dict[str, Any]: ...

    async def stac_backup(self) -> dict[str, Any] | None: ...


PROFILE_COLUMNS = (
    "id,nombre,correo,tipo_cuenta,rol,estado,organizacion_id,saldo_creditos,"
    "tipo_usuario(codigo,area_max_km2)"
)

ORDER_COLUMNS = "id,estado,modo,pasarela,monto_clp,creditos,url_pago,token_pasarela,expira_en,paquete(nombre)"

PROVIDER_COLUMNS ="id,nombre,tipo,url_base,coleccion,bandas,estado,fallos_seguidos,bloqueado_hasta,probado_en"

QUERY_COLUMNS = (
    "id,area,area_km2,fecha_desde,fecha_hasta,comparar_desde,comparar_hasta,servicios,estado,"
    "cotizacion,creditos_reservados,creditos_cobrados,creada_en,terminada_en,"
    "consulta_producto(estado,mensaje_error,producto(codigo,tarea_codigo),resultado(ruta_storage,expira_en,archivos_borrados_en))"
)


def rejection_of(response: httpx.Response) -> Rejected | None:
    """PostgREST hands a P0001 from privado.rechazar back as message, details and hint."""
    try:
        body = response.json()
    except ValueError:
        return None
    if not isinstance(body, dict) or body.get("code") != "P0001":
        return None
    try:
        data = json.loads(body.get("details") or "{}")
    except ValueError:
        data = {}
    return Rejected(body.get("message", ""), data if isinstance(data, dict) else {}, body.get("hint") or "")


class SupabaseDatabase:
    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        if not settings.configured:
            raise ValueError("Faltan SUPABASE_URL y SUPABASE_SECRET_KEY (ver api/.env.example).")
        self._rest = f"{settings.supabase_url}/rest/v1"
        self._storage = f"{settings.supabase_url}/storage/v1"
        # New Supabase keys go in the apikey header; the gateway turns them into the service role.
        self._headers = {"apikey": settings.supabase_secret_key or ""}
        self._client = client

    async def ping(self) -> bool:
        """Reads the one-row price settings: proves the database answers and the key is valid."""
        try:
            response = await self._client.get(
                f"{self._rest}/parametro_precio",
                params={"select": "id"},
                headers=self._headers,
                timeout=TIMEOUT_S,
            )
        except httpx.HTTPError:
            return False
        return response.status_code == 200 and response.json() == [{"id": True}]

    async def get_profile(self, user_id: UUID) -> Perfil | None:
        try:
            response = await self._client.get(
                f"{self._rest}/perfil",
                params={"select": PROFILE_COLUMNS, "id": f"eq.{user_id}"},
                headers=self._headers,
                timeout=TIMEOUT_S,
            )
        except httpx.HTTPError as error:
            raise DatabaseError("perfil: sin conexión") from error
        if response.status_code != 200:
            raise DatabaseError(f"perfil: estado {response.status_code}")
        rows = response.json()
        if not rows:
            return None
        row = rows[0]
        tipo = row.pop("tipo_usuario")
        return Perfil(**row, tipo_usuario=tipo["codigo"], area_max_km2=tipo["area_max_km2"])

    async def _rpc(self, name: str, args: dict[str, Any]) -> Any:
        try:
            response = await self._client.post(f"{self._rest}/rpc/{name}", json=args, headers=self._headers, timeout=TIMEOUT_S)
        except httpx.HTTPError as error:
            raise DatabaseError(f"{name}: sin conexión") from error
        if response.status_code == 200:
            return response.json()
        rejected = rejection_of(response)
        if rejected:
            raise rejected
        raise DatabaseError(f"{name}: estado {response.status_code}")

    async def review_query(self, user_id: UUID, request: Request) -> dict[str, Any]:
        return await self._rpc("revisar_consulta", request.rpc_args(user_id))

    async def reserve_query(self, user_id: UUID, request: Request) -> UUID:
        row = await self._rpc("reservar_consulta", request.rpc_args(user_id))
        return UUID(row["id"])

    async def get_query(self, query_id: UUID, user_token: str) -> dict[str, Any] | None:
        """Read as the person, not with the secret key: RLS decides what they may see (CP-13)."""
        try:
            response = await self._client.get(
                f"{self._rest}/consulta",
                params={"select": QUERY_COLUMNS, "id": f"eq.{query_id}"},
                headers={**self._headers, "Authorization": f"Bearer {user_token}"},
                timeout=TIMEOUT_S,
            )
        except httpx.HTTPError as error:
            raise DatabaseError("consulta: sin conexión") from error
        if response.status_code != 200:
            raise DatabaseError(f"consulta: estado {response.status_code}")
        rows = response.json()
        return rows[0] if rows else None

    async def read_json(self, path: str) -> dict[str, Any]:
        """A JSON file of the private bucket (a product's producto.json), read with the secret key."""
        response = await self._client.get(f"{self._storage}/object/{BUCKET}/{path}", headers=self._headers, timeout=TIMEOUT_S)
        if response.status_code != 200:
            raise DatabaseError(f"storage {path}: estado {response.status_code}")
        return response.json()

    async def sign(self, paths: list[str], seconds: int, names: dict[str, str] | None = None) -> dict[str, str]:
        """Signed URLs for files of the private bucket, valid `seconds`, in one request. A path in `names` comes
        as an attachment with that name (a cross-origin link ignores the download attribute)."""
        response = await self._client.post(
            f"{self._storage}/object/sign/{BUCKET}", json={"expiresIn": seconds, "paths": paths}, headers=self._headers, timeout=TIMEOUT_S
        )
        if response.status_code != 200:
            raise DatabaseError(f"storage sign: estado {response.status_code}")
        names = names or {}
        return {
            item["path"]: f"{self._storage}{item['signedURL']}" + (f"&download={quote(names[item['path']])}" if item["path"] in names else "")
            for item in response.json()
            if item.get("signedURL")
        }

    async def insert_provider(self, row: dict[str, Any], user_token: str) -> dict[str, Any]:
        """Adds a provider as the person: RLS lets only the admin (step 9.3)."""
        try:
            response = await self._client.post(
                f"{self._rest}/proveedor",
                params={"select": PROVIDER_COLUMNS},
                json=row,
                headers={**self._headers, "Authorization": f"Bearer {user_token}", "Prefer": "return=representation"},
                timeout=TIMEOUT_S,
            )
        except httpx.HTTPError as error:
            raise DatabaseError("proveedor: sin conexión") from error
        if response.status_code == 409:
            raise ProviderExists(row["nombre"])
        if response.status_code != 201:
            raise DatabaseError(f"proveedor: estado {response.status_code}")
        return response.json()[0]

    async def _select_one(self, table: str, params: dict[str, str], user_token: str | None = None) -> dict[str, Any] | None:
        headers = {**self._headers, "Authorization": f"Bearer {user_token}"} if user_token else self._headers
        try:
            response = await self._client.get(f"{self._rest}/{table}", params=params, headers=headers, timeout=TIMEOUT_S)
        except httpx.HTTPError as error:
            raise DatabaseError(f"{table}: sin conexión") from error
        if response.status_code != 200:
            raise DatabaseError(f"{table}: estado {response.status_code}")
        rows = response.json()
        return rows[0] if rows else None

    async def get_order(self, order_id: UUID, user_token: str) -> dict[str, Any] | None:
        """A payment order read as the person: RLS shows only their own (step 10.2)."""
        return await self._select_one("orden_pago", {"select": ORDER_COLUMNS, "id": f"eq.{order_id}"}, user_token)

    async def order_by_token(self, token: str) -> dict[str, Any] | None:
        """The order a gateway's token belongs to, read by the server for the gateway's confirmation."""
        return await self._select_one("orden_pago", {"select": ORDER_COLUMNS, "token_pasarela": f"eq.{token}"})

    async def register_charge(self, order_id: UUID, token: str, url: str) -> dict[str, Any]:
        return await self._rpc("registrar_cobro", {"p_orden": str(order_id), "p_token": token, "p_url": url})

    async def confirm_payment(self, order_id: UUID, approved: bool, reference: str) -> dict[str, Any]:
        """Loads the credits once (confirmar_pago, as the server: the only one allowed for a real order)."""
        return await self._rpc("confirmar_pago", {"p_orden": str(order_id), "p_aprobado": approved, "p_referencia": reference})

    async def stac_backup(self) -> dict[str, Any] | None:
        """The STAC catalog chosen as the backup of the recent image (IMG, else NDVI), or None."""
        try:
            response = await self._client.get(
                f"{self._rest}/producto",
                params={
                    "tarea_codigo": "eq.opticalRecent",
                    "select": "id,respaldo:proveedor!producto_respaldo_id_fkey(nombre,tipo,url_base,coleccion)",
                    "order": "id",
                },
                headers=self._headers,
                timeout=TIMEOUT_S,
            )
        except httpx.HTTPError as error:
            raise DatabaseError("producto: sin conexión") from error
        if response.status_code != 200:
            raise DatabaseError(f"producto: estado {response.status_code}")
        return next((row["respaldo"] for row in response.json() if row["respaldo"] and row["respaldo"]["tipo"] == "stac"), None)

    async def get_report(self, query_id: UUID) -> str | None:
        """The path of the query's report while it lasts (30 days), or None."""
        now = datetime.now(UTC).isoformat()
        response = await self._client.get(
            f"{self._rest}/reporte",
            params={"select": "ruta_storage", "consulta_id": f"eq.{query_id}", "expira_en": f"gt.{now}"},
            headers=self._headers,
            timeout=TIMEOUT_S,
        )
        if response.status_code != 200:
            raise DatabaseError(f"reporte: estado {response.status_code}")
        rows = response.json()
        return rows[0]["ruta_storage"] if rows else None
