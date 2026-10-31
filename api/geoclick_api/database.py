"""IRepositorio on Supabase: PostgREST over HTTP with the secret key (server only)."""

from typing import Protocol

import httpx

from .config import Settings

TIMEOUT_S = 5.0


class Database(Protocol):
    async def ping(self) -> bool: ...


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
