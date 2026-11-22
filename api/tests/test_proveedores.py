"""Step 9.3: trying and adding a STAC catalog as the backup of the recent image and NDVI."""

import asyncio
import json
from datetime import date
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient

from geoclick_api.auth import Session, get_session
from geoclick_api.database import DatabaseError, Perfil, ProviderExists
from geoclick_api.deps import get_database
from geoclick_api.proveedores import Problem, get_resolver, http_client, probe
from geoclick_api.stac import SENTINEL_1, SENTINEL_2, BackupCatalog, CatalogUnavailable
from main import app

URL = "https://earth-search.aws.element84.com/v1"
FILE = "https://e84-earth-search-sentinel-data.s3.us-west-2.amazonaws.com/sentinel-2-c1-l2a/19/H/CC/red.tif"
EARTH_BANDS = {"B02": "blue", "B03": "green", "B04": "red", "B08": "nir", "SCL": "scl"}


def item(assets: dict | None = None) -> dict:
    """An Earth Search item: its bands called blue, green, red, nir and scl."""
    names = {"blue": "B02", "green": "B03", "red": "B04", "nir": "B08", "scl": "SCL"}
    return {
        "id": "S2B_T19HCC_20261113T144134_L2A",
        "properties": {"datetime": "2026-11-13T14:52:24Z", "eo:cloud_cover": 0.0},
        "assets": assets if assets is not None else {key: {"href": FILE.replace("red", key), "eo:bands": [{"name": band}]} for key, band in names.items()},
    }


def catalog(landing=None, search_status=200, features=None, file_status=206, file_bytes=b"II*\x00\x08\x00\x00\x00"):
    """A STAC API as httpx sees it, recording what it was asked."""
    asked: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        asked.append(request)
        if request.url.host == "e84-earth-search-sentinel-data.s3.us-west-2.amazonaws.com":
            return httpx.Response(file_status, content=file_bytes if file_status < 300 else b"<Error/>")
        if request.method == "GET":
            return httpx.Response(200, json=landing if landing is not None else {"stac_version": "1.0.0", "id": "earth-search-aws"})
        return httpx.Response(search_status, json={"type": "FeatureCollection", "features": features if features is not None else [item()]})

    return httpx.AsyncClient(transport=httpx.MockTransport(handler)), asked


async def public(host: str) -> list[str]:
    return {"10.0.0.5.nip.io": ["10.0.0.5"], "localhost": ["127.0.0.1"]}.get(host, ["52.94.1.1"])


def run(client, url=URL, coleccion="sentinel-2-c1-l2a"):
    return asyncio.run(probe(client, url, coleccion, public, today=date(2026, 11, 22)))


def test_earth_search_serves_with_its_own_band_names():
    client, asked = catalog()
    result = run(client)
    assert result["bandas"] == EARTH_BANDS
    assert (result["escenas"], result["ultimaEscena"], result["archivos"]) == (1, "2026-11-13", "e84-earth-search-sentinel-data.s3.us-west-2.amazonaws.com")
    search = json.loads(asked[1].content)
    # The worker's own search: the collection, the cloud filter and newest first.
    assert search["collections"] == ["sentinel-2-c1-l2a"] and search["query"] == {"eo:cloud_cover": {"lt": 30}}
    assert search["sortby"] == [{"field": "properties.datetime", "direction": "desc"}]
    assert search["datetime"] == "2026-07-25T00:00:00Z/2026-11-22T23:59:59Z"
    # Only the first bytes of one file.
    assert asked[2].headers["Range"] == "bytes=0-7"


def test_planetary_computer_names_are_found_too():
    pc = {band: {"href": FILE} for band in ("B02", "B03", "B04", "B08", "SCL")}
    client, _ = catalog(features=[item(pc)])
    assert run(client)["bandas"] == {band: band for band in ("B02", "B03", "B04", "B08", "SCL")}


@pytest.mark.parametrize(
    ("url", "options", "reason"),
    [
        ("http://earth-search.aws.element84.com/v1", {}, "https://"),
        ("https://user:clave@earth-search.aws.element84.com/v1", {}, "usuario, clave"),
        ("https://localhost/stac", {}, "no es pública"),
        ("https://10.0.0.5.nip.io/stac", {}, "no es pública"),
        (URL, {"landing": {"type": "html"}}, "no es un catálogo STAC"),
        (URL, {"search_status": 400}, "rechazó la búsqueda"),
        (URL, {"features": []}, "Sin escenas de sentinel-2-c1-l2a"),
        (URL, {"features": [item({"red": {"href": FILE}})]}, "falta B02, B03, B08, SCL"),
        (URL, {"file_status": 403}, "no se pueden leer sin clave"),
        (URL, {"file_bytes": b"<html>"}, "no se pueden leer sin clave"),
    ],
)
def test_what_cannot_serve_says_why(url, options, reason):
    client, _ = catalog(**options)
    with pytest.raises(Problem, match=reason):
        run(client, url)


def test_files_on_a_private_address_are_refused():
    assets = {key: {"href": f"https://10.0.0.5.nip.io/{key}.tif"} for key in ("blue", "green", "red", "nir", "scl")}
    client, asked = catalog(features=[item(assets)])
    with pytest.raises(Problem, match="https pública"):
        run(client)
    assert all(request.url.host != "10.0.0.5.nip.io" for request in asked)


# --- the endpoints ---------------------------------------------------------------------------


def profile(rol: str = "admin") -> Perfil:
    return Perfil(
        id=uuid4(), nombre="Admin", correo="admin@example.cl", tipo_cuenta="persona", rol=rol, estado="activa",
        organizacion_id=None, saldo_creditos=0, tipo_usuario="avanzado", area_max_km2=81.0,
    )


class FakeDatabase:
    def __init__(self, exists: bool = False) -> None:
        self.exists = exists
        self.inserted: list[tuple[dict, str]] = []

    async def insert_provider(self, row, user_token):
        if self.exists:
            raise ProviderExists(row["nombre"])
        self.inserted.append((row, user_token))
        return {"id": 7, **row, "estado": "operativo", "fallos_seguidos": 0, "bloqueado_hasta": None}


@pytest.fixture
def endpoints():
    def make(rol: str = "admin", database: FakeDatabase | None = None, **options) -> TestClient:
        client, _ = catalog(**options)
        app.dependency_overrides[get_session] = lambda: Session(perfil=profile(rol), token="token-admin")
        app.dependency_overrides[get_database] = lambda: database or FakeDatabase()
        app.dependency_overrides[http_client] = lambda: client
        app.dependency_overrides[get_resolver] = lambda: public
        return TestClient(app)

    yield make
    app.dependency_overrides.clear()


def test_only_the_admin_tries_or_adds(endpoints):
    with endpoints(rol="admin_org") as api:
        for path in ("/api/admin/proveedores/probar", "/api/admin/proveedores"):
            response = api.post(path, json={"nombre": "Earth Search", "url": URL, "coleccion": "sentinel-2-c1-l2a"})
            assert response.status_code == 403 and response.json()["detail"]["codigo"] == "solo_admin"


def test_trying_answers_what_it_found_or_why_not(endpoints):
    with endpoints() as api:
        found = api.post("/api/admin/proveedores/probar", json={"url": URL + "/", "coleccion": "sentinel-2-c1-l2a"}).json()
        assert found["ok"] and found["bandas"] == EARTH_BANDS
    with endpoints(file_status=403) as api:
        refused = api.post("/api/admin/proveedores/probar", json={"url": URL, "coleccion": "sentinel-2-c1-l2a"}).json()
        assert refused == {"ok": False, "problema": "Los archivos de las escenas no se pueden leer sin clave (respondió 403)."}
    with endpoints() as api:
        assert api.post("/api/admin/proveedores/probar", json={"url": URL, "coleccion": "a b"}).status_code == 422


def test_adding_tries_again_and_stores_as_the_admin(endpoints):
    database = FakeDatabase()
    with endpoints(database=database) as api:
        response = api.post("/api/admin/proveedores", json={"nombre": " Earth Search ", "url": URL + "/", "coleccion": "sentinel-2-c1-l2a"})
    assert response.status_code == 201
    (row, token), = database.inserted
    assert token == "token-admin"
    assert {k: row[k] for k in ("nombre", "tipo", "url_base", "coleccion", "bandas")} == {
        "nombre": "Earth Search", "tipo": "stac", "url_base": URL, "coleccion": "sentinel-2-c1-l2a", "bandas": EARTH_BANDS,
    }
    assert response.json()["proveedor"]["id"] == 7


def test_adding_what_does_not_serve_or_a_repeated_name_is_refused(endpoints):
    database = FakeDatabase()
    with endpoints(database=database, features=[]) as api:
        response = api.post("/api/admin/proveedores", json={"nombre": "Earth Search", "url": URL, "coleccion": "sentinel-2-c1-l2a"})
    assert response.status_code == 422 and response.json()["detail"]["codigo"] == "proveedor_no_sirve"
    assert database.inserted == []
    with endpoints(database=FakeDatabase(exists=True)) as api:
        response = api.post("/api/admin/proveedores", json={"nombre": "Earth Search", "url": URL, "coleccion": "sentinel-2-c1-l2a"})
    assert response.status_code == 409 and response.json()["detail"]["mensaje"] == "Ya hay un proveedor con ese nombre."


# --- the availability check with the backup (CU-17) --------------------------------------------


class DownCatalog:
    async def has_scenes(self, collection, bbox, date_from, date_to):
        raise CatalogUnavailable(collection.id)


def test_planetary_computer_down_the_backup_answers_for_sentinel_2_only():
    client, asked = catalog()

    async def backup():
        return {"nombre": "Earth Search", "tipo": "stac", "url_base": URL, "coleccion": "sentinel-2-c1-l2a"}

    checker = BackupCatalog(DownCatalog(), backup, client)
    window = ([-70.64, -33.4466, -70.62, -33.43], date(2026, 10, 1), date(2026, 11, 20))
    assert asyncio.run(checker.has_scenes(SENTINEL_2, *window)) is True
    assert str(asked[0].url) == URL + "/search" and json.loads(asked[0].content)["collections"] == ["sentinel-2-c1-l2a"]
    with pytest.raises(CatalogUnavailable):
        asyncio.run(checker.has_scenes(SENTINEL_1, *window))


def test_without_a_backup_or_its_lookup_failing_the_error_stands():
    client, _ = catalog()

    async def none():
        return None

    async def broken():
        raise DatabaseError("caída")

    window = ([-70.64, -33.4466, -70.62, -33.43], date(2026, 10, 1), date(2026, 11, 20))
    for lookup in (none, broken):
        with pytest.raises(CatalogUnavailable):
            asyncio.run(BackupCatalog(DownCatalog(), lookup, client).has_scenes(SENTINEL_2, *window))
