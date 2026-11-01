from fastapi.testclient import TestClient

import main
from geoclick_proc.config import Settings
from geoclick_proc.limpieza import clean_expired


class FakeStore:
    def __init__(self) -> None:
        self.files = {
            "k1": ["k1/producto.json", "k1/elevacion.png", "k1/elevacion.tif"],
            "k2": ["k2/producto.json", "k2/precipitacion_diaria.csv"],
        }
        self.expired = [{"id": "r1", "clave_cache": "k1"}, {"id": "r2", "clave_cache": "k2"}]
        self.reports = [{"ruta_storage": "reportes/c1.pdf"}]
        self.removed: list[str] = []

    def rpc(self, name, args):
        if name == "tomar_resultados_vencidos":
            taken, self.expired = self.expired, []
            return taken
        if name == "tomar_reportes_vencidos":
            taken, self.reports = self.reports, []
            return taken
        raise AssertionError(name)

    def files_in(self, folder):
        return self.files[folder]

    def remove(self, paths):
        self.removed += paths


def test_expired_files_go_and_the_figures_stay():
    store = FakeStore()
    assert clean_expired(store) == {"resultados": 2, "archivos": 3, "reportes": 1}
    assert sorted(store.removed) == ["k1/elevacion.png", "k1/elevacion.tif", "k2/precipitacion_diaria.csv", "reportes/c1.pdf"]
    # Taken once: a second call finds nothing.
    assert clean_expired(store) == {"resultados": 0, "archivos": 0, "reportes": 0}


def test_the_clean_up_endpoint_needs_the_secret(monkeypatch):
    settings = Settings(supabase_url="https://x.supabase.co", supabase_secret_key="sb_secret_x", worker_secret="s3cret", version="v")
    monkeypatch.setattr(main, "get_settings", lambda: settings)
    client = TestClient(main.app)
    assert client.post("/worker/limpieza").status_code == 401
    import geoclick_proc.limpieza as limpieza

    monkeypatch.setattr(limpieza, "clean_expired", lambda store: {"resultados": 0, "archivos": 0, "reportes": 0})
    answer = client.post("/worker/limpieza", headers={"X-Worker-Secret": "s3cret"})
    assert answer.status_code == 200 and answer.json() == {"limpieza": {"resultados": 0, "archivos": 0, "reportes": 0}}
