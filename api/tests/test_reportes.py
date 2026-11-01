import pytest
from fastapi.testclient import TestClient

from geoclick_api.auth import Session, get_session
from geoclick_api.database import DatabaseError
from geoclick_api.deps import get_database, get_worker
from geoclick_api.worker import ReportNotReady, WorkerError
from main import app
from test_consultas import QUERY_ID, profile, stored_row

URL = f"/api/consultas/{QUERY_ID}/reporte"
PATH = f"reportes/{QUERY_ID}.pdf"


class FakeDatabase:
    def __init__(self, estado: str = "completada", report: str | None = None, down: bool = False) -> None:
        self.rows = {"token-dueno": {QUERY_ID: stored_row(QUERY_ID) | {"estado": estado}}, "token-otro": {}}
        self.report = report
        self.down = down
        self.signed: list[tuple[list[str], int, dict | None]] = []

    async def get_query(self, query_id, user_token):
        return self.rows.get(user_token, {}).get(query_id)

    async def get_report(self, query_id):
        if self.down:
            raise DatabaseError("caída")
        return self.report

    async def sign(self, paths, seconds, names=None):
        self.signed.append((paths, seconds, names))
        return {path: f"https://x.supabase.co/storage/v1/object/sign/resultados/{path}?token=t&download={names[path]}" for path in paths}


class FakeWorker:
    def __init__(self, error: Exception | None = None) -> None:
        self.error = error
        self.made: list = []

    async def make_report(self, query_id):
        self.made.append(query_id)
        if self.error:
            raise self.error
        return PATH


def client_for(database: FakeDatabase, worker: FakeWorker | None = None, token: str = "token-dueno") -> TestClient:
    app.dependency_overrides[get_session] = lambda: Session(perfil=profile(), token=token)
    app.dependency_overrides[get_database] = lambda: database
    app.dependency_overrides[get_worker] = lambda: worker if worker is not None else FakeWorker()
    return TestClient(app)


@pytest.fixture(autouse=True)
def clear_overrides():
    yield
    app.dependency_overrides.clear()


def test_the_first_request_makes_the_report_and_hands_out_a_signed_download():
    database, worker = FakeDatabase(), FakeWorker()
    response = client_for(database, worker).post(URL)
    assert response.status_code == 200
    name = f"geoclick_{str(QUERY_ID)[:8]}.pdf"
    assert response.json() == {"url": f"https://x.supabase.co/storage/v1/object/sign/resultados/{PATH}?token=t&download={name}", "fileName": name}
    assert worker.made == [QUERY_ID] and database.signed == [([PATH], 3600, {PATH: name})]
    assert response.headers["cache-control"] == "no-store"


def test_a_report_made_before_is_signed_again_not_rebuilt():
    database, worker = FakeDatabase(report=PATH), FakeWorker()
    assert client_for(database, worker).post(URL).status_code == 200
    assert worker.made == []


@pytest.mark.parametrize("estado", ["pendiente", "procesando"])
def test_no_report_until_the_query_ends(estado):
    worker = FakeWorker()
    response = client_for(FakeDatabase(estado), worker).post(URL)
    assert response.status_code == 409 and response.json()["detail"]["codigo"] == "reporte_no_listo"
    assert worker.made == []


def test_partial_queries_have_their_report_too():
    assert client_for(FakeDatabase("parcial")).post(URL).status_code == 200


def test_cp13_someone_elses_query_has_no_report():
    worker = FakeWorker()
    response = client_for(FakeDatabase(), worker, token="token-otro").post(URL)
    assert response.status_code == 404 and worker.made == []


@pytest.mark.parametrize(("database", "worker", "status", "code"), [
    (FakeDatabase(down=True), FakeWorker(), 503, "sin_reporte"),
    (FakeDatabase(), FakeWorker(WorkerError("caído")), 503, "sin_reporte"),
    (FakeDatabase(), FakeWorker(ReportNotReady("x")), 409, "reporte_no_listo"),
])
def test_failures_say_what_to_do(database, worker, status, code):
    response = client_for(database, worker).post(URL)
    assert response.status_code == status and response.json()["detail"]["codigo"] == code


def test_without_the_worker_secret_the_service_is_unavailable():
    app.dependency_overrides[get_session] = lambda: Session(perfil=profile(), token="token-dueno")
    app.dependency_overrides[get_database] = lambda: FakeDatabase()
    app.dependency_overrides[get_worker] = lambda: None
    assert TestClient(app).post(URL).status_code == 503


def expire(database: FakeDatabase) -> FakeDatabase:
    for item in database.rows["token-dueno"][QUERY_ID]["consulta_producto"]:
        item["resultado"] = {"ruta_storage": "k/producto.json", "expira_en": "2026-10-01T00:00:00+00:00", "archivos_borrados_en": "2026-10-01T00:15:00+00:00"}
    return database


def test_after_24_hours_a_new_report_cannot_be_made_but_one_made_before_still_serves():
    worker = FakeWorker()
    response = client_for(expire(FakeDatabase()), worker).post(URL)
    assert response.status_code == 410 and response.json()["detail"]["codigo"] == "reporte_vencido" and worker.made == []
    assert client_for(expire(FakeDatabase(report=PATH)), worker).post(URL).status_code == 200
