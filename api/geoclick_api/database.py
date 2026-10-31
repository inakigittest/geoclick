"""IRepositorio on Supabase: PostgREST over HTTP with the secret key (server only)."""

from typing import Literal, Protocol
from uuid import UUID

import httpx
from pydantic import BaseModel

from .config import Settings

TIMEOUT_S = 5.0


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


class Database(Protocol):
    async def ping(self) -> bool: ...

    async def get_profile(self, user_id: UUID) -> Perfil | None: ...


PROFILE_COLUMNS = (
    "id,nombre,correo,tipo_cuenta,rol,estado,organizacion_id,saldo_creditos,"
    "tipo_usuario(codigo,area_max_km2)"
)


class SupabaseDatabase:
    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        if not settings.configured:
            raise ValueError("Faltan SUPABASE_URL y SUPABASE_SECRET_KEY (ver api/.env.example).")
        self._rest = f"{settings.supabase_url}/rest/v1"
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
