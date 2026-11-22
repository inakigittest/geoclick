"""Planetary Computer: the catalog opened unsigned, each file signed just before it is read (§6.1).

Signing at read time avoids the HTTP 403 when a SAS token (about 45 minutes) expires during a
long scan. odc-stac reads only the window of the grid from each Cloud-Optimized GeoTIFF.
"""

from collections.abc import Callable
from functools import lru_cache

import odc.stac
import planetary_computer
import pystac
import pystac_client
import pystac_client.exceptions
import xarray as xr
from odc.geo.geobox import GeoBox

from .area import Area
from .parametros import STAC_URL

# GDAL settings for reading COGs over HTTP (no directory listings, merged range requests), and a time
# limit per request: a stalled read is retried (GDAL_HTTP_MAX_RETRY) instead of waiting for minutes.
odc.stac.configure_rio(cloud_defaults=True, GDAL_HTTP_TIMEOUT="20", GDAL_HTTP_CONNECTTIMEOUT="5")
# Files read at the same time by one load: Europe is ~200 ms away, so reads wait mostly on the network.
LECTURAS = 8
BUSQUEDAS = 3


def open_catalog(url: str = STAC_URL) -> pystac_client.Client:
    return pystac_client.Client.open(url)


@lru_cache(maxsize=4)
def shared_catalog(url: str = STAC_URL) -> pystac_client.Client:
    """One client per process and catalog: a warm worker instance keeps its connection open (K1). Planetary Computer
    by default; a backup STAC catalog (step 9.3) by its URL."""
    return open_catalog(url)


def search_items(catalog: pystac_client.Client, **search) -> list[pystac.Item]:
    """Every item of a search. A long one pages through hundreds of items, and the catalog sometimes
    drops one page's connection: the search is retried."""
    for attempt in range(BUSQUEDAS):
        try:
            return list(catalog.search(**search).items())
        except pystac_client.exceptions.APIError:
            if attempt == BUSQUEDAS - 1:
                raise
    return []


def sign(url: str) -> str:
    """A fresh signature; an old one in the URL is replaced."""
    return planetary_computer.sign_url(url.split("?")[0])


def load_static(
    catalog: pystac_client.Client,
    collection: str,
    band: str,
    area: Area,
    grid: GeoBox,
    resampling: str = "bilinear",
    keep: Callable[[pystac.Item], bool] | None = None,
) -> xr.DataArray:
    """A layer that does not change over time (DEM, land cover, historical water), mosaicked on the grid."""
    items = list(catalog.search(collections=[collection], bbox=area.bbox).items())
    if keep:
        items = [item for item in items if keep(item)] or items
    if not items:
        raise LookupError(f"Sin datos de {collection} para el área")
    data = odc.stac.load(
        items, patch_url=sign, bands=[band], geobox=grid, resampling=resampling, groupby="solar_day", pool=LECTURAS
    )
    layer = data[band].max("time").astype("float32")
    # The date of the data (resultado.fecha_dato): the end of what the newest item covers.
    layer.attrs["fecha_dato"] = max(data_date(item) for item in items)
    return layer


def data_date(item: pystac.Item) -> str:
    end = item.properties.get("end_datetime") or item.properties.get("datetime")
    return str(end)[:10]
