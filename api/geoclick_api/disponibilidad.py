"""CU-17: before pricing, the catalog must have scenes for the tasks that need them.

Terrain (Copernicus DEM, ESA WorldCover) covers all of Chile and climate comes from
Open-Meteo, so only the satellite tasks are searched. Finding a scene is not finding a
clear one over the area: that is the worker's job, and a product it cannot deliver is
not charged (liquidar_consulta).
"""

import asyncio
from datetime import date

from .stac import SENTINEL_1, SENTINEL_2, Catalog, Collection

# Task (tarea.codigo) -> the collection it reads over the period asked.
NEEDS = {
    "opticalRecent": SENTINEL_2,
    "opticalSeasons": SENTINEL_2,
    "radarHistory": SENTINEL_1,
}


async def missing_scenes(
    catalog: Catalog,
    tasks: list[str],
    bbox: list[float],
    date_from: date,
    date_to: date,
    compare: tuple[date, date] | None = None,
) -> list[dict]:
    """One `sin_imagenes` issue per task and window without scenes; [] when all have some."""
    wanted: list[tuple[str, Collection, date, date, bool]] = [
        (task, NEEDS[task], date_from, date_to, False) for task in tasks if task in NEEDS
    ]
    if compare and "opticalRecent" in tasks:
        wanted.append(("opticalRecent", SENTINEL_2, compare[0], compare[1], True))

    # Several tasks share a search (both optical ones): ask once for each.
    searches = {(collection, start, end) for _, collection, start, end, _ in wanted}
    keys = list(searches)
    found = await asyncio.gather(*(catalog.has_scenes(collection, bbox, start, end) for collection, start, end in keys))
    available = dict(zip(keys, found, strict=True))

    return [
        {
            "code": "sin_imagenes",
            "task": task,
            "source": collection.source,
            "dateFrom": start.isoformat(),
            "dateTo": end.isoformat(),
            "comparison": comparison,
        }
        for task, collection, start, end, comparison in wanted
        if not available[(collection, start, end)]
    ]
