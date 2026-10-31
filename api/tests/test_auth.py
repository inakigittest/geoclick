import asyncio
import json
import time
from uuid import UUID, uuid4

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

from geoclick_api.auth import KeysUnavailable, SupabaseSigningKeys, get_signing_keys
from geoclick_api.config import Settings
from geoclick_api.database import DatabaseError, Perfil, SupabaseDatabase
from geoclick_api.deps import get_database, get_settings
from main import app

URL = "https://ejemplo.supabase.co"
SETTINGS = Settings(supabase_url=URL, supabase_secret_key="sb_secret_prueba", version="abc1234")
KID = "llave-1"
PROJECT_KEY = ec.generate_private_key(ec.SECP256R1())
OTHER_KEY = ec.generate_private_key(ec.SECP256R1())
USER_ID = uuid4()


def jwk(private_key, kid: str = KID) -> dict:
    public = json.loads(jwt.algorithms.ECAlgorithm.to_jwk(private_key.public_key()))
    return {**public, "kid": kid, "alg": "ES256", "use": "sig"}


def token(
    *,
    key=PROJECT_KEY,
    kid: str = KID,
    algorithm: str = "ES256",
    expires_in: int = 3600,
    sub: str | None = None,
    **claims,
) -> str:
    now = int(time.time())
    payload = {
        "sub": sub or str(USER_ID),
        "aud": "authenticated",
        "role": "authenticated",
        "iss": f"{URL}/auth/v1",
        "iat": now,
        "exp": now + expires_in,
        **claims,
    }
    return jwt.encode(payload, key, algorithm=algorithm, headers={"kid": kid})


def profile(**changes) -> Perfil:
    base = dict(
        id=USER_ID,
        nombre="Usuario",
        correo="usuario@example.cl",
        tipo_cuenta="persona",
        rol="usuario",
        estado="activa",
        organizacion_id=None,
        saldo_creditos=50,
        tipo_usuario="normal",
        area_max_km2=25.0,
    )
    return Perfil(**{**base, **changes})


class FakeKeys:
    def __init__(self, keys: dict[str, jwt.PyJWK] | None = None, fail: bool = False) -> None:
        self.keys = keys if keys is not None else {KID: jwt.PyJWK(jwk(PROJECT_KEY))}
        self.fail = fail

    async def get(self, kid: str) -> jwt.PyJWK | None:
        if self.fail:
            raise KeysUnavailable("jwks")
        return self.keys.get(kid)


class FakeDatabase:
    def __init__(self, profiles: dict[UUID, Perfil] | None = None, down: bool = False) -> None:
        self.profiles = profiles if profiles is not None else {USER_ID: profile()}
        self.down = down

    async def ping(self) -> bool:
        return not self.down

    async def get_profile(self, user_id: UUID) -> Perfil | None:
        if self.down:
            raise DatabaseError("caída")
        return self.profiles.get(user_id)


def call_perfil(authorization: str | None, keys=None, database=None) -> httpx.Response:
    app.dependency_overrides[get_settings] = lambda: SETTINGS
    app.dependency_overrides[get_signing_keys] = lambda: keys or FakeKeys()
    app.dependency_overrides[get_database] = lambda: database or FakeDatabase()
    headers = {"Authorization": authorization} if authorization else {}
    try:
        with TestClient(app) as client:
            return client.get("/api/perfil", headers=headers)
    finally:
        app.dependency_overrides.clear()


def bearer(value: str) -> str:
    return f"Bearer {value}"


def error_code(response: httpx.Response) -> str:
    return response.json()["detail"]["codigo"]


# --- the session token ----------------------------------------------------------


def test_a_valid_token_returns_the_profile():
    response = call_perfil(bearer(token()))
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == str(USER_ID)
    assert body["tipo_usuario"] == "normal" and body["area_max_km2"] == 25.0
    assert response.headers["cache-control"] == "no-store"


def test_without_a_session_it_is_401():
    response = call_perfil(None)
    assert response.status_code == 401
    assert error_code(response) == "sin_sesion"
    assert response.headers["www-authenticate"] == "Bearer"


def test_an_expired_token_is_401_sesion_vencida():
    response = call_perfil(bearer(token(expires_in=-60)))
    assert response.status_code == 401
    assert error_code(response) == "sesion_vencida"


@pytest.mark.parametrize(
    "value",
    [
        # Signed with another key under the same kid.
        token(key=OTHER_KEY),
        # A key the project does not have.
        token(kid="otra-llave"),
        # Issued by another Supabase project.
        token(iss="https://otro.supabase.co/auth/v1"),
        # Not for signed-in users.
        token(aud="anon"),
        token(role="anon"),
        # A legacy HS256 token, or one with no signature at all.
        jwt.encode({"sub": str(USER_ID), "aud": "authenticated"}, "x" * 32, algorithm="HS256", headers={"kid": KID}),
        jwt.encode({"sub": str(USER_ID), "aud": "authenticated"}, None, algorithm="none"),
        # A subject that is not a user id, and plain garbage.
        token(sub="no-es-un-uuid"),
        "no.es.un-token",
    ],
    ids=["otra-llave", "kid-desconocido", "otro-proyecto", "aud-anon", "rol-anon", "hs256", "sin-firma", "sub", "basura"],
)
def test_a_foreign_or_forged_token_is_401(value):
    response = call_perfil(bearer(value))
    assert response.status_code == 401
    assert error_code(response) == "token_invalido"


def test_a_basic_scheme_is_not_a_session():
    assert call_perfil("Basic dXN1YXJpbzpjbGF2ZQ==").status_code == 401


# --- the profile behind it ------------------------------------------------------


def test_a_user_without_profile_is_403():
    response = call_perfil(bearer(token()), database=FakeDatabase(profiles={}))
    assert response.status_code == 403
    assert error_code(response) == "sin_perfil"


def test_a_suspended_account_is_403():
    database = FakeDatabase(profiles={USER_ID: profile(estado="suspendida")})
    response = call_perfil(bearer(token()), database=database)
    assert response.status_code == 403
    assert error_code(response) == "cuenta_suspendida"


def test_a_pending_account_still_signs_in():
    # It may read its profile; creating queries checks the state later (step 3.3).
    database = FakeDatabase(profiles={USER_ID: profile(estado="pendiente_pago", saldo_creditos=0)})
    assert call_perfil(bearer(token()), database=database).json()["estado"] == "pendiente_pago"


def test_database_or_keys_down_is_503_not_401():
    assert call_perfil(bearer(token()), database=FakeDatabase(down=True)).status_code == 503
    response = call_perfil(bearer(token()), keys=FakeKeys(fail=True))
    assert response.status_code == 503
    assert error_code(response) == "sin_conexion"


# --- the project's public keys --------------------------------------------------


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def keys_with(handler, clock: Clock):
    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    return client, SupabaseSigningKeys(URL, client, clock=clock)


def test_keys_are_fetched_once_and_cached():
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        return httpx.Response(200, json={"keys": [jwk(PROJECT_KEY)]})

    async def run() -> None:
        clock = Clock()
        client, keys = keys_with(handler, clock)
        async with client:
            assert await keys.get(KID) is not None
            assert await keys.get(KID) is not None
            # An unknown kid refreshes, but not more than once every 30 s.
            assert await keys.get("rotada") is None
            clock.now += 31
            assert await keys.get("rotada") is None
            clock.now += 5
            assert await keys.get("rotada") is None

    asyncio.run(run())
    assert calls == ["/auth/v1/.well-known/jwks.json"] * 2


def test_a_rotated_key_is_picked_up():
    published = [jwk(PROJECT_KEY)]

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"keys": published})

    async def run() -> None:
        clock = Clock()
        client, keys = keys_with(handler, clock)
        async with client:
            assert await keys.get("nueva") is None
            published.append(jwk(OTHER_KEY, kid="nueva"))
            clock.now += 31
            assert await keys.get("nueva") is not None

    asyncio.run(run())


def test_keys_unreachable_without_cache_raises_and_with_cache_keeps_them():
    state = {"up": False}

    def handler(request: httpx.Request) -> httpx.Response:
        if not state["up"]:
            return httpx.Response(503)
        return httpx.Response(200, json={"keys": [jwk(PROJECT_KEY)]})

    async def run() -> None:
        clock = Clock()
        client, keys = keys_with(handler, clock)
        async with client:
            with pytest.raises(KeysUnavailable):
                await keys.get(KID)
            state["up"] = True
            assert await keys.get(KID) is not None
            state["up"] = False
            clock.now += 601
            assert await keys.get(KID) is not None

    asyncio.run(run())


# --- reading the profile from PostgREST -----------------------------------------


def read_profile(handler) -> Perfil | None:
    async def run() -> Perfil | None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await SupabaseDatabase(SETTINGS, client).get_profile(USER_ID)

    return asyncio.run(run())


def test_the_profile_query_and_its_mapping():
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        row = profile().model_dump(mode="json", exclude={"tipo_usuario", "area_max_km2"})
        return httpx.Response(200, json=[{**row, "tipo_usuario": {"codigo": "avanzado", "area_max_km2": 81.0}}])

    result = read_profile(handler)
    assert result is not None and result.tipo_usuario == "avanzado" and result.area_max_km2 == 81.0
    assert seen[0].url.path == "/rest/v1/perfil"
    assert seen[0].url.params["id"] == f"eq.{USER_ID}"
    assert seen[0].headers["apikey"] == "sb_secret_prueba"


def test_no_row_is_no_profile_and_errors_raise():
    assert read_profile(lambda request: httpx.Response(200, json=[])) is None
    with pytest.raises(DatabaseError):
        read_profile(lambda request: httpx.Response(401, json={"message": "Invalid API key"}))
