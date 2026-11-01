"""The PDF report of a query, made the first time someone asks for it (step 6.2, the author's choice): the API
calls /worker/reporte, which reads what the query left in Storage, builds the PDF (reporte.py), stores it next
to the results and records it in `reporte` for 30 days."""

import json
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from typing import Any, Protocol

from .area import Area
from .reporte import DatosReporte, build_report

COLUMNAS = (
    "id,area,area_km2,fecha_desde,fecha_hasta,comparar_desde,comparar_hasta,creada_en,creditos_cobrados,estado,"
    "consulta_producto(estado,mensaje_error,producto(codigo),resultado(ruta_storage))"
)
TERMINADA = ("completada", "parcial")
ENTREGADO = ("listo", "desde_cache")
# Files the report reads besides the layers.
TABLAS_DEL_REPORTE = ("escaneo_radar.csv",)
LECTURAS = 8


class ReporteNoListo(Exception):
    """The query is still running: its report waits until it ends."""


class Store(Protocol):
    def select(self, table: str, params: dict[str, str]) -> list[dict[str, Any]]: ...
    def download(self, path: str) -> bytes: ...
    def upload(self, path: str, data: bytes, content_type: str) -> None: ...
    def rpc(self, name: str, args: dict[str, Any]) -> Any: ...


def report_path(consulta_id: str) -> str:
    return f"reportes/{consulta_id}.pdf"


def report_data(store: Store, consulta_id: str, pool: ThreadPoolExecutor) -> DatosReporte:
    """The query, its products' states and the manifests of the delivered ones."""
    rows = store.select("consulta", {"select": COLUMNAS, "id": f"eq.{consulta_id}"})
    if not rows:
        raise LookupError(consulta_id)
    row = rows[0]
    if row["estado"] not in TERMINADA:
        raise ReporteNoListo(row["estado"])
    items = row.get("consulta_producto") or []
    states = {item["producto"]["codigo"]: {"status": item["estado"], "message": item.get("mensaje_error")} for item in items}
    paths = {item["producto"]["codigo"]: item["resultado"]["ruta_storage"] for item in items
             if item["estado"] in ENTREGADO and item.get("resultado")}
    manifests = dict(zip(paths, pool.map(lambda path: json.loads(store.download(path)), paths.values()), strict=True))
    compare = (row["comparar_desde"], row["comparar_hasta"]) if row.get("comparar_desde") else None
    return DatosReporte(
        id=row["id"], polygon=list(Area.from_geojson(row["area"]).polygon.exterior.coords), area_km2=float(row["area_km2"]),
        date_from=row["fecha_desde"], date_to=row["fecha_hasta"], created_at=row["creada_en"], states=states,
        manifests=manifests, compare=compare, charged_credits=row.get("creditos_cobrados"),
    )


def make_report(store: Store, consulta_id: str, generated: date | None = None) -> str:
    """Builds, stores and records the report; returns its path in the bucket."""
    with ThreadPoolExecutor(LECTURAS) as pool:
        datos = report_data(store, consulta_id, pool)
        # The layers and tables the report draws, read at the same time.
        wanted = [entry["path"] for m in datos.manifests.values()
                  for entry in (m.get("layers") or []) + ((m.get("comparison") or {}).get("layers") or [])]
        wanted += [f["path"] for m in datos.manifests.values() for f in m.get("files") or [] if f["name"] in TABLAS_DEL_REPORTE]
        files = dict(zip(wanted, pool.map(store.download, wanted), strict=True))
    pdf = build_report(datos, lambda path: files[path] if path in files else store.download(path), generated)
    path = report_path(consulta_id)
    store.upload(path, pdf, "application/pdf")
    store.rpc("guardar_reporte", {"p_consulta": consulta_id, "p_ruta": path})
    return path
