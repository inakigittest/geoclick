import json
from datetime import date

import pytest
from fastapi.testclient import TestClient
from shapely.geometry import box

import main
from geoclick_proc import worker
from geoclick_proc.area import Area
from geoclick_proc.config import Settings, load_settings
from geoclick_proc.salidas import Capa, Producto
from geoclick_proc.worker import Consulta, Tarea, cache_key, drain, run_task

AREA = Area(box(-70.64, -33.4466, -70.62, -33.43))


def consulta(**changes) -> Consulta:
    base = dict(id="c1", area=AREA, date_from=date(2025, 10, 16), date_to=date(2026, 10, 15), compare=None, settled=False)
    return Consulta(**{**base, **changes})


class FakeBackend:
    def __init__(self, queries: dict[str, Consulta] | None = None, tasks: list[Tarea] | None = None) -> None:
        self.queries = queries if queries is not None else {"c1": consulta()}
        self.tasks = list(tasks or [])
        self.archived: list[int] = []
        self.completed: list[tuple[str, str, list[dict]]] = []
        self.files: dict[str, tuple[bytes, str]] = {}
        self.cache: dict[str, str] = {}
        self.blocked: set[str] = set()
        self.provider_log: list[tuple[str, bool]] = []
        self.shared_tokens: list[dict] = []
        self.taken: list[tuple[str, int, str | None]] = []
        self.saved_tokens: list[tuple[str, str, str]] = []
        self.climate_cells: dict[tuple[float, float], dict] = {}
        self.backup: dict | None = None
        self.backup_asked: list[str] = []

    def take(self, cola, seconds, tarea=None):
        self.taken.append((cola, seconds, tarea))
        for i, waiting in enumerate(self.tasks):
            if waiting.cola == cola and (tarea is None or waiting.tarea == tarea):
                return self.tasks.pop(i)
        return None

    def archive(self, cola, msg_id):
        self.archived.append(msg_id)

    def query(self, consulta_id):
        return self.queries.get(consulta_id)

    def cached(self, clave):
        return self.cache.get(clave)

    def upload(self, path, data, content_type):
        self.files[path] = (data, content_type)

    def complete(self, consulta_id, tarea, productos):
        self.completed.append((consulta_id, tarea, productos))

    def provider_blocked(self, name):
        return name in self.blocked

    def record_provider(self, name, ok):
        self.provider_log.append((name, ok))

    def backup_source(self, tarea):
        self.backup_asked.append(tarea)
        return self.backup

    def tokens(self):
        return self.shared_tokens

    def save_token(self, url, token, expiry):
        self.saved_tokens.append((url, token, expiry))

    def climate_cell(self, lat, lon):
        return self.climate_cells.get((lat, lon))

    def save_climate_cell(self, lat, lon, cell):
        self.climate_cells[(lat, lon)] = cell


def terrain_result(q: Consulta) -> list[Producto]:
    layer = Capa("elevacion", "Elevación", "elevacion", b"png", [[-33.45, -70.64], [-33.43, -70.62]], range=[500.0, 600.0])
    return [
        Producto("DEM", "terrain", "Copernicus DEM GLO-30", 30, "2021-04-22", {"kind": "terreno"}, [layer], {"elevacion.tif": b"tif"}),
        Producto("COB", "terrain", "ESA WorldCover v200", 20, "2021-12-31", {"kind": "cobertura", "classes": []}),
    ]


def task(tarea: str = "terrain", intentos: int = 1, msg_id: int = 7, consulta_id: str = "c1") -> Tarea:
    return Tarea(msg_id=msg_id, intentos=intentos, consulta_id=consulta_id, tarea=tarea)


def test_a_delivered_task_stores_its_files_and_records_its_products():
    backend = FakeBackend()
    assert run_task(backend, task(), {"terrain": terrain_result}) == "listo"
    (consulta_id, tarea, products), = backend.completed
    assert (consulta_id, tarea) == ("c1", "terrain")
    dem = products[0]
    key = cache_key("DEM", consulta())
    assert dem["producto"] == "DEM" and dem["estado"] == "listo"
    assert dem["resultado"] == {"clave": key, "ruta": f"{key}/producto.json", "fecha_dato": "2021-04-22", "proveedor": "Microsoft Planetary Computer"}
    assert backend.files[f"{key}/elevacion.png"][1] == "image/png"
    assert backend.files[f"{key}/elevacion.tif"][1] == "image/tiff"
    manifest = json.loads(backend.files[f"{key}/producto.json"][0])
    assert manifest["layers"] == [{"id": "elevacion", "name": "Elevación", "legend": "elevacion", "bounds": [[-33.45, -70.64], [-33.43, -70.62]], "path": f"{key}/elevacion.png", "range": [500.0, 600.0]}]
    assert manifest["files"] == [{"name": "elevacion.tif", "path": f"{key}/elevacion.tif"}]
    assert (manifest["source"], manifest["dataDate"], manifest["resolutionM"]) == ("Copernicus DEM GLO-30", "2021-04-22", 30)
    assert backend.archived == [7]
    assert backend.provider_log == [("Microsoft Planetary Computer", True)]


def test_nothing_to_deliver_is_no_disponible_with_its_reason():
    backend = FakeBackend()
    assert run_task(backend, task("opticalRecent"), {"opticalRecent": lambda q: None}) == "no_disponible"
    products = backend.completed[0][2]
    assert [(p["producto"], p["estado"]) for p in products] == [("IMG", "no_disponible"), ("NDVI", "no_disponible")]
    assert products[0]["mensaje"] == "Sin imágenes despejadas en esas fechas; no se cobró."
    assert backend.archived == [7]


def test_a_cached_result_is_reused_without_computing():
    backend = FakeBackend()
    backend.cache = {cache_key("DEM", consulta()): "r-dem", cache_key("COB", consulta()): "r-cob"}

    def must_not_run(q):
        raise AssertionError("computed despite the cache")

    assert run_task(backend, task(), {"terrain": must_not_run}) == "cache"
    assert backend.completed[0][2] == [
        {"producto": "DEM", "estado": "desde_cache", "resultado_id": "r-dem"},
        {"producto": "COB", "estado": "desde_cache", "resultado_id": "r-cob"},
    ]
    assert backend.files == {}


def test_the_cache_key_follows_what_each_product_depends_on():
    later = consulta(date_from=date(2020, 1, 1))
    # Terrain does not depend on the dates; the images and the climate do.
    assert cache_key("DEM", consulta()) == cache_key("DEM", later)
    assert cache_key("IMG", consulta()) != cache_key("IMG", later)
    assert cache_key("TEMP", consulta()) != cache_key("TEMP", later)
    compared = consulta(compare=(date(2023, 8, 17), date(2023, 10, 15)))
    assert cache_key("NDVI", consulta()) != cache_key("NDVI", compared)
    assert cache_key("TEMP", consulta()) == cache_key("TEMP", compared)
    assert cache_key("DEM", consulta()) != cache_key("COB", consulta())


def test_a_provider_error_is_retried_and_after_three_attempts_refunded():
    def broken(q):
        raise ConnectionError("Planetary Computer no responde")

    backend = FakeBackend()
    assert run_task(backend, task(intentos=1), {"terrain": broken}) == "reintento"
    assert backend.archived == [] and backend.completed == []
    assert run_task(backend, task(intentos=3), {"terrain": broken}) == "no_disponible"
    assert backend.completed[0][2][0]["mensaje"] == "El proveedor de datos no respondió; no se cobró."
    assert backend.archived == [7]
    assert backend.provider_log == [("Microsoft Planetary Computer", False)] * 2


def test_a_task_that_keeps_coming_back_is_given_up():
    backend = FakeBackend()
    assert run_task(backend, task(intentos=4), {"terrain": terrain_result}) == "no_disponible"
    assert backend.files == {}


def test_an_open_circuit_skips_the_provider():
    backend = FakeBackend()
    backend.blocked = {"Microsoft Planetary Computer"}
    assert run_task(backend, task(), {"terrain": terrain_result}) == "no_disponible"
    assert backend.files == {}


EARTH_SEARCH = {
    "nombre": "Earth Search", "tipo": "stac", "url_base": "https://earth-search.aws.element84.com/v1", "coleccion": "sentinel-2-c1-l2a",
    "bandas": {"B02": "blue", "B03": "green", "B04": "red", "B08": "nir", "SCL": "scl"},
}


def optical_from_source(fail_on: set[str]):
    """opticalRecent that reads FUENTE_S2, as optical_products does, and fails for the sources named."""
    from geoclick_proc.optico import FUENTE_S2

    seen: list[str] = []

    def compute(q):
        fuente = FUENTE_S2.get()
        seen.append(fuente.nombre)
        if fuente.nombre in fail_on:
            raise RuntimeError("catálogo caído")
        source = f"Sentinel-2 L2A ({fuente.nombre})" if fuente.respaldo else "Sentinel-2 L2A"
        return [Producto(code, "opticalRecent", source, 10, "2026-11-13", None) for code in ("IMG", "NDVI")]

    return compute, seen


def test_planetary_computer_failing_falls_to_the_stac_backup_in_the_same_invocation():
    backend = FakeBackend()
    backend.backup = EARTH_SEARCH
    compute, seen = optical_from_source({"Microsoft Planetary Computer"})
    assert run_task(backend, task("opticalRecent"), {"opticalRecent": compute}) == "listo"
    assert seen == ["Microsoft Planetary Computer", "Earth Search"]
    products = backend.completed[0][2]
    assert {p["resultado"]["proveedor"] for p in products} == {"Earth Search"}
    manifest = json.loads(backend.files[f"{products[0]['resultado']['clave']}/producto.json"][0])
    assert manifest["source"] == "Sentinel-2 L2A (Earth Search)"
    assert backend.provider_log == [("Microsoft Planetary Computer", False), ("Earth Search", True)]


def test_an_open_circuit_goes_straight_to_the_stac_backup():
    backend = FakeBackend()
    backend.backup = EARTH_SEARCH
    backend.blocked = {"Microsoft Planetary Computer"}
    compute, seen = optical_from_source(set())
    assert run_task(backend, task("opticalRecent"), {"opticalRecent": compute}) == "listo"
    assert seen == ["Earth Search"]
    assert backend.provider_log == [("Earth Search", True)]


def test_without_a_working_backup_the_task_comes_back_as_before():
    # Both down: each failure moves its own circuit and the task is retried later.
    backend = FakeBackend()
    backend.backup = EARTH_SEARCH
    compute, seen = optical_from_source({"Microsoft Planetary Computer", "Earth Search"})
    assert run_task(backend, task("opticalRecent"), {"opticalRecent": compute}) == "reintento"
    assert backend.provider_log == [("Microsoft Planetary Computer", False), ("Earth Search", False)]
    # The backup's circuit open too: not delivered, not charged.
    backend = FakeBackend()
    backend.backup = EARTH_SEARCH
    backend.blocked = {"Microsoft Planetary Computer", "Earth Search"}
    assert run_task(backend, task("opticalRecent"), {"opticalRecent": compute}) == "no_disponible"
    assert backend.completed[0][2][0]["mensaje"] == "El proveedor de datos no respondió; no se cobró."


def test_the_backup_is_asked_only_when_planetary_computer_fails_and_only_for_the_image():
    backend = FakeBackend()
    backend.backup = EARTH_SEARCH
    compute, _ = optical_from_source(set())
    assert run_task(backend, task("opticalRecent"), {"opticalRecent": compute}) == "listo"
    assert backend.backup_asked == []
    backend.blocked = {"Microsoft Planetary Computer"}
    assert run_task(backend, task("terrain", msg_id=8), {"terrain": terrain_result}) == "no_disponible"
    assert backend.backup_asked == []


def test_the_climate_backup_is_recorded_as_its_provider():
    def nasa(q):
        return [Producto("TEMP", "climateSeries", "NASA POWER (MERRA-2)", None, "2026-10-25", {"kind": "serie_mensual"}),
                Producto("PRECIP", "climateSeries", "NASA POWER (MERRA-2)", None, "2026-10-25", {"kind": "serie_mensual"})]

    backend = FakeBackend()
    assert run_task(backend, task("climateSeries"), {"climateSeries": nasa}) == "listo"
    assert {p["resultado"]["proveedor"] for p in backend.completed[0][2]} == {"NASA POWER"}
    assert backend.provider_log == []


def test_a_deleted_or_settled_query_is_just_archived():
    backend = FakeBackend(queries={"c2": consulta(id="c2", settled=True)})
    assert run_task(backend, task(consulta_id="c1")) == "descartada"
    assert run_task(backend, task(consulta_id="c2", msg_id=8)) == "descartada"
    assert run_task(backend, task("noExiste", msg_id=9)) == "tarea_desconocida"
    assert backend.archived == [7, 8, 9] and backend.completed == []


def test_drain_stops_when_the_queue_is_empty_or_time_runs_out(monkeypatch):
    monkeypatch.setitem(worker.CALCULOS, "terrain", terrain_result)
    backend = FakeBackend(tasks=[task(msg_id=1), task(msg_id=2)])
    assert [t["resultado"] for t in drain(backend, 240).tareas] == ["listo", "listo"]

    ticks = iter([0, 0, 1, 300, 300])
    backend = FakeBackend(tasks=[task(msg_id=1), task(msg_id=2)])
    assert len(drain(backend, 240, clock=lambda: next(ticks)).tareas) == 1
    assert len(backend.tasks) == 1


def test_drain_survives_a_storage_failure(monkeypatch):
    monkeypatch.setitem(worker.CALCULOS, "terrain", terrain_result)
    backend = FakeBackend(tasks=[task(msg_id=1)])

    def failing_upload(path, data, content_type):
        raise OSError("Storage caído")

    backend.upload = failing_upload
    assert [t["resultado"] for t in drain(backend, 240).tareas] == ["error"]
    assert backend.archived == []


# --- the web endpoint -------------------------------------------------------------------


def test_the_endpoint_needs_its_secret(monkeypatch):
    settings = Settings(supabase_url="https://x.supabase.co", supabase_secret_key="sb_secret_x", worker_secret="s3cret", version="abc1234")
    monkeypatch.setattr(main, "get_settings", lambda: settings)
    ran: list[bool] = []
    monkeypatch.setattr(worker, "drain", lambda backend, budget: ran.append(True) or worker.Resumen())
    with TestClient(main.app) as client:
        assert client.post("/worker/rapida").status_code == 401
        assert client.post("/worker/rapida", headers={"X-Worker-Secret": "otro"}).status_code == 401
        assert client.post("/worker/rapida", headers={"X-Worker-Secret": "s3cret"}).json() == {"tareas": []}
        assert client.get("/worker/health").json() == {"estado": "ok", "configurado": True, "procesamiento": "ok", "version": "abc1234"}
    assert ran == [True]


def test_without_a_secret_the_worker_refuses(monkeypatch):
    settings = Settings(supabase_url="https://x.supabase.co", supabase_secret_key="sb_secret_x", worker_secret=None, version="local")
    monkeypatch.setattr(main, "get_settings", lambda: settings)
    with TestClient(main.app) as client:
        assert client.post("/worker/rapida", headers={"X-Worker-Secret": ""}).status_code == 503


def test_settings_prefer_the_environment_then_the_first_file(tmp_path):
    first, second = tmp_path / "a.env", tmp_path / "b.env"
    first.write_text("WORKER_SECRET=del_primero\n", encoding="utf-8")
    second.write_text("WORKER_SECRET=del_segundo\nSUPABASE_URL=https://y.supabase.co/\nSUPABASE_SECRET_KEY=k\n", encoding="utf-8")
    settings = load_settings(env={}, files=(first, second))
    assert (settings.worker_secret, settings.supabase_url, settings.configured) == ("del_primero", "https://y.supabase.co", True)
    assert load_settings(env={"WORKER_SECRET": "del_entorno"}, files=(first, second)).worker_secret == "del_entorno"


@pytest.fixture(autouse=True)
def clean_settings_cache():
    yield
    main.get_settings.cache_clear()


def test_each_task_reports_where_its_time_went(monkeypatch):
    from geoclick_proc.cronometro import fase

    def measured(q):
        with fase("lectura"):
            pass
        return terrain_result(q)

    monkeypatch.setitem(worker.CALCULOS, "terrain", measured)
    backend = FakeBackend(tasks=[task(msg_id=1)])
    (entry,) = drain(backend, 240).tareas
    assert set(entry["fases"]) == {"tokens", "lectura", "subida", "base"}
    assert all(seconds >= 0 for seconds in entry["fases"].values())


def test_phases_add_up_and_stay_out_of_other_tasks():
    from geoclick_proc.cronometro import fase, medir

    with fase("fuera"):
        pass
    with medir() as first:
        with fase("a"):
            pass
        with fase("a"):
            pass
    with medir() as second:
        pass
    assert set(first) == {"a"} and second == {}


# --- shared Planetary Computer tokens (step 4.7) ------------------------------------------------


def test_shared_tokens_are_loaded_before_a_task_and_new_ones_saved_after(monkeypatch):
    from datetime import datetime, timedelta, timezone

    from planetary_computer.sas import TOKEN_CACHE, SASToken

    from geoclick_proc import tokens

    monkeypatch.setattr(tokens, "TOKEN_CACHE", {})
    later = (datetime.now(timezone.utc) + timedelta(minutes=40)).isoformat()
    backend = FakeBackend()
    backend.shared_tokens = [{"url": "https://pc/token/s2", "token": "sv=compartido", "expira_en": later}]

    before = tokens.load(backend)
    assert tokens.TOKEN_CACHE["https://pc/token/s2"].token == "sv=compartido"
    # During the task the instance obtains a token for another container.
    tokens.TOKEN_CACHE["https://pc/token/dem"] = SASToken(token="sv=nuevo", expiry=datetime.now(timezone.utc) + timedelta(minutes=45))
    tokens.save_new(backend, before)
    assert [(url, token) for url, token, _ in backend.saved_tokens] == [("https://pc/token/dem", "sv=nuevo")]
    assert TOKEN_CACHE is not tokens.TOKEN_CACHE  # the real cache was not touched by this test


def test_a_longer_lived_token_in_the_instance_is_kept(monkeypatch):
    from datetime import datetime, timedelta, timezone

    from planetary_computer.sas import SASToken

    from geoclick_proc import tokens

    own = SASToken(token="sv=propio", expiry=datetime.now(timezone.utc) + timedelta(minutes=44))
    monkeypatch.setattr(tokens, "TOKEN_CACHE", {"https://pc/token/s2": own})
    backend = FakeBackend()
    backend.shared_tokens = [{"url": "https://pc/token/s2", "token": "sv=viejo", "expira_en": (datetime.now(timezone.utc) + timedelta(minutes=10)).isoformat()}]
    tokens.load(backend)
    assert tokens.TOKEN_CACHE["https://pc/token/s2"].token == "sv=propio"


def test_without_the_shared_store_the_task_still_runs(monkeypatch):
    from geoclick_proc import tokens

    monkeypatch.setattr(tokens, "TOKEN_CACHE", {})
    monkeypatch.setitem(worker.CALCULOS, "terrain", terrain_result)
    backend = FakeBackend(tasks=[task(msg_id=1)])

    def broken():
        raise OSError("Supabase no responde")

    backend.tokens = broken
    assert [t["resultado"] for t in drain(backend, 240).tareas] == ["listo"]


def test_tokens_close_to_expiry_are_renewed_ahead(monkeypatch):
    from datetime import datetime, timedelta, timezone

    from planetary_computer.sas import SASToken

    from geoclick_proc import tokens

    base = "https://planetarycomputer.microsoft.com/api/sas/v1/token"
    now = datetime.now(timezone.utc)
    cache = {
        f"{base}/sentinel2l2a01/sentinel2-l2": SASToken(token="sv=s2", expiry=now + timedelta(minutes=10)),
        f"{base}/elevationeuwest/copernicus-dem": SASToken(token="sv=dem", expiry=now + timedelta(minutes=40)),
    }
    monkeypatch.setattr(tokens, "TOKEN_CACHE", cache)
    asked: list[tuple[str, str]] = []

    def request(account, container):
        asked.append((account, container))
        if container == "esa-worldcover":
            raise RuntimeError("429")
        cache[f"{base}/{account}/{container}"] = SASToken(token=f"sv={container}-nuevo", expiry=now + timedelta(minutes=45))

    backend = FakeBackend()
    outcome = tokens.refresh(backend, request=request)
    assert outcome == {
        "sentinel2-l2": "renovado", "copernicus-dem": "vigente", "esa-worldcover": "error: RuntimeError",
        "sentinel1-grd-rtc": "renovado", "jrcglobalwater": "renovado",
    }
    assert ("elevationeuwest", "copernicus-dem") not in asked and len(asked) == 4
    assert {url.rsplit("/", 1)[-1] for url, _, _ in backend.saved_tokens} == {"sentinel2-l2", "sentinel1-grd-rtc", "jrcglobalwater"}


def test_the_tokens_endpoint_needs_the_secret(monkeypatch):
    settings = Settings(supabase_url="https://x.supabase.co", supabase_secret_key="sb_secret_x", worker_secret="s3cret", version="v")
    monkeypatch.setattr(main, "get_settings", lambda: settings)
    with TestClient(main.app) as client:
        assert client.post("/worker/tokens").status_code == 401
        assert client.post("/worker/tokens", headers={"X-Worker-Secret": "otro"}).status_code == 401


# --- the historical queue (step 5.2) -------------------------------------------------------------


def historical(tarea: str = "climateHistory", msg_id: int = 20) -> Tarea:
    return Tarea(msg_id=msg_id, intentos=1, consulta_id="c1", tarea=tarea, cola=worker.COLA_HISTORICA)


def test_a_historical_task_not_computed_is_not_taken(monkeypatch):
    assert worker.historical_tasks() == ["radarHistory", "opticalSeasons", "climateHistory"]
    monkeypatch.delitem(worker.CALCULOS, "climateHistory")
    backend = FakeBackend(tasks=[historical()])
    assert worker.drain_historical(backend).tareas == []
    # Only the tasks it computes are asked for: the climate task stays in the queue, with no attempt against it.
    assert backend.taken == [(worker.COLA_HISTORICA, worker.VISIBILIDAD_HISTORICA_S, t) for t in ("radarHistory", "opticalSeasons")]
    assert len(backend.tasks) == 1


def test_the_climate_history_sees_the_workers_cell_store(monkeypatch):
    from geoclick_proc.clima import ALMACEN

    seen = []

    def history(q):
        seen.append(ALMACEN.get())
        return [Producto("CLIMA_HIST", "climateHistory", "ERA5/ERA5-Land vía Open-Meteo", None, "2026-10-25", {"kind": "clima_historico"})]

    monkeypatch.setitem(worker.CALCULOS, "climateHistory", history)
    backend = FakeBackend(tasks=[historical()])
    assert [t["resultado"] for t in worker.drain_historical(backend).tareas] == ["listo"]
    assert seen == [backend] and ALMACEN.get() is None
    assert backend.completed[0][2][0]["resultado"]["proveedor"] == "Open-Meteo"


def test_the_floods_task_delivers_inund(monkeypatch):
    def floods(q):
        return [Producto("INUND", "radarHistory", "Sentinel-1 RTC, JRC y Copernicus DEM", 20, "2026-10-13",
                         {"kind": "inundaciones", "radarPasses": 316, "events": []}, files={"escaneo_radar.csv": b"fecha"})]

    monkeypatch.setitem(worker.CALCULOS, "radarHistory", floods)
    backend = FakeBackend(tasks=[historical("radarHistory")])
    assert [t["resultado"] for t in worker.drain_historical(backend).tareas] == ["listo"]
    [(_, tarea, records)] = backend.completed
    assert tarea == "radarHistory" and [r["producto"] for r in records] == ["INUND"]
    assert records[0]["resultado"]["proveedor"] == worker.PLANETARY_COMPUTER


def test_the_seasons_task_delivers_aluv_and_incen_or_refunds_both(monkeypatch):
    def seasons(q):
        data = {"kind": "temporadas", "seasons": [{"from": 2025, "to": 2026, "ha": 1.2}]}
        return [Producto(code, "opticalSeasons", "Sentinel-2 L2A", 20, "2026-03-10", data) for code in ("ALUV", "INCEN")]

    monkeypatch.setitem(worker.CALCULOS, "opticalSeasons", seasons)
    backend = FakeBackend(tasks=[historical("opticalSeasons")])
    assert [t["resultado"] for t in worker.drain_historical(backend).tareas] == ["listo"]
    assert [r["producto"] for r in backend.completed[0][2]] == ["ALUV", "INCEN"]

    monkeypatch.setitem(worker.CALCULOS, "opticalSeasons", lambda q: None)
    backend = FakeBackend(tasks=[historical("opticalSeasons")])
    worker.drain_historical(backend)
    assert {(r["producto"], r["mensaje"]) for r in backend.completed[0][2]} == {("ALUV", worker.SIN_TEMPORADAS), ("INCEN", worker.SIN_TEMPORADAS)}


def test_without_rivers_or_passes_the_floods_are_refunded(monkeypatch):
    monkeypatch.setitem(worker.CALCULOS, "radarHistory", lambda q: None)
    backend = FakeBackend(tasks=[historical("radarHistory")])
    worker.drain_historical(backend)
    assert backend.completed[0][2] == [{"producto": "INUND", "estado": "no_disponible", "mensaje": worker.SIN_RADAR}]


def test_one_historical_task_per_call_archived_in_its_queue(monkeypatch):
    def climate(q):
        return [Producto("CLIMA_HIST", "climateHistory", "ERA5/ERA5-Land vía Open-Meteo", None, "2026-10-25", {"kind": "clima_historico"})]

    monkeypatch.setitem(worker.TAREAS, "climateHistory", (("CLIMA_HIST",), "Open-Meteo", "Sin datos de clima; no se cobró."))
    monkeypatch.setitem(worker.CALCULOS, "climateHistory", climate)
    backend = FakeBackend(tasks=[historical(msg_id=20), historical(msg_id=21), task(msg_id=1)])
    summary = worker.drain_historical(backend)
    assert [(t["tarea"], t["resultado"]) for t in summary.tareas] == [("climateHistory", "listo")]
    # Floods and seasons come first; none is waiting, so the climate task is taken.
    assert backend.taken == [(worker.COLA_HISTORICA, worker.VISIBILIDAD_HISTORICA_S, t) for t in ("radarHistory", "opticalSeasons", "climateHistory")]
    assert backend.archived == [20]
    # The other historical task and the fast one wait for their own calls.
    assert [t.msg_id for t in backend.tasks] == [21, 1]


def test_the_historical_endpoint_needs_the_secret(monkeypatch):
    settings = Settings(supabase_url="https://x.supabase.co", supabase_secret_key="sb_secret_x", worker_secret="s3cret", version="v")
    monkeypatch.setattr(main, "get_settings", lambda: settings)
    with TestClient(main.app) as client:
        assert client.post("/worker/historica").status_code == 401
        assert client.post("/worker/historica", headers={"X-Worker-Secret": "otro"}).status_code == 401


def test_cp08_open_meteos_circuit_reaches_the_climate_and_moves_with_its_answers():
    seen = []

    def climate(q):
        from geoclick_proc.clima import CIRCUITO

        breaker = CIRCUITO.get()
        seen.append(breaker.bloqueados)
        breaker.anotar("NASA POWER", True)
        return [Producto("TEMP", "climateSeries", "NASA POWER (MERRA-2)", None, "2026-10-25", {"kind": "serie_mensual"}),
                Producto("PRECIP", "climateSeries", "NASA POWER (MERRA-2)", None, "2026-10-25", {"kind": "serie_mensual"})]

    backend = FakeBackend()
    backend.blocked = {"Open-Meteo"}
    assert run_task(backend, task("climateSeries"), {"climateSeries": climate}) == "listo"
    assert seen == [frozenset({"Open-Meteo"})]
    assert backend.provider_log == [("NASA POWER", True)]
    assert {p["resultado"]["proveedor"] for p in backend.completed[0][2]} == {"NASA POWER"}
