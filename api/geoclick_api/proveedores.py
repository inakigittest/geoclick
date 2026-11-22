"""Step 9.3: the admin adds a STAC catalog with Sentinel-2 L2A as the backup of the recent image and NDVI.

Before it is stored the catalog is tried as the worker will use it: it answers as a STAC API, its search accepts
the worker's cloud filter and order, it has recent scenes over Chile, its items carry the five bands the worker
reads (whatever their asset names), and their files open over HTTPS without a key. Only public hosts are called
(no private or local addresses) and redirects are not followed: the URL comes from a person, the request from us.
"""

import asyncio
import ipaddress
import socket
import time
from collections.abc import Awaitable, Callable
from datetime import UTC, date, datetime, timedelta
from typing import Any
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field

from .auth import Session, get_session
from .database import Database, DatabaseError, ProviderExists
from .deps import get_database
from .errors import ApiError

router = APIRouter()

TIMEOUT_S = 8.0
# Central Santiago, as in the tests of the worker: any Sentinel-2 catalog over Chile has it.
PRUEBA_BBOX = [-70.64, -33.4466, -70.62, -33.43]
PRUEBA_DIAS = 120
NUBES_MAX = 30
# The worker's band -> asset keys that hold it in known catalogs (Planetary Computer, Earth Search, Copernicus
# Data Space), in order.
BANDAS: dict[str, tuple[str, ...]] = {
    "B02": ("B02", "blue", "B02_10m"),
    "B03": ("B03", "green", "B03_10m"),
    "B04": ("B04", "red", "B04_10m"),
    "B08": ("B08", "nir", "B08_10m"),
    "SCL": ("SCL", "scl", "SCL_20m"),
}
TIFF = (b"II*\x00", b"MM\x00*", b"II+\x00", b"MM\x00+")

Resolver = Callable[[str], Awaitable[list[str]]]


class Problem(Exception):
    """Why a catalog cannot be a backup, in a sentence for the admin."""


class StacTest(BaseModel):
    url: str = Field(min_length=8, max_length=300)
    coleccion: str = Field(min_length=1, max_length=100, pattern=r"^[A-Za-z0-9._-]+$")


class NewStacProvider(StacTest):
    nombre: str = Field(min_length=2, max_length=60)


async def resolve(host: str) -> list[str]:
    infos = await asyncio.get_running_loop().getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    return [info[4][0] for info in infos]


async def public_host(url: str, resolver: Resolver) -> str:
    """The URL's host if it is HTTPS on a public address; Problem otherwise."""
    parts = urlsplit(url)
    if parts.scheme != "https" or not parts.hostname:
        raise Problem("La dirección tiene que empezar con https://.")
    if parts.username or parts.password or parts.port not in (None, 443):
        raise Problem("La dirección no puede llevar usuario, clave ni otro puerto.")
    try:
        addresses = await resolver(parts.hostname)
    except OSError:
        raise Problem(f"No se encontró el servidor {parts.hostname}.") from None
    if not addresses or not all(ipaddress.ip_address(address).is_global for address in addresses):
        raise Problem("Esa dirección no es pública.")
    return parts.hostname


def find_bands(item: dict[str, Any]) -> dict[str, str]:
    """The asset key of each band the worker reads: by a known key, then by the band's name in eo:bands."""
    assets: dict[str, dict] = item.get("assets") or {}
    by_name = {
        band.get("name"): key
        for key, asset in assets.items()
        for band in (asset.get("eo:bands") or asset.get("bands") or [])[:1]
        if isinstance(band, dict)
    }
    found, missing = {}, []
    for band, keys in BANDAS.items():
        key = next((k for k in keys if k in assets), None) or by_name.get(band)
        if key is None:
            missing.append(band)
        else:
            found[band] = key
    if missing:
        raise Problem(f"Las escenas no traen las bandas que usa el worker: falta {', '.join(missing)}.")
    return found


async def probe(client: httpx.AsyncClient, url: str, coleccion: str, resolver: Resolver = resolve, today: date | None = None) -> dict[str, Any]:
    """Tries a STAC catalog as the worker will use it; raises Problem with the reason when it cannot serve."""
    started = time.perf_counter()
    url = url.strip().rstrip("/")
    await public_host(url, resolver)

    async def call(method: str, target: str, **kwargs) -> httpx.Response:
        try:
            return await client.request(method, target, timeout=TIMEOUT_S, follow_redirects=False, **kwargs)
        except httpx.TimeoutException:
            raise Problem("El catálogo no respondió en 8 segundos.") from None
        except httpx.HTTPError:
            raise Problem("No se pudo conectar con el catálogo.") from None

    landing = await call("GET", url)
    try:
        is_stac = landing.status_code == 200 and "stac_version" in landing.json()
    except ValueError:
        is_stac = False
    if not is_stac:
        raise Problem("Esa dirección no es un catálogo STAC (no responde con «stac_version»).")

    until = today or datetime.now(UTC).date()
    search = await call("POST", f"{url}/search", json={
        "collections": [coleccion],
        "bbox": PRUEBA_BBOX,
        "datetime": f"{(until - timedelta(days=PRUEBA_DIAS)).isoformat()}T00:00:00Z/{until.isoformat()}T23:59:59Z",
        "query": {"eo:cloud_cover": {"lt": NUBES_MAX}},
        "sortby": [{"field": "properties.datetime", "direction": "desc"}],
        "limit": 5,
    })
    if search.status_code != 200:
        raise Problem(
            f"El catálogo rechazó la búsqueda que usa el worker (colección {coleccion}, filtro de nubes y orden por fecha): "
            f"respondió {search.status_code}."
        )
    try:
        features = search.json()["features"]
    except (ValueError, KeyError):
        raise Problem("La búsqueda no devolvió escenas en formato STAC.") from None
    if not features:
        raise Problem(f"Sin escenas de {coleccion} sobre Santiago en los últimos {PRUEBA_DIAS} días con menos de {NUBES_MAX} % de nubes.")

    item = features[0]
    bands = find_bands(item)
    href = str(item["assets"][bands["B04"]].get("href", ""))
    try:
        await public_host(href, resolver)
    except Problem:
        raise Problem("Los archivos de las escenas no están en una dirección https pública.") from None
    # Only the first bytes, even from a server that ignores Range and starts sending the whole file.
    start, status = b"", 0
    try:
        async with client.stream("GET", href, headers={"Range": "bytes=0-7"}, timeout=TIMEOUT_S, follow_redirects=False) as head:
            status = head.status_code
            if status in (200, 206):
                async for chunk in head.aiter_bytes():
                    start += chunk
                    if len(start) >= 4:
                        break
    except httpx.HTTPError:
        raise Problem("No se pudo abrir un archivo de las escenas.") from None
    if start[:4] not in TIFF:
        raise Problem(f"Los archivos de las escenas no se pueden leer sin clave (respondió {status}).")

    return {
        "escenas": len(features),
        "ultimaEscena": str(item.get("properties", {}).get("datetime", ""))[:10],
        "bandas": bands,
        "archivos": urlsplit(href).hostname,
        "ms": round((time.perf_counter() - started) * 1000),
    }


def require_admin(session: Session) -> None:
    if session.perfil.rol != "admin" or session.perfil.estado != "activa":
        raise ApiError(403, "solo_admin", "Solo el administrador de GeoClick! puede agregar proveedores.")


def http_client(request: Request) -> httpx.AsyncClient:
    return request.app.state.http


def get_resolver() -> Resolver:
    return resolve


@router.post("/api/admin/proveedores/probar")
async def test_provider(
    body: StacTest,
    response: Response,
    session: Session = Depends(get_session),
    client: httpx.AsyncClient = Depends(http_client),
    resolver: Resolver = Depends(get_resolver),
) -> dict[str, Any]:
    require_admin(session)
    response.headers["Cache-Control"] = "no-store"
    try:
        return {"ok": True, **await probe(client, body.url, body.coleccion, resolver)}
    except Problem as problem:
        return {"ok": False, "problema": str(problem)}


@router.post("/api/admin/proveedores", status_code=201)
async def add_provider(
    body: NewStacProvider,
    response: Response,
    session: Session = Depends(get_session),
    database: Database | None = Depends(get_database),
    client: httpx.AsyncClient = Depends(http_client),
    resolver: Resolver = Depends(get_resolver),
) -> dict[str, Any]:
    require_admin(session)
    if database is None:
        raise ApiError(503, "sin_configuracion", "El servicio no está disponible.")
    # Tried again here: what is stored is what answered now, not what the screen tried a while ago.
    try:
        result = await probe(client, body.url, body.coleccion, resolver)
    except Problem as problem:
        raise ApiError(422, "proveedor_no_sirve", str(problem)) from None
    row = {
        "nombre": body.nombre.strip(),
        "tipo": "stac",
        "url_base": body.url.strip().rstrip("/"),
        "coleccion": body.coleccion,
        "bandas": result["bandas"],
        "probado_en": datetime.now(UTC).isoformat(),
    }
    try:
        # As the admin, not with the secret key: RLS lets only the admin add providers.
        created = await database.insert_provider(row, session.token)
    except ProviderExists:
        raise ApiError(409, "proveedor_existe", "Ya hay un proveedor con ese nombre.") from None
    except DatabaseError:
        raise ApiError(503, "sin_conexion", "No se pudo guardar el proveedor. Intenta de nuevo.") from None
    response.headers["Cache-Control"] = "no-store"
    return {"proveedor": created, "prueba": result}
