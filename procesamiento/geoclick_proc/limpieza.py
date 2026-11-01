"""The 24-hour clean-up (step 6.6, the author's choice): the files of expired results (maps, GeoTIFF, CSV) and
expired reports are deleted from Storage; each result's producto.json stays, so its query keeps its figures.
pg_cron calls /worker/limpieza when something has expired; the database hands out the expired rows once."""

from typing import Any, Protocol

FIGURAS = "producto.json"
POR_LLAMADA = 200


class Store(Protocol):
    def rpc(self, name: str, args: dict[str, Any]) -> Any: ...
    def files_in(self, folder: str) -> list[str]: ...
    def remove(self, paths: list[str]) -> None: ...


def clean_expired(store: Store, limit: int = POR_LLAMADA) -> dict[str, int]:
    """Deletes the files of up to `limit` expired results and reports; returns how many of each."""
    results = store.rpc("tomar_resultados_vencidos", {"p_cantidad": limit}) or []
    files = [path for row in results for path in store.files_in(row["clave_cache"]) if not path.endswith(f"/{FIGURAS}")]
    reports = [row["ruta_storage"] for row in store.rpc("tomar_reportes_vencidos", {"p_cantidad": limit}) or []]
    # Storage deletes up to 1,000 paths per request.
    for i in range(0, len(files + reports), 1000):
        store.remove((files + reports)[i : i + 1000])
    return {"resultados": len(results), "archivos": len(files), "reportes": len(reports)}
