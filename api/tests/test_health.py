import asyncio

import httpx
import pytest
from fastapi.testclient import TestClient

from geoclick_api.config import Settings, load_settings
from geoclick_api.database import SupabaseDatabase
from geoclick_api.deps import get_database, get_settings
from main import app

SETTINGS = Settings(supabase_url="https://ejemplo.supabase.co", supabase_secret_key="sb_secret_prueba", version="abc1234")


class FakeDatabase:
    def __init__(self, up: bool) -> None:
        self.up = up

    async def ping(self) -> bool:
        return self.up


def call_health(database: FakeDatabase | None) -> httpx.Response:
    app.dependency_overrides[get_settings] = lambda: SETTINGS
    app.dependency_overrides[get_database] = lambda: database
    try:
        with TestClient(app) as client:
            return client.get("/api/health")
    finally:
        app.dependency_overrides.clear()


def test_health_ok_when_the_database_answers():
    response = call_health(FakeDatabase(up=True))
    assert response.status_code == 200
    assert response.json() == {"estado": "ok", "base": "ok", "version": "abc1234"}
    assert response.headers["cache-control"] == "no-store"


def test_health_is_503_when_the_database_does_not_answer():
    response = call_health(FakeDatabase(up=False))
    assert response.status_code == 503
    assert response.json()["base"] == "sin_conexion"


def test_health_is_503_without_the_secret_key():
    response = call_health(None)
    assert response.status_code == 503
    assert response.json() == {"estado": "degradado", "base": "sin_configuracion", "version": "abc1234"}


def test_only_api_paths_exist():
    with TestClient(app) as client:
        assert client.get("/health").status_code == 404
        assert client.get("/api/docs").status_code == 200


# --- settings -----------------------------------------------------------------


def test_the_environment_wins_over_the_local_file(tmp_path):
    env_file = tmp_path / ".env.local"
    env_file.write_text("# comment\nSUPABASE_URL=https://archivo.supabase.co/\nSUPABASE_SECRET_KEY='del_archivo'\n", encoding="utf-8")
    from_file = load_settings(env={}, env_file=env_file)
    assert from_file.supabase_url == "https://archivo.supabase.co"
    assert from_file.supabase_secret_key == "del_archivo"
    assert from_file.version == "local"

    from_env = load_settings(env={"SUPABASE_SECRET_KEY": "del_entorno", "VERCEL_GIT_COMMIT_SHA": "0123456789"}, env_file=env_file)
    assert from_env.supabase_secret_key == "del_entorno"
    assert from_env.version == "0123456"


def test_missing_values_leave_it_unconfigured(tmp_path):
    settings = load_settings(env={"SUPABASE_URL": "https://x.supabase.co"}, env_file=tmp_path / "no-existe")
    assert not settings.configured
    with pytest.raises(ValueError):
        SupabaseDatabase(settings, httpx.AsyncClient())


# --- ping ---------------------------------------------------------------------


def ping_with(handler) -> bool:
    async def run() -> bool:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await SupabaseDatabase(SETTINGS, client).ping()

    return asyncio.run(run())


def test_ping_reads_the_price_settings_with_the_key():
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json=[{"id": True}])

    assert ping_with(handler)
    assert seen[0].url.path == "/rest/v1/parametro_precio"
    assert seen[0].headers["apikey"] == "sb_secret_prueba"


@pytest.mark.parametrize(
    "response",
    [httpx.Response(401, json={"message": "Invalid API key"}), httpx.Response(200, json=[]), httpx.Response(503)],
)
def test_ping_fails_on_a_bad_answer(response):
    assert not ping_with(lambda request: response)


def test_ping_fails_when_unreachable():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("sin red", request=request)

    assert not ping_with(handler)


# --- the real project (only with api/.env.local) ------------------------------


@pytest.mark.skipif(not load_settings().configured, reason="sin api/.env.local")
def test_the_real_database_answers():
    app.dependency_overrides.clear()
    get_settings.cache_clear()
    with TestClient(app) as client:
        response = client.get("/api/health")
    assert response.status_code == 200, response.json()
    assert response.json()["base"] == "ok"
