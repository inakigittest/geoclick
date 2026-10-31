"""Who is calling: the Supabase session token, verified here with the project's public keys.

Supabase signs access tokens with an ES256 key and publishes the public half (JWKS), so the
API checks them without a shared secret and without a round trip per request. A token stays
valid until it expires (1 hour by default) even if the person signs out meanwhile.
"""

import time
from dataclasses import dataclass
from typing import Protocol
from uuid import UUID

import httpx
import jwt
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import Settings
from .database import Database, DatabaseError, Perfil
from .deps import get_database, get_settings
from .errors import ApiError

ALGORITHM = "ES256"
AUDIENCE = "authenticated"
KEYS_TTL_S = 600
# An unknown kid refreshes the keys at most this often, so forged kids cannot flood Supabase.
REFRESH_EVERY_S = 30
TIMEOUT_S = 5.0


class KeysUnavailable(Exception):
    """The JWKS could not be fetched; the caller answers 503, not 401."""


class SigningKeys(Protocol):
    async def get(self, kid: str) -> jwt.PyJWK | None: ...


class SupabaseSigningKeys:
    """The project's JWKS, cached per function instance."""

    def __init__(self, supabase_url: str, client: httpx.AsyncClient, clock=time.monotonic) -> None:
        self._url = f"{supabase_url}/auth/v1/.well-known/jwks.json"
        self._client = client
        self._clock = clock
        self._keys: dict[str, jwt.PyJWK] = {}
        self._fetched_at: float | None = None

    async def get(self, kid: str) -> jwt.PyJWK | None:
        now = self._clock()
        stale = self._fetched_at is None or now - self._fetched_at > KEYS_TTL_S
        unknown = kid not in self._keys and (self._fetched_at is None or now - self._fetched_at > REFRESH_EVERY_S)
        if stale or unknown:
            await self._refresh(now)
        return self._keys.get(kid)

    async def _refresh(self, now: float) -> None:
        try:
            response = await self._client.get(self._url, timeout=TIMEOUT_S)
            response.raise_for_status()
            keys = response.json()["keys"]
        except (httpx.HTTPError, ValueError, KeyError) as error:
            if not self._keys:
                raise KeysUnavailable("jwks") from error
            return  # Keep the cached keys if a refresh fails.
        self._keys = {key["kid"]: jwt.PyJWK(key) for key in keys if key.get("alg") == ALGORITHM and "kid" in key}
        self._fetched_at = now


def get_signing_keys(request: Request) -> SigningKeys | None:
    settings = get_settings()
    if not settings.configured:
        return None
    keys = getattr(request.app.state, "signing_keys", None)
    if keys is None:
        keys = SupabaseSigningKeys(settings.supabase_url or "", request.app.state.http)
        request.app.state.signing_keys = keys
    return keys


def unauthorized(codigo: str, mensaje: str) -> ApiError:
    return ApiError(401, codigo, mensaje, headers={"WWW-Authenticate": "Bearer"})


INVALID = ("token_invalido", "La sesión no es válida. Vuelve a ingresar.")


async def verify_token(token: str, keys: SigningKeys, settings: Settings) -> UUID:
    """The user id of a valid session token; otherwise a 401 that says why."""
    try:
        header = jwt.get_unverified_header(token)
    except jwt.InvalidTokenError:
        raise unauthorized(*INVALID) from None
    # Only the project's asymmetric keys: no "none", no HS256 with a guessed secret.
    if header.get("alg") != ALGORITHM or not isinstance(header.get("kid"), str):
        raise unauthorized(*INVALID)
    try:
        key = await keys.get(header["kid"])
    except KeysUnavailable:
        raise ApiError(503, "sin_conexion", "No se pudo verificar la sesión. Intenta de nuevo en unos minutos.") from None
    if key is None:
        raise unauthorized(*INVALID)
    try:
        claims = jwt.decode(
            token,
            key.key,
            algorithms=[ALGORITHM],
            audience=AUDIENCE,
            issuer=f"{settings.supabase_url}/auth/v1",
            options={"require": ["exp", "sub", "iss", "aud"]},
        )
    except jwt.ExpiredSignatureError:
        raise unauthorized("sesion_vencida", "Tu sesión venció. Vuelve a ingresar.") from None
    except jwt.InvalidTokenError:
        raise unauthorized(*INVALID) from None
    if claims.get("role") != AUDIENCE:
        raise unauthorized(*INVALID)
    try:
        return UUID(claims["sub"])
    except ValueError:
        raise unauthorized(*INVALID) from None


bearer = HTTPBearer(auto_error=False, description="El access_token de la sesión de Supabase.")


@dataclass(frozen=True)
class Session:
    perfil: Perfil
    # Forwarded to PostgREST when the API reads as the person, so RLS applies.
    token: str


async def get_session(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    settings: Settings = Depends(get_settings),
    keys: SigningKeys | None = Depends(get_signing_keys),
    database: Database | None = Depends(get_database),
) -> Session:
    """The caller's profile and token. Every endpoint that needs a person depends on this."""
    if credentials is None:
        raise unauthorized("sin_sesion", "Ingresa a tu cuenta para continuar.")
    if keys is None or database is None:
        raise ApiError(503, "sin_configuracion", "El servicio no está disponible.")
    user_id = await verify_token(credentials.credentials, keys, settings)
    try:
        profile = await database.get_profile(user_id)
    except DatabaseError:
        raise ApiError(503, "sin_conexion", "No se pudo leer tu cuenta. Intenta de nuevo en unos minutos.") from None
    if profile is None:
        raise ApiError(403, "sin_perfil", "Tu cuenta no tiene perfil en GeoClick!. Escríbenos a soporte.")
    if profile.estado == "suspendida":
        raise ApiError(403, "cuenta_suspendida", "Tu cuenta está suspendida. Escríbenos a soporte.")
    return Session(perfil=profile, token=credentials.credentials)


async def get_current_user(session: Session = Depends(get_session)) -> Perfil:
    return session.perfil
