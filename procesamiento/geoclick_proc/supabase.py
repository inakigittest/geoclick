"""The worker's way into Supabase: PostgREST and Storage over HTTP with the secret key.

The worker's SQL functions (supabase/migrations/…001900_worker.sql) do the writes that must be
atomic; Storage holds the files of each result in the private `resultados` bucket.
"""

from datetime import UTC, date, datetime, timedelta
from typing import Any

import httpx

from .area import Area
from .config import Settings
from .worker import Consulta, Tarea

TIMEOUT_S = 20.0
BUCKET = "resultados"
# A cached result must keep its files at least this long after it is served.
MARGEN_CACHE = timedelta(minutes=10)


class SupabaseError(Exception):
    pass


class Supabase:
    def __init__(self, settings: Settings, client: httpx.Client) -> None:
        if not settings.configured:
            raise SupabaseError("Faltan SUPABASE_URL y SUPABASE_SECRET_KEY.")
        self._url = settings.supabase_url
        # New Supabase keys go in the apikey header; the gateway turns them into the service role.
        self._headers = {"apikey": settings.supabase_secret_key or ""}
        self._client = client

    def _check(self, response: httpx.Response, what: str) -> httpx.Response:
        if response.status_code >= 300:
            raise SupabaseError(f"{what}: {response.status_code} {response.text[:200]}")
        return response

    def rpc(self, name: str, args: dict[str, Any]) -> Any:
        response = self._client.post(f"{self._url}/rest/v1/rpc/{name}", json=args, headers=self._headers, timeout=TIMEOUT_S)
        # A function returning void answers 204 with no body.
        return self._check(response, name).json() if response.content else None

    def select(self, table: str, params: dict[str, str]) -> list[dict[str, Any]]:
        response = self._client.get(f"{self._url}/rest/v1/{table}", params=params, headers=self._headers, timeout=TIMEOUT_S)
        return self._check(response, table).json()

    def upload(self, path: str, data: bytes, content_type: str) -> None:
        response = self._client.post(
            f"{self._url}/storage/v1/object/{BUCKET}/{path}",
            content=data,
            headers={**self._headers, "Content-Type": content_type, "x-upsert": "true"},
            timeout=TIMEOUT_S,
        )
        self._check(response, f"storage {path}")

    def download(self, path: str) -> bytes:
        response = self._client.get(f"{self._url}/storage/v1/object/{BUCKET}/{path}", headers=self._headers, timeout=TIMEOUT_S)
        return self._check(response, f"storage {path}").content

    def files_in(self, folder: str) -> list[str]:
        """The paths of the files in a folder of the bucket (one level)."""
        response = self._client.post(
            f"{self._url}/storage/v1/object/list/{BUCKET}", json={"prefix": folder, "limit": 1000}, headers=self._headers, timeout=TIMEOUT_S
        )
        return [f"{folder}/{item['name']}" for item in self._check(response, f"storage list {folder}").json() if item.get("id")]

    def remove(self, paths: list[str]) -> None:
        response = self._client.request(
            "DELETE", f"{self._url}/storage/v1/object/{BUCKET}", json={"prefixes": paths}, headers=self._headers, timeout=TIMEOUT_S
        )
        self._check(response, "storage delete")


class SupabaseBackend:
    """worker.Backend on Supabase."""

    def __init__(self, supabase: Supabase) -> None:
        self._db = supabase

    def take(self, cola: str, seconds: int, tarea: str | None = None) -> Tarea | None:
        rows = self._db.rpc("tomar_tareas", {"p_cola": cola, "p_cantidad": 1, "p_segundos": seconds, "p_tarea": tarea})
        if not rows:
            return None
        row = rows[0]
        return Tarea(msg_id=row["msg_id"], intentos=row["intentos"], consulta_id=row["consulta_id"], tarea=row["tarea_codigo"], cola=cola)

    def archive(self, cola: str, msg_id: int) -> None:
        self._db.rpc("archivar_tarea", {"p_cola": cola, "p_msg_id": msg_id})

    def query(self, consulta_id: str) -> Consulta | None:
        rows = self._db.select("consulta", {
            "id": f"eq.{consulta_id}",
            "select": "id,area,fecha_desde,fecha_hasta,comparar_desde,comparar_hasta,creditos_cobrados",
        })
        if not rows:
            return None
        row = rows[0]
        compare = None
        if row["comparar_desde"] and row["comparar_hasta"]:
            compare = (date.fromisoformat(row["comparar_desde"]), date.fromisoformat(row["comparar_hasta"]))
        return Consulta(
            id=row["id"],
            area=Area.from_geojson(row["area"]),
            date_from=date.fromisoformat(row["fecha_desde"]),
            date_to=date.fromisoformat(row["fecha_hasta"]),
            compare=compare,
            settled=row["creditos_cobrados"] is not None,
        )

    def cached(self, clave: str) -> str | None:
        """A result whose files still exist, with a margin: one about to expire is not served (step 6.6)."""
        until = (datetime.now(UTC) + MARGEN_CACHE).isoformat()
        rows = self._db.select("resultado", {"clave_cache": f"eq.{clave}", "expira_en": f"gt.{until}", "archivos_borrados_en": "is.null", "select": "id"})
        return rows[0]["id"] if rows else None

    def upload(self, path: str, data: bytes, content_type: str) -> None:
        self._db.upload(path, data, content_type)

    def complete(self, consulta_id: str, tarea: str, productos: list[dict]) -> dict | None:
        return self._db.rpc("completar_tarea", {"p_consulta": consulta_id, "p_tarea": tarea, "p_productos": productos})

    def provider_blocked(self, name: str) -> bool:
        rows = self._db.select("proveedor", {"nombre": f"eq.{name}", "bloqueado_hasta": "gt.now()", "select": "id"})
        return bool(rows)

    def record_provider(self, name: str, ok: bool) -> None:
        self._db.rpc("registrar_proveedor", {"p_nombre": name, "p_ok": ok})

    def backup_source(self, tarea: str) -> dict | None:
        """The first of the task's products (IMG before NDVI) whose backup is a STAC provider."""
        rows = self._db.select("producto", {
            "tarea_codigo": f"eq.{tarea}",
            "select": "id,respaldo:proveedor!producto_respaldo_id_fkey(nombre,tipo,url_base,coleccion,bandas)",
            "order": "id",
        })
        return next((row["respaldo"] for row in rows if row["respaldo"] and row["respaldo"]["tipo"] == "stac"), None)

    def tokens(self) -> list[dict]:
        return self._db.rpc("tokens_sas", {}) or []

    def save_token(self, url: str, token: str, expiry: str) -> None:
        self._db.rpc("guardar_token_sas", {"p_url": url, "p_token": token, "p_expira": expiry})

    def climate_cell(self, lat: float, lon: float) -> dict | None:
        rows = self._db.rpc("clima_celda", {"p_latitud": lat, "p_longitud": lon}) or []
        return rows[0] if rows else None

    def save_climate_cell(self, lat: float, lon: float, cell: dict) -> None:
        self._db.rpc("guardar_clima_celda", {
            "p_latitud": lat, "p_longitud": lon, "p_elevacion": cell.get("elevacion"), "p_fuente": cell["fuente"],
            "p_desde": cell["desde"], "p_hasta": cell["hasta"], "p_serie": cell["serie"],
        })
