"""Terrain (task `terrain`: products DEM and COB), from the notebook's §6.2 and its terrain tables.

The figures are computed over the polygon. Without a mask they cover the whole grid, as the
notebook did, which is how the tests reproduce the reports' tables.
"""

from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

import numpy as np
import pystac_client
from odc.geo.geobox import GeoBox

from .area import Area
from .cronometro import fase
from .leyendas import COBERTURA as COLORES_COBERTURA
from .leyendas import PENDIENTE, PENDIENTE_CORTES, PENDIENTE_ETIQUETAS, VIRIDIS
from .parametros import COBERTURA, COBERTURA_VERSION, DEM, RESOLUCION
from .salidas import Capa, Producto, by_class, geotiff, layer_png, ramp
from .stac import load_static, shared_catalog

# Source and the detail delivered: the coarser of the data's own resolution and the 20 m grid.
FUENTE_DEM = ("Copernicus DEM GLO-30", 30)
FUENTE_COBERTURA = ("ESA WorldCover v200", 20)


@dataclass
class Terreno:
    area: Area
    grid: GeoBox
    dem: np.ndarray
    slope: np.ndarray
    cover: np.ndarray
    dem_date: str
    cover_date: str

    @property
    def mask(self) -> np.ndarray:
        return self.area.mask(self.grid)


def slope_degrees(dem: np.ndarray, resolution: float = RESOLUCION) -> np.ndarray:
    """pendiente_grados: degrees(arctan(hypot(gradient(dem))))."""
    gy, gx = np.gradient(dem, resolution)
    return np.degrees(np.arctan(np.hypot(gx, gy))).astype("float32")


def load_terrain(area: Area, catalog: pystac_client.Client | None = None) -> Terreno:
    """DEM (bilinear) and WorldCover 2.0.0 (nearest) on the 20 m grid, read at the same time."""
    catalog = catalog or shared_catalog()
    grid = area.grid()
    with fase("lectura"), ThreadPoolExecutor(max_workers=2) as pool:
        dem = pool.submit(load_static, catalog, *DEM, area, grid)
        cover = pool.submit(
            load_static, catalog, *COBERTURA, area, grid, "nearest",
            lambda item: item.properties.get("esa_worldcover:product_version") == COBERTURA_VERSION,
        )
        dem, cover = dem.result(), cover.result()
    elevation = dem.values
    return Terreno(
        area=area,
        grid=grid,
        dem=elevation,
        slope=slope_degrees(elevation),
        cover=np.nan_to_num(cover.values, nan=0).astype("int16"),
        dem_date=dem.attrs["fecha_dato"],
        cover_date=cover.attrs["fecha_dato"],
    )


def pixel_km2(resolution: float = RESOLUCION) -> float:
    return resolution**2 / 1e6


def terrain_summary(dem: np.ndarray, slope: np.ndarray, mask: np.ndarray | None = None) -> dict:
    """TerrainData, plus the notebook's surface and steep-slope figures (terreno_resumen, pendiente_clases)."""
    inside = np.isfinite(dem) if mask is None else (mask & np.isfinite(dem))
    elevation, slopes = dem[inside], slope[inside]
    px = pixel_km2()
    edges = (0, *PENDIENTE_CORTES, 90)
    classes = [
        {"label": label, "km2": round(float(((slopes >= low) & (slopes < high)).sum() * px), 3)}
        for label, low, high in zip(PENDIENTE_ETIQUETAS, edges[:-1], edges[1:], strict=True)
    ]
    return {
        "kind": "terreno",
        "areaKm2": round(float(inside.sum() * px), 3),
        "elevationM": {
            "min": round(float(elevation.min()), 1),
            "median": round(float(np.median(elevation)), 1),
            "max": round(float(elevation.max()), 1),
        },
        "slopeMedianDeg": round(float(np.median(slopes)), 1),
        "steepKm2": round(float((slopes > 25).sum() * px), 3),
        "slopeClasses": classes,
    }


def cover_summary(cover: np.ndarray, mask: np.ndarray | None = None) -> dict:
    """CoverData: km² of each WorldCover class present, in class order."""
    values = cover if mask is None else cover[mask]
    codes, counts = np.unique(values[np.isin(values, list(COLORES_COBERTURA))], return_counts=True)
    px = pixel_km2()
    return {"kind": "cobertura", "classes": [{"code": int(code), "km2": round(float(n * px), 3)} for code, n in zip(codes, counts, strict=True)]}


def slope_class(slope: np.ndarray) -> np.ndarray:
    """0 to 4, the index of each cell's slope class; NaN stays NaN."""
    classes = np.digitize(slope, PENDIENTE_CORTES).astype("float32")
    classes[~np.isfinite(slope)] = np.nan
    return classes


def terrain_products(terreno: Terreno) -> list[Producto]:
    """DEM (elevation and slope layers, terrain figures) and COB (cover layer and figures)."""
    with fase("capas"):
        return _terrain_products(terreno)


def _terrain_products(terreno: Terreno) -> list[Producto]:
    area, grid, mask = terreno.area, terreno.grid, terreno.mask
    summary = terrain_summary(terreno.dem, terreno.slope, mask)
    low, high = summary["elevationM"]["min"], summary["elevationM"]["max"]
    span = (high - low) or 1.0

    def paint_elevation(values: np.ndarray) -> np.ndarray:
        rgba = np.zeros(values.shape + (4,), dtype="uint8")
        rgba[..., :3] = ramp(VIRIDIS, (np.nan_to_num(values, nan=low) - low) / span)
        rgba[..., 3] = 255
        return rgba

    slope_colours = dict(enumerate(PENDIENTE))
    elevation_png, bounds = layer_png(terreno.dem, grid, area, paint_elevation, resampling="bilinear")
    slope_png, _ = layer_png(slope_class(terreno.slope), grid, area, lambda v: by_class(v, slope_colours))

    cover = cover_summary(terreno.cover, mask)
    cover_png, _ = layer_png(terreno.cover, grid, area, lambda v: by_class(v, COLORES_COBERTURA))

    outside = ~mask
    dem_tif = np.where(outside, np.nan, terreno.dem).astype("float32")
    slope_tif = np.where(outside, np.nan, terreno.slope).astype("float32")
    cover_tif = np.where(outside, 0, terreno.cover).astype("uint8")

    dem_source, dem_resolution = FUENTE_DEM
    cover_source, cover_resolution = FUENTE_COBERTURA
    return [
        Producto(
            product="DEM",
            task="terrain",
            source=dem_source,
            resolution_m=dem_resolution,
            data_date=terreno.dem_date,
            data=summary,
            layers=[
                Capa("elevacion", "Elevación", "elevacion", elevation_png, bounds, range=[low, high]),
                Capa("pendiente", "Pendiente", "pendiente", slope_png, bounds),
            ],
            files={"elevacion.tif": geotiff(dem_tif, grid), "pendiente.tif": geotiff(slope_tif, grid)},
        ),
        Producto(
            product="COB",
            task="terrain",
            source=cover_source,
            resolution_m=cover_resolution,
            data_date=terreno.cover_date,
            data=cover,
            layers=[
                Capa("cobertura", "Cobertura de suelo", "cobertura", cover_png, bounds, classes=[c["code"] for c in cover["classes"]])
            ],
            files={"cobertura.tif": geotiff(cover_tif, grid, nodata=0)},
        ),
    ]
