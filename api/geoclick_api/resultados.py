"""What each delivered product carries: its producto.json in the private `resultados` bucket (written
by the worker), with the PNG layers and the files to download (GeoTIFF, CSV; step 6.3) signed for an hour. The browser gets signed URLs, never the key
(contexto §3: "la API solo devuelve estados y URL firmadas")."""

import asyncio
import logging
from typing import Any

from .database import Database

FIRMA_S = 3600
log = logging.getLogger(__name__)


def layer_of(entry: dict[str, Any], signed: dict[str, str]) -> dict[str, Any] | None:
    """RasterLayer of the frontend; None if its file could not be signed."""
    url = signed.get(entry["path"])
    if url is None:
        return None
    layer = {"id": entry["id"], "name": entry["name"], "url": url, "bounds": entry["bounds"], "legend": entry["legend"]}
    for optional in ("range", "classes"):
        if entry.get(optional) is not None:
            layer[optional] = entry[optional]
    return layer


def delivered(manifest: dict[str, Any], signed: dict[str, str]) -> dict[str, Any]:
    """The ProductResult fields a delivered product adds to its status."""
    out: dict[str, Any] = {"dataDate": manifest["dataDate"], "source": manifest["source"]}
    if manifest.get("resolutionM") is not None:
        out["resolutionM"] = manifest["resolutionM"]
    if manifest.get("data") is not None:
        out["data"] = manifest["data"]
    out["layers"] = [layer for entry in manifest.get("layers", []) if (layer := layer_of(entry, signed))]
    comparison = manifest.get("comparison")
    if comparison:
        out["comparison"] = {
            "dataDate": comparison["dataDate"],
            "layers": [layer for entry in comparison["layers"] if (layer := layer_of(entry, signed))],
        }
    if manifest.get("message"):
        out["message"] = manifest["message"]
    files = [{"name": f["name"], "url": signed[f["path"]]} for f in manifest.get("files") or [] if f["path"] in signed]
    if files:
        out["files"] = files
    return out


async def deliveries(database: Database, row: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Product code → its delivered fields, for the products of the query that have a result.
    A manifest that cannot be read leaves that product with its status only."""
    items = [
        (item["producto"]["codigo"], item["resultado"]["ruta_storage"])
        for item in row.get("consulta_producto") or []
        if item.get("resultado") and item["estado"] in ("listo", "desde_cache")
    ]
    if not items:
        return {}
    read = await asyncio.gather(*(database.read_json(path) for _, path in items), return_exceptions=True)
    manifests: dict[str, dict[str, Any]] = {}
    for (code, path), manifest in zip(items, read, strict=True):
        if isinstance(manifest, dict):
            manifests[code] = manifest
        else:
            log.warning("producto.json ilegible: %s (%s)", path, manifest)
    paths = [
        entry["path"]
        for manifest in manifests.values()
        for entry in manifest.get("layers", []) + ((manifest.get("comparison") or {}).get("layers") or [])
    ]
    # The files download with their own names (elevacion.tif, precipitacion_diaria.csv...).
    names = {f["path"]: f["name"] for manifest in manifests.values() for f in manifest.get("files") or []}
    paths += list(names)
    try:
        signed = await database.sign(paths, FIRMA_S, names) if paths else {}
    except Exception as error:  # noqa: BLE001 - the figures still go out without their maps
        log.warning("no se pudieron firmar las capas: %s", error)
        signed = {}
    return {code: delivered(manifest, signed) for code, manifest in manifests.items()}
