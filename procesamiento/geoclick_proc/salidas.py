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
    resolution_m: float | None
    data_date: str
    data: dict | None
    layers: list[Capa] = field(default_factory=list)
    files: dict[str, bytes] = field(default_factory=dict)
    # CU-05: the earlier scene, {"dataDate": ..., "layers": [Capa]}.
    comparison: dict | None = None
    # Why part of it is missing, in words the frontend shows.
    message: str | None = None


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


def to_lonlat(values: np.ndarray, grid: GeoBox, resampling: str = "nearest") -> tuple[np.ndarray, GeoBox]:
    """A UTM grid reprojected to EPSG:4326, the CRS Leaflet's ImageOverlay expects."""
    source = xr.DataArray(values.astype("float32"), coords=xr_coords(grid), dims=("y", "x"))
    source.attrs["nodata"] = np.nan
    target = source.odc.reproject("EPSG:4326", resampling=resampling)
    return target.values, target.odc.geobox


def bounds_of(grid: GeoBox) -> list[list[float]]:
    left, bottom, right, top = grid.extent.boundingbox
    return [[bottom, left], [top, right]]


def layer_png(
    values: np.ndarray, grid: GeoBox, area: Area, paint, resampling: str = "nearest"
) -> tuple[bytes, list[list[float]]]:
    """Reprojects a UTM grid to EPSG:4326, paints it and makes the outside of the polygon transparent."""
    lonlat, target_grid = to_lonlat(values, grid, resampling)
    rgba = paint(lonlat)
    rgba[~np.isfinite(lonlat)] = 0
    rgba[~area.mask(target_grid)] = 0
    return png(rgba), bounds_of(target_grid)


def rgb_png(bands: list[np.ndarray], grid: GeoBox, area: Area) -> tuple[bytes, list[list[float]]]:
    """Three 0–255 bands (true colour) to EPSG:4326, opaque inside the polygon."""
    reprojected = [to_lonlat(band, grid, "bilinear") for band in bands]
    target_grid = reprojected[0][1]
    stack = np.stack([values for values, _ in reprojected], axis=-1)
    rgba = np.zeros(stack.shape[:2] + (4,), dtype="uint8")
    rgba[..., :3] = np.clip(np.nan_to_num(stack), 0, 255).astype("uint8")
    inside = np.isfinite(stack).all(axis=-1) & area.mask(target_grid)
    rgba[..., 3] = np.where(inside, 255, 0)
    # Nothing kept under the transparent part: a cleaner file that compresses better.
    rgba[~inside] = 0
    return png(rgba), bounds_of(target_grid)


def png(rgba: np.ndarray) -> bytes:
    height, width, _ = rgba.shape
    # A plain image: its place on the map travels as bounds, not inside the file.
    with warnings.catch_warnings(), MemoryFile() as memory:
        warnings.simplefilter("ignore", NotGeoreferencedWarning)
        with memory.open(driver="PNG", width=width, height=height, count=4, dtype="uint8") as image:
            image.write(np.moveaxis(rgba, -1, 0))
        return memory.read()


def geotiff(values: np.ndarray, grid: GeoBox, nodata: float = np.nan, descriptions: list[str] | None = None) -> bytes:
    """The layer in its UTM grid, deflate-compressed, as the notebook saved them. A 3-D array
    (bands, y, x) is written as several bands, named by `descriptions` (QGIS shows them)."""
    dtype = values.dtype.name
    bands = values if values.ndim == 3 else values[None]
    with MemoryFile() as memory:
        with memory.open(
            driver="GTiff",
            width=grid.shape.x,
            height=grid.shape.y,
            count=bands.shape[0],
            dtype=dtype,
            crs=str(grid.crs),
            transform=grid.affine,
            nodata=nodata,
            compress="deflate",
        ) as tiff:
            tiff.write(bands)
            for i, description in enumerate(descriptions or [], start=1):
                tiff.set_band_description(i, description)
        return memory.read()
