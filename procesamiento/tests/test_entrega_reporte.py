import io
import json
from datetime import date

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader

import main
from geoclick_proc.config import Settings
from geoclick_proc.entrega_reporte import ReporteNoListo, make_report
from test_reporte import FLOODS, SCAN, TERRAIN, png

QUERY = "8b4ad9ee-3e53-47e6-b6a4-74fbd148d258"
AREA = {"type": "Polygon", "coordinates": [[[-72.80, -41.58], [-72.72, -41.58], [-72.72, -41.50], [-72.80, -41.50], [-72.80, -41.58]]]}


class FakeStore:
    def __init__(self, estado: str = "completada") -> None:
        self.files = {"r1/producto.json": json.dumps(TERRAIN).encode(), "r2/producto.json": json.dumps(FLOODS).encode(),
                      "INUND/escaneo_radar.csv": SCAN.encode()}
        self.files |= {f"{m['product']}/{layer['id']}.png": png() for m in (TERRAIN, FLOODS) for layer in m["layers"]}
        self.row = {
            "id": QUERY, "area": AREA, "area_km2": "80.30", "fecha_desde": "2019-01-01", "fecha_hasta": "2026-10-15", "comparar_desde": None,
            "comparar_hasta": None, "creada_en": "2026-11-01T04:10:00+00:00", "creditos_cobrados": 116, "estado": estado,
            "consulta_producto": [
                {"estado": "listo", "mensaje_error": None, "producto": {"codigo": "DEM"}, "resultado": {"ruta_storage": "r1/producto.json"}},
                {"estado": "desde_cache", "mensaje_error": None, "producto": {"codigo": "INUND"}, "resultado": {"ruta_storage": "r2/producto.json"}},
                {"estado": "no_disponible", "mensaje_error": "Sin dos temporadas secas con imágenes en esas fechas; no se cobró.",
                 "producto": {"codigo": "ALUV"}, "resultado": None},
            ],
        }
        self.uploaded: dict[str, tuple[bytes, str]] = {}
        self.calls: list[tuple[str, dict]] = []
        self.downloads: list[str] = []

    def select(self, table, params):
        return [self.row] if params["id"] == f"eq.{QUERY}" else []

    def download(self, path):
        self.downloads.append(path)
        return self.files[path]

    def upload(self, path, data, content_type):
        self.uploaded[path] = (data, content_type)

    def rpc(self, name, args):
        self.calls.append((name, args))


def test_the_report_is_built_from_storage_stored_and_recorded():
    store = FakeStore()
    path = make_report(store, QUERY, date(2026, 11, 1))
    assert path == f"reportes/{QUERY}.pdf"
    data, kind = store.uploaded[path]
    assert kind == "application/pdf" and data.startswith(b"%PDF")
    assert store.calls == [("guardar_reporte", {"p_consulta": QUERY, "p_ruta": path})]
    text = " ".join(" ".join(p.extract_text() for p in PdfReader(io.BytesIO(data)).pages).split())
    # Delivered from the cache counts as delivered; the missing one is named with its reason.
    assert "Terreno" in text and "1 inundación detectada" in text and "Sin dos temporadas secas" in text
    # Every file read once.
    assert len(store.downloads) == len(set(store.downloads))


def test_no_report_for_a_query_still_running_or_unknown():
    with pytest.raises(ReporteNoListo):
        make_report(FakeStore("procesando"), QUERY)
    with pytest.raises(LookupError):
        make_report(FakeStore(), "00000000-0000-4000-8000-000000000000")


def test_the_report_endpoint_needs_the_secret_and_a_query_id(monkeypatch):
    settings = Settings(supabase_url="https://x.supabase.co", supabase_secret_key="sb_secret_x", worker_secret="s3cret", version="v")
    monkeypatch.setattr(main, "get_settings", lambda: settings)
    client = TestClient(main.app)
    assert client.post("/worker/reporte", json={"consulta": QUERY}).status_code == 401
    assert client.post("/worker/reporte", json={"consulta": "x"}, headers={"X-Worker-Secret": "s3cret"}).status_code == 422
    import geoclick_proc.entrega_reporte as entrega

    monkeypatch.setattr(entrega, "make_report", lambda store, consulta: f"reportes/{consulta}.pdf")
    answer = client.post("/worker/reporte", json={"consulta": QUERY}, headers={"X-Worker-Secret": "s3cret"})
    assert answer.status_code == 200 and answer.json() == {"reporte": f"reportes/{QUERY}.pdf"}

    def running(store, consulta):
        raise entrega.ReporteNoListo("procesando")

    monkeypatch.setattr(entrega, "make_report", running)
    assert client.post("/worker/reporte", json={"consulta": QUERY}, headers={"X-Worker-Secret": "s3cret"}).status_code == 409
