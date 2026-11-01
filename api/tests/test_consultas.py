import asyncio
import json
from datetime import date
from uuid import UUID, uuid4

import httpx
import pytest
from fastapi.testclient import TestClient

from geoclick_api.auth import Session, get_session
from geoclick_api.database import DatabaseError, Perfil, Rejected, Request, rejection_of
from geoclick_api.deps import get_catalog, get_database
from geoclick_api.disponibilidad import missing_scenes
from geoclick_api.stac import SENTINEL_1, SENTINEL_2, CatalogUnavailable, Collection, StacCatalog
from main import app

OWNER = uuid4()
OTHER = uuid4()
QUERY_ID = uuid4()
# About 3 km² in Santiago (CP-03).
AREA = {"type": "Polygon", "coordinates": [[[-70.64, -33.43], [-70.62, -33.43], [-70.62, -33.4466], [-70.64, -33.4466], [-70.64, -33.43]]]}
BBOX = [-70.64, -33.4466, -70.62, -33.43]


def profile(user_id: UUID = OWNER, **changes) -> Perfil:
    base = dict(
        id=user_id, nombre="Usuario", correo="usuario@example.cl", tipo_cuenta="persona", rol="usuario", estado="activa",
        organizacion_id=None, saldo_creditos=100, tipo_usuario="normal", area_max_km2=25.0,
    )
    return Perfil(**{**base, **changes})


QUOTE = {
    "areaKm2": 3.41,
    "areaFactor": 1,
    "subtotalCredits": 50,
    "totalCredits": 50,
    "lines": [
        {"task": "terrain", "products": ["DEM", "COB"], "group": "rapida", "credits": 20},
        {"task": "opticalRecent", "products": ["IMG", "NDVI"], "group": "rapida", "credits": 30},
    ],
}


def stored_row(query_id: UUID) -> dict:
    """A `consulta` as PostgREST returns it, products in the database's own order."""
    return {
        "id": str(query_id),
        "area": AREA,
        "area_km2": 3.41,
        "fecha_desde": "2025-10-16",
        "fecha_hasta": "2026-10-15",
        "comparar_desde": None,
        "comparar_hasta": None,
        "servicios": ["IMAGENES", "TERRENO"],
        "estado": "pendiente",
        "cotizacion": QUOTE,
        "creditos_reservados": 50,
        "creditos_cobrados": None,
        "creada_en": "2026-10-31T12:00:00+00:00",
        "terminada_en": None,
        "consulta_producto": [
            {"estado": "pendiente", "mensaje_error": None, "producto": {"codigo": code, "tarea_codigo": task}}
            for code, task in [("IMG", "opticalRecent"), ("NDVI", "opticalRecent"), ("DEM", "terrain"), ("COB", "terrain")]
        ],
    }


class FakeDatabase:
    def __init__(self, issues=None, reserve_error: Exception | None = None, down: bool = False) -> None:
        self.issues = issues or []
        self.reserve_error = reserve_error
        self.down = down
        self.reviewed: list[Request] = []
        self.reserved: list[Request] = []
        # Rows each token may read, as RLS would let it.
        self.visible: dict[str, dict[UUID, dict]] = {"token-dueno": {}, "token-otro": {}}

    async def ping(self) -> bool:
        return True

    async def get_profile(self, user_id):
        return None

    async def review_query(self, user_id, request):
        if self.down:
            raise DatabaseError("caída")
        self.reviewed.append(request)
        if self.issues:
            return {"issues": self.issues, "areaKm2": 30.1}
        return {"issues": [], "areaKm2": 3.41, "bbox": BBOX, "tasks": ["terrain", "opticalRecent"]}

    async def reserve_query(self, user_id, request):
        if self.reserve_error:
            raise self.reserve_error
        self.reserved.append(request)
        self.visible["token-dueno"][QUERY_ID] = stored_row(QUERY_ID)
        return QUERY_ID

    async def get_query(self, query_id, user_token):
        if self.down:
            raise DatabaseError("caída")
        return self.visible.get(user_token, {}).get(query_id)


class FakeCatalog:
    def __init__(self, empty: set[tuple[str, date, date]] | None = None, down: bool = False) -> None:
        self.empty = empty or set()
        self.down = down
        self.searches: list[tuple[str, date, date]] = []

    async def has_scenes(self, collection: Collection, bbox, date_from, date_to) -> bool:
        if self.down:
            raise CatalogUnavailable(collection.id)
        self.searches.append((collection.id, date_from, date_to))
        return (collection.id, date_from, date_to) not in self.empty


def client_for(database: FakeDatabase, catalog: FakeCatalog | None = None, session: Session | None = None) -> TestClient:
    app.dependency_overrides[get_session] = lambda: session or Session(perfil=profile(), token="token-dueno")
    app.dependency_overrides[get_database] = lambda: database
    app.dependency_overrides[get_catalog] = lambda: catalog or FakeCatalog()
    return TestClient(app)


@pytest.fixture(autouse=True)
def clear_overrides():
    yield
    app.dependency_overrides.clear()


def new_query(services=("IMAGENES", "TERRENO"), **request) -> dict:
    return {"area": AREA, "request": {"dateFrom": "2025-10-16", "dateTo": "2026-10-15", "services": list(services), **request}}


def detail(response: httpx.Response) -> dict:
    return response.json()["detail"]


# --- POST /api/consultas ----------------------------------------------------------


def test_cp03_a_3_km2_area_in_chile_is_queued_pending():
    database = FakeDatabase()
    with client_for(database) as client:
        response = client.post("/api/consultas", json=new_query())
    assert response.status_code == 201
    assert response.headers["location"] == f"/api/consultas/{QUERY_ID}"
    body = response.json()
    assert body["status"] == "pendiente" and body["reservedCredits"] == 50 and body["chargedCredits"] is None
    assert body["request"] == {"areaKm2": 3.41, "dateFrom": "2025-10-16", "dateTo": "2026-10-15", "services": ["IMAGENES", "TERRENO"]}
    # In the quote's order, as the frontend lists them.
    assert [(p["product"], p["status"]) for p in body["products"]] == [
        ("DEM", "pendiente"), ("COB", "pendiente"), ("IMG", "pendiente"), ("NDVI", "pendiente"),
    ]
    assert database.reserved[0].services == ["IMAGENES", "TERRENO"]


def test_cp04_a_normal_user_with_30_km2_is_told_why_and_nothing_else_runs():
    database = FakeDatabase(issues=[{"code": "area_excede_tipo", "limitKm2": 25, "upgradeTo": "avanzado"}])
    catalog = FakeCatalog()
    with client_for(database, catalog) as client:
        response = client.post("/api/consultas", json=new_query())
    assert response.status_code == 422
    assert detail(response)["codigo"] == "solicitud_invalida"
    assert detail(response)["issues"][0]["code"] == "area_excede_tipo"
    assert catalog.searches == [] and database.reserved == []


def test_cp05_an_area_outside_chile_is_rejected():
    database = FakeDatabase(issues=[{"code": "fuera_de_chile", "outsideKm2": 3.4}])
    with client_for(database) as client:
        response = client.post("/api/consultas", json=new_query())
    assert response.status_code == 422
    assert detail(response)["issues"] == [{"code": "fuera_de_chile", "outsideKm2": 3.4}]


def test_cu17_no_scenes_in_the_period_is_rejected_before_charging():
    database = FakeDatabase()
    catalog = FakeCatalog(empty={("sentinel-2-l2a", date(2025, 10, 16), date(2026, 10, 15))})
    with client_for(database, catalog) as client:
        response = client.post("/api/consultas", json=new_query())
    assert response.status_code == 422
    assert detail(response)["issues"] == [
        {"code": "sin_imagenes", "task": "opticalRecent", "source": "Sentinel-2 L2A", "dateFrom": "2025-10-16", "dateTo": "2026-10-15", "comparison": False}
    ]
    assert database.reserved == []


def test_cu17_the_comparison_window_is_checked_too():
    catalog = FakeCatalog(empty={("sentinel-2-l2a", date(2023, 9, 1), date(2023, 10, 31))})
    with client_for(FakeDatabase(), catalog) as client:
        response = client.post("/api/consultas", json=new_query(compare={"dateFrom": "2023-09-01", "dateTo": "2023-10-31"}))
    assert response.status_code == 422
    issue = detail(response)["issues"][0]
    assert (issue["task"], issue["dateFrom"], issue["dateTo"], issue["comparison"]) == ("opticalRecent", "2023-09-01", "2023-10-31", True)


def test_catalog_down_is_503_and_nothing_is_reserved():
    database = FakeDatabase()
    with client_for(database, FakeCatalog(down=True)) as client:
        response = client.post("/api/consultas", json=new_query())
    assert response.status_code == 503
    assert detail(response)["codigo"] == "catalogo_no_disponible"
    assert database.reserved == []


@pytest.mark.parametrize(
    ("error", "status", "extra"),
    [
        (Rejected("saldo_insuficiente", {"missingCredits": 60}, "No tienes créditos suficientes."), 402, {"missingCredits": 60}),
        (Rejected("tope_mensual", {"remainingThisMonth": 10}, "La consulta supera tu tope mensual."), 402, {"remainingThisMonth": 10}),
        # Reviewed fine, but something changed before the reservation (the database decides).
        (Rejected("solicitud_invalida", {"issues": [{"code": "servicio_no_disponible", "service": "EVENTOS"}]}, ""), 422, {}),
    ],
)
def test_the_reservation_rejections_reach_the_frontend_with_their_data(error, status, extra):
    with client_for(FakeDatabase(reserve_error=error)) as client:
        response = client.post("/api/consultas", json=new_query())
    assert response.status_code == status
    assert detail(response)["codigo"] == error.code
    assert extra.items() <= detail(response).items()


def test_a_pending_account_cannot_create_queries():
    database = FakeDatabase()
    session = Session(perfil=profile(estado="pendiente_pago", saldo_creditos=0), token="token-dueno")
    with client_for(database, session=session) as client:
        response = client.post("/api/consultas", json=new_query())
    assert response.status_code == 403
    assert detail(response)["codigo"] == "cuenta_inactiva"
    assert database.reviewed == []


@pytest.mark.parametrize(
    "body",
    [
        new_query(services=["RADAR"]),
        {"area": {"type": "Point", "coordinates": [-70.6, -33.4]}, "request": new_query()["request"]},
        {"area": AREA},
    ],
    ids=["servicio-desconocido", "no-es-poligono", "sin-solicitud"],
)
def test_a_malformed_body_is_422(body):
    database = FakeDatabase()
    with client_for(database) as client:
        assert client.post("/api/consultas", json=body).status_code == 422
    assert database.reviewed == []


def test_too_many_vertices_is_an_invalid_area():
    ring = [[-70.64 + i * 1e-6, -33.43] for i in range(2100)] + [[-70.64, -33.43]]
    with client_for(FakeDatabase()) as client:
        response = client.post("/api/consultas", json={**new_query(), "area": {"type": "Polygon", "coordinates": [ring]}})
    assert response.status_code == 422
    assert detail(response)["issues"] == [{"code": "area_invalida"}]


def test_database_down_is_503():
    with client_for(FakeDatabase(down=True)) as client:
        assert client.post("/api/consultas", json=new_query()).status_code == 503


# --- GET /api/consultas/{id} ------------------------------------------------------


def test_the_owner_reads_the_query():
    database = FakeDatabase()
    database.visible["token-dueno"][QUERY_ID] = stored_row(QUERY_ID)
    with client_for(database) as client:
        response = client.get(f"/api/consultas/{QUERY_ID}")
    assert response.status_code == 200
    assert response.json()["id"] == str(QUERY_ID)
    assert response.headers["cache-control"] == "no-store"


def test_cp13_someone_elses_query_looks_like_none_at_all():
    database = FakeDatabase()
    database.visible["token-dueno"][QUERY_ID] = stored_row(QUERY_ID)
    with client_for(database, session=Session(perfil=profile(OTHER), token="token-otro")) as client:
        other = client.get(f"/api/consultas/{QUERY_ID}")
        missing = client.get(f"/api/consultas/{uuid4()}")
    assert other.status_code == missing.status_code == 404
    assert detail(other) == detail(missing)


def test_not_an_id_is_422():
    with client_for(FakeDatabase()) as client:
        assert client.get("/api/consultas/q-0001").status_code == 422


def test_without_a_session_both_are_401():
    app.dependency_overrides[get_database] = lambda: FakeDatabase()
    with TestClient(app) as client:
        assert client.post("/api/consultas", json=new_query()).status_code == 401
        assert client.get(f"/api/consultas/{QUERY_ID}").status_code == 401


# --- which searches CU-17 makes ---------------------------------------------------


def test_each_collection_and_window_is_searched_once():
    catalog = FakeCatalog()
    tasks = ["climateSeries", "terrain", "opticalRecent", "radarHistory", "opticalSeasons", "climateHistory"]
    issues = asyncio.run(missing_scenes(catalog, tasks, BBOX, date(2018, 10, 16), date(2026, 10, 15), (date(2017, 9, 1), date(2017, 10, 31))))
    assert issues == []
    assert sorted(catalog.searches) == [
        ("sentinel-1-rtc", date(2018, 10, 16), date(2026, 10, 15)),
        ("sentinel-2-l2a", date(2017, 9, 1), date(2017, 10, 31)),
        ("sentinel-2-l2a", date(2018, 10, 16), date(2026, 10, 15)),
    ]


def test_terrain_and_climate_need_no_search():
    catalog = FakeCatalog()
    assert asyncio.run(missing_scenes(catalog, ["terrain", "climateSeries"], BBOX, date(2025, 10, 16), date(2026, 10, 15))) == []
    assert catalog.searches == []


def test_no_radar_names_the_radar_task():
    catalog = FakeCatalog(empty={("sentinel-1-rtc", date(2018, 10, 16), date(2026, 10, 15))})
    issues = asyncio.run(missing_scenes(catalog, ["radarHistory", "opticalSeasons"], BBOX, date(2018, 10, 16), date(2026, 10, 15)))
    assert [(issue["task"], issue["source"]) for issue in issues] == [("radarHistory", "Sentinel-1 RTC")]


# --- the STAC catalog -------------------------------------------------------------


def search_with(handler, collection: Collection = SENTINEL_2) -> bool:
    async def run() -> bool:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await StacCatalog(client, retry_after_s=0).has_scenes(collection, BBOX, date(2025, 10, 16), date(2026, 10, 15))

    return asyncio.run(run())


def test_the_search_body():
    bodies: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/api/stac/v1/search"
        bodies.append(json.loads(request.content))
        return httpx.Response(200, json={"features": [{"id": "S2B_x"}]})

    assert search_with(handler)
    assert search_with(handler, SENTINEL_1)
    assert bodies[0] == {
        "collections": ["sentinel-2-l2a"],
        "bbox": BBOX,
        "datetime": "2025-10-16T00:00:00Z/2026-10-15T23:59:59Z",
        "limit": 1,
        "query": {"eo:cloud_cover": {"lt": 80}},
    }
    assert "query" not in bodies[1]


def test_no_features_is_no_scenes():
    assert not search_with(lambda request: httpx.Response(200, json={"type": "FeatureCollection", "features": []}))


@pytest.mark.parametrize("first", [httpx.Response(503), httpx.Response(429)])
def test_a_5xx_or_429_is_retried_once(first):
    answers = [first, httpx.Response(200, json={"features": [{"id": "x"}]})]
    assert search_with(lambda request: answers.pop(0))
    assert answers == []


def test_a_timeout_is_retried_and_a_second_failure_is_unavailable():
    calls: list[int] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(1)
        raise httpx.ReadTimeout("lento", request=request)

    with pytest.raises(CatalogUnavailable):
        search_with(handler)
    assert len(calls) == 2


def test_another_4xx_is_not_retried():
    calls: list[int] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(1)
        return httpx.Response(400, json={"code": "BadRequest"})

    with pytest.raises(CatalogUnavailable):
        search_with(handler)
    assert len(calls) == 1


# --- PostgREST rejections ---------------------------------------------------------


def test_a_rechazar_error_is_read_back():
    response = httpx.Response(
        400, json={"code": "P0001", "message": "saldo_insuficiente", "details": '{"missingCredits": 60}', "hint": "No tienes créditos suficientes."}
    )
    rejected = rejection_of(response)
    assert rejected is not None
    assert (rejected.code, rejected.data, rejected.hint) == ("saldo_insuficiente", {"missingCredits": 60}, "No tienes créditos suficientes.")
    assert rejection_of(httpx.Response(401, json={"message": "Invalid API key"})) is None


# --- what a delivered product carries (step 4.6) -----------------------------------------------

MANIFEST = {
    "product": "DEM",
    "task": "terrain",
    "source": "Copernicus DEM GLO-30",
    "resolutionM": 30,
    "dataDate": "2021-04-22",
    "data": {"kind": "terreno", "elevationM": {"min": 563.1, "median": 580.5, "max": 627.5}},
    "message": None,
    "layers": [
        {"id": "elevacion", "name": "Elevación", "legend": "elevacion", "bounds": [[-33.45, -70.64], [-33.43, -70.62]], "path": "k1/elevacion.png", "range": [563.1, 627.5]},
        {"id": "pendiente", "name": "Pendiente", "legend": "pendiente", "bounds": [[-33.45, -70.64], [-33.43, -70.62]], "path": "k1/pendiente.png"},
    ],
    "comparison": None,
    "files": [{"name": "elevacion.tif", "path": "k1/elevacion.tif"}],
}


class DeliveringDatabase(FakeDatabase):
    def __init__(self, manifests: dict[str, dict] | None = None, sign_fails: bool = False) -> None:
        super().__init__()
        self.manifests = manifests if manifests is not None else {"k1/producto.json": MANIFEST}
        self.sign_fails = sign_fails
        self.signed: list[list[str]] = []
        row = stored_row(QUERY_ID)
        row["estado"] = "completada"
        for item in row["consulta_producto"]:
            item["estado"] = "listo" if item["producto"]["codigo"] == "DEM" else "pendiente"
            item["resultado"] = {"ruta_storage": "k1/producto.json"} if item["producto"]["codigo"] == "DEM" else None
        self.visible["token-dueno"][QUERY_ID] = row

    async def read_json(self, path):
        if path not in self.manifests:
            raise DatabaseError(f"storage {path}: estado 400")
        return self.manifests[path]

    async def sign(self, paths, seconds, names=None):
        if self.sign_fails:
            raise DatabaseError("storage sign: estado 500")
        self.signed.append(paths)
        assert seconds == 3600
        names = names or {}
        return {path: f"https://x.supabase.co/storage/v1/object/sign/resultados/{path}?token=t" + (f"&download={names[path]}" if path in names else "")
                for path in paths}


def test_a_delivered_product_brings_its_signed_layers_and_figures():
    database = DeliveringDatabase()
    with client_for(database) as client:
        dem = next(p for p in client.get(f"/api/consultas/{QUERY_ID}").json()["products"] if p["product"] == "DEM")
    assert dem["status"] == "listo"
    assert (dem["source"], dem["dataDate"], dem["resolutionM"]) == ("Copernicus DEM GLO-30", "2021-04-22", 30)
    assert dem["data"]["elevationM"]["max"] == 627.5
    assert dem["layers"][0] == {
        "id": "elevacion", "name": "Elevación", "legend": "elevacion", "bounds": [[-33.45, -70.64], [-33.43, -70.62]],
        "range": [563.1, 627.5], "url": "https://x.supabase.co/storage/v1/object/sign/resultados/k1/elevacion.png?token=t",
    }
    assert "range" not in dem["layers"][1] and "message" not in dem and "comparison" not in dem
    # Layers and files signed in one request; a file downloads with its name (step 6.3).
    assert database.signed == [["k1/elevacion.png", "k1/pendiente.png", "k1/elevacion.tif"]]
    assert dem["files"] == [{"name": "elevacion.tif", "url": "https://x.supabase.co/storage/v1/object/sign/resultados/k1/elevacion.tif?token=t&download=elevacion.tif"}]


def test_a_product_says_until_when_its_files_last_and_after_that_keeps_its_figures_only():
    """Step 6.6: files 24 hours, figures for good."""
    database = DeliveringDatabase()
    item = next(i for i in database.visible["token-dueno"][QUERY_ID]["consulta_producto"] if i["producto"]["codigo"] == "DEM")
    item["resultado"] |= {"expira_en": "2099-01-01T00:00:00+00:00", "archivos_borrados_en": None}
    with client_for(database) as client:
        dem = next(p for p in client.get(f"/api/consultas/{QUERY_ID}").json()["products"] if p["product"] == "DEM")
    assert dem["filesUntil"] == "2099-01-01T00:00:00+00:00" and "expired" not in dem and dem["layers"]

    for gone in ({"expira_en": "2026-10-01T00:00:00+00:00", "archivos_borrados_en": None},
                 {"expira_en": "2026-10-01T00:00:00+00:00", "archivos_borrados_en": "2026-10-01T00:15:00+00:00"}):
        database = DeliveringDatabase()
        item = next(i for i in database.visible["token-dueno"][QUERY_ID]["consulta_producto"] if i["producto"]["codigo"] == "DEM")
        item["resultado"] |= gone
        with client_for(database) as client:
            dem = next(p for p in client.get(f"/api/consultas/{QUERY_ID}").json()["products"] if p["product"] == "DEM")
        assert dem["expired"] is True and dem["layers"] == [] and "files" not in dem and "filesUntil" not in dem
        assert dem["data"]["elevationM"]["max"] == 627.5
        # Nothing of an expired product is signed.
        assert database.signed == []


def test_the_comparison_layers_are_signed_too():
    manifest = {**MANIFEST, "comparison": {"dataDate": "2023-10-15", "layers": [{**MANIFEST["layers"][0], "id": "elevacion_anterior", "path": "k1/elevacion_anterior.png"}]}}
    with client_for(DeliveringDatabase({"k1/producto.json": manifest})) as client:
        dem = next(p for p in client.get(f"/api/consultas/{QUERY_ID}").json()["products"] if p["product"] == "DEM")
    assert dem["comparison"]["dataDate"] == "2023-10-15"
    assert dem["comparison"]["layers"][0]["url"].endswith("k1/elevacion_anterior.png?token=t")


def test_an_unreadable_manifest_leaves_the_status_only():
    with client_for(DeliveringDatabase(manifests={})) as client:
        response = client.get(f"/api/consultas/{QUERY_ID}")
    assert response.status_code == 200
    dem = next(p for p in response.json()["products"] if p["product"] == "DEM")
    assert dem == {"product": "DEM", "task": "terrain", "status": "listo"}


def test_if_signing_fails_the_figures_still_arrive():
    with client_for(DeliveringDatabase(sign_fails=True)) as client:
        dem = next(p for p in client.get(f"/api/consultas/{QUERY_ID}").json()["products"] if p["product"] == "DEM")
    assert dem["layers"] == [] and dem["data"]["kind"] == "terreno"


def test_storage_reads_and_signs_with_the_secret_key():
    from geoclick_api.config import Settings as ApiSettings
    from geoclick_api.database import SupabaseDatabase

    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if request.url.path.endswith("/object/resultados/k1/producto.json"):
            return httpx.Response(200, json=MANIFEST)
        if request.url.path.endswith("/object/sign/resultados"):
            body = json.loads(request.content)
            return httpx.Response(200, json=[{"path": p, "signedURL": f"/object/sign/resultados/{p}?token=t", "error": None} for p in body["paths"]])
        return httpx.Response(404)

    async def run():
        settings = ApiSettings(supabase_url="https://x.supabase.co", supabase_secret_key="sb_secret_prueba", version="v")
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            database = SupabaseDatabase(settings, client)
            manifest = await database.read_json("k1/producto.json")
            signed = await database.sign(["k1/elevacion.png", "k1/elevacion.tif"], 3600, {"k1/elevacion.tif": "elevación.tif"})
            with pytest.raises(DatabaseError):
                await database.read_json("k1/otro.json")
            return manifest, signed

    manifest, signed = asyncio.run(run())
    assert manifest["product"] == "DEM"
    # A file to download comes as an attachment with its name, encoded.
    assert signed == {
        "k1/elevacion.png": "https://x.supabase.co/storage/v1/object/sign/resultados/k1/elevacion.png?token=t",
        "k1/elevacion.tif": "https://x.supabase.co/storage/v1/object/sign/resultados/k1/elevacion.tif?token=t&download=elevaci%C3%B3n.tif",
    }
    assert all(request.headers["apikey"] == "sb_secret_prueba" for request in seen)
    assert json.loads(seen[1].content) == {"expiresIn": 3600, "paths": ["k1/elevacion.png", "k1/elevacion.tif"]}
