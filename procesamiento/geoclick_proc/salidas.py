"""What a product leaves behind: PNG layers for Leaflet (EPSG:4326 plus bounds, contexto §3 risk 4),
GeoTIFF files for download (UTM, deflate) and the figures the frontend shows (ProductData)."""

import warnings
from dataclasses import dataclass, field

import numpy as np
import xarray as xr
from odc.geo.geobox import GeoBox
from odc.geo.xr import xr_coords
from rasterio.errors import NotGeoreferencedWarning
from rasterio.io import MemoryFile

from .area import Area
from .leyendas import rgb


@dataclass
class Capa:
    """RasterLayer in web/src/domain/types.ts, before its PNG has a signed URL."""

    id: str
    name: str
    legend: str
    png: bytes
    # [[south, west], [north, east]], as Leaflet's ImageOverlay takes them.
    bounds: list[list[float]]
    range: list[float] | None = None
    classes: list[int] | None = None


@dataclass
class Producto:
    """ProductResult in web/src/domain/types.ts, with its files still in memory."""

    product: str
    task: str
    source: str
    resolution_m: float
    data_date: str
    data: dict
    layers: list[Capa] = field(default_factory=list)
    files: dict[str, bytes] = field(default_factory=dict)


def ramp(stops: tuple[str, ...], t: np.ndarray) -> np.ndarray:
    """Colours along evenly spaced stops for t in 0..1 (rampColor in legends.ts); shape (..., 3)."""
    colours = np.array([rgb(stop) for stop in stops], dtype="float32")
    x = np.clip(t, 0, 1) * (len(stops) - 1)
    i = np.minimum(np.floor(x).astype(int), len(stops) - 2)
    f = (x - i)[..., None]
    return np.rint(colours[i] + (colours[i + 1] - colours[i]) * f).astype("uint8")


def by_class(values: np.ndarray, colours: dict[int, str]) -> np.ndarray:
    """Each class value painted with its colour; anything else stays transparent."""
    out = np.zeros(values.shape + (4,), dtype="uint8")
    for value, colour in colours.items():
        out[values == value] = (*rgb(colour), 255)
    return out


def layer_png(
    values: np.ndarray, grid: GeoBox, area: Area, paint, resampling: str = "nearest"
) -> tuple[bytes, list[list[float]]]:
    """Reprojects a UTM grid to EPSG:4326, paints it and makes the outside of the polygon transparent."""
    source = xr.DataArray(values.astype("float32"), coords=xr_coords(grid), dims=("y", "x"))
    source.attrs["nodata"] = np.nan
    target = source.odc.reproject("EPSG:4326", resampling=resampling)
    target_grid = target.odc.geobox
    rgba = paint(target.values)
    rgba[~np.isfinite(target.values)] = 0
    rgba[~area.mask(target_grid)] = 0
    left, bottom, right, top = target_grid.extent.boundingbox
    return png(rgba), [[bottom, left], [top, right]]


def png(rgba: np.ndarray) -> bytes:
    height, width, _ = rgba.shape
    # A plain image: its place on the map travels as bounds, not inside the file.
    with warnings.catch_warnings(), MemoryFile() as memory:
        warnings.simplefilter("ignore", NotGeoreferencedWarning)
        with memory.open(driver="PNG", width=width, height=height, count=4, dtype="uint8") as image:
            image.write(np.moveaxis(rgba, -1, 0))
        return memory.read()


def geotiff(values: np.ndarray, grid: GeoBox, nodata: float = np.nan) -> bytes:
    """The layer in its UTM grid, deflate-compressed, as the notebook saved them."""
    dtype = values.dtype.name
    with MemoryFile() as memory:
        with memory.open(
            driver="GTiff",
            width=grid.shape.x,
            height=grid.shape.y,
            count=1,
            dtype=dtype,
            crs=str(grid.crs),
            transform=grid.affine,
            nodata=nodata,
            compress="deflate",
        ) as tiff:
            tiff.write(values, 1)
        return memory.read()
