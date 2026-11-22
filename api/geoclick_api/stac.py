"""The STAC catalog (CU-17): is there any scene for an area and a period?

Planetary Computer, the catalog the notebook uses, opened unsigned: searching needs no key.
Retries follow Tabla 33: one retry after 1 s on a timeout (or a dropped connection), a 5xx
or a 429; any other 4xx is not retried.
"""

import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import date
from typing import Protocol

import httpx

PLANETARY_COMPUTER = "https://planetarycomputer.microsoft.com/api/stac/v1"
TIMEOUT_S = 8.0
RETRY_AFTER_S = 1.0


@dataclass(frozen=True)
class Collection:
    id: str
    # Shown to the person when there is nothing: "Sin escenas de Sentinel-2 L2A…".
    source: str
    # Tile-level cloud cover limit; the worker still picks the clear scene over the area.
    max_cloud: int | None = None


SENTINEL_2 = Collection("sentinel-2-l2a", "Sentinel-2 L2A", max_cloud=80)
SENTINEL_1 = Collection("sentinel-1-rtc", "Sentinel-1 RTC")


class CatalogUnavailable(Exception):
    """The catalog did not answer, even after the retry."""


class Catalog(Protocol):
    async def has_scenes(self, collection: Collection, bbox: list[float], date_from: date, date_to: date) -> bool: ...


class BackupCatalog:
    """Step 9.3: Planetary Computer first; when it does not answer, Sentinel-2 is searched in the STAC catalog
    chosen as the image's backup in Catálogo. Sentinel-1 has no backup: its error stands."""

    def __init__(self, primary: Catalog, backup: Callable[[], Awaitable[dict | None]], client: httpx.AsyncClient) -> None:
        self._primary = primary
        self._backup = backup
        self._client = client

    async def has_scenes(self, collection: Collection, bbox: list[float], date_from: date, date_to: date) -> bool:
        try:
            return await self._primary.has_scenes(collection, bbox, date_from, date_to)
        except CatalogUnavailable:
            if collection.id != SENTINEL_2.id:
                raise
            try:
                backup = await self._backup()
            except Exception:
                backup = None
            if not backup:
                raise
            other = Collection(backup["coleccion"], collection.source, collection.max_cloud)
            return await StacCatalog(self._client, backup["url_base"]).has_scenes(other, bbox, date_from, date_to)


class StacCatalog:
    def __init__(self, client: httpx.AsyncClient, url: str = PLANETARY_COMPUTER, retry_after_s: float = RETRY_AFTER_S) -> None:
        self._search = f"{url}/search"
        self._client = client
        self._retry_after_s = retry_after_s

    async def has_scenes(self, collection: Collection, bbox: list[float], date_from: date, date_to: date) -> bool:
        body: dict = {
            "collections": [collection.id],
            "bbox": bbox,
            "datetime": f"{date_from.isoformat()}T00:00:00Z/{date_to.isoformat()}T23:59:59Z",
            "limit": 1,
        }
        if collection.max_cloud is not None:
            body["query"] = {"eo:cloud_cover": {"lt": collection.max_cloud}}
        for attempt in (1, 2):
            try:
                response = await self._client.post(self._search, json=body, timeout=TIMEOUT_S)
            except httpx.TransportError:
                # A timeout or a dropped connection: retried like a 5xx.
                response = None
            if response is not None and response.status_code == 200:
                try:
                    return len(response.json()["features"]) > 0
                except (ValueError, KeyError) as error:
                    raise CatalogUnavailable(collection.id) from error
            retryable = response is None or response.status_code == 429 or response.status_code >= 500
            if attempt == 1 and retryable:
                await asyncio.sleep(self._retry_after_s)
                continue
            raise CatalogUnavailable(collection.id)
        raise CatalogUnavailable(collection.id)  # not reached
