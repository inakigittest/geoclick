"""The hydrological base both historical analyses stand on (notebook §6.2 and its cell 4): sea, rivers,
contributing area, height above the river (HAND), ravines, flood zone and debris-flow domain.

Computed over the whole 20 m grid, as the notebook does; the products clip to the polygon later.
"""

from concurrent.futures import ThreadPoolExecutor
from contextvars import copy_context
from dataclasses import dataclass

import numpy as np
import pystac_client
from odc.geo.geobox import GeoBox
from scipy import ndimage

from .area import Area
from .cronometro import fase
from .hidrologia import hydrology
from .leyendas import BLUES, HIDROGRAFIA
from .leyendas import rgb as rgb_of
from .parametros import (
    A_MAX_KM2,
    A_MIN_KM2,
    AGUA_HISTORICA,
    BUFFER_M,
    COBERTURA,
    COBERTURA_VERSION,
    DEM,
    DIST_MAX_RIO_M,
    PEND_ARRIBA_MIN_GRADOS,
    RESOLUCION,
)
from .salidas import Capa, geotiff, ramp, rgb_png
from .stac import load_static, shared_catalog
from .terreno import slope_degrees

PX_KM2 = RESOLUCION**2 / 1e6


@dataclass
class BaseHidrologica:
    area: Area
    grid: GeoBox
    dem: np.ndarray
    slope: np.ndarray
    cover: np.ndarray
    water: np.ndarray  # JRC: water seen at least once, 1984–2021
    sea: np.ndarray
    river: np.ndarray
    has_river: bool
    area_km2: np.ndarray  # contributing area
    upstream_slope: np.ndarray
    hand: np.ndarray
    river_distance: np.ndarray
    ravine: np.ndarray
    flood_zone: np.ndarray
    debris_domain: np.ndarray

    def summary(self) -> dict:
        """The rows of the report's terrain table that come from the hydrology."""
        return {
            "aguaKm2": round(float((self.water > 0).sum() * PX_KM2), 3),
            "riosKm2": round(float(self.river.sum() * PX_KM2), 3),
            "marKm2": round(float(self.sea.sum() * PX_KM2), 3),
            "quebradasKm": round(float(self.ravine.sum() * RESOLUCION / 1000), 2),
            "urbanoKm2": round(float((self.cover == 50).sum() * PX_KM2), 3),
        }


def separate_sea(water: np.ndarray, dem: np.ndarray, min_km2: float = 5.0, max_height_m: float = 5.0, min_edge_km: float = 3.0) -> np.ndarray:
    """separar_mar: water at almost zero height, large, along a long stretch of the grid's edge. A river
    reaching the sea keeps its channel: only the core more than 300 m from the shore is sea."""
    candidate = (water > 0) & (~np.isfinite(dem) | (dem <= max_height_m))
    labels, n = ndimage.label(candidate)
    if n == 0:
        return np.zeros_like(candidate)
    edge = np.concatenate([labels[0], labels[-1], labels[1:-1, 0], labels[1:-1, -1]])
    edge_km = np.bincount(edge, minlength=n + 1) * RESOLUCION / 1000
    size_km2 = ndimage.sum(candidate, labels, index=np.arange(1, n + 1)) * PX_KM2
    sea_ids = [i for i in range(1, n + 1) if size_km2[i - 1] >= min_km2 and edge_km[i] >= min_edge_km]
    if not sea_ids:
        return np.zeros_like(candidate)
    sea = np.isin(labels, sea_ids)
    radius = max(1, int(300 / RESOLUCION))
    core = ndimage.distance_transform_edt(sea) > radius
    return ndimage.binary_dilation(core, iterations=radius + 1) & sea


def river_mask(water: np.ndarray, min_pixels: int = 200) -> np.ndarray:
    """mascara_rio: water seen at some time, without small isolated ponds."""
    seen = water > 0
    labels, n = ndimage.label(seen)
    if n == 0:
        return seen
    sizes = ndimage.sum(seen, labels, index=np.arange(1, n + 1))
    return np.isin(labels, np.where(sizes >= min_pixels)[0] + 1)


def build_base(area: Area, grid: GeoBox, dem: np.ndarray, cover: np.ndarray, water: np.ndarray) -> BaseHidrologica:
    """The notebook's cell 4, from the three static layers."""
    sea = separate_sea(water, dem)
    inland = np.where(sea, 0, water)
    river = river_mask(inland)
    if not river.any() and np.any(inland):
        river = river_mask(inland, min_pixels=20)
    has_river = bool(river.any())
    slope = slope_degrees(dem)

    area_km2, upstream_slope, hand = hydrology(dem, river if has_river else np.zeros_like(river), slope, RESOLUCION)
    if not has_river or not np.isfinite(hand).any():
        # No river: HAND over the largest channels instead.
        channel = area_km2 >= min(A_MAX_KM2, np.nanpercentile(area_km2, 99.9))
        _, _, hand = hydrology(dem, channel, slope, RESOLUCION)
    if has_river:
        # distancia_y_altura_sobre_rio: where the flow never reaches the river, the nearest river cell.
        distance_px, (iy, ix) = ndimage.distance_transform_edt(~river, return_indices=True)
        river_distance = (distance_px * RESOLUCION).astype("float32")
        hand = np.where(np.isfinite(hand), hand, dem - dem[iy, ix]).astype("float32")
    else:
        river_distance = np.full(dem.shape, np.inf, "float32")

    ravine = (area_km2 >= A_MIN_KM2) & (area_km2 <= A_MAX_KM2)
    valid = np.isfinite(dem)
    flood_zone = (river_distance <= DIST_MAX_RIO_M) & ~river & ~sea & valid if has_river else np.zeros(dem.shape, bool)
    buffer_px = max(1, int(BUFFER_M / RESOLUCION))
    debris_domain = (
        ndimage.binary_dilation(ravine, iterations=buffer_px)
        & ~river
        & ~sea
        & valid
        & (area_km2 <= A_MAX_KM2)
        & (upstream_slope >= PEND_ARRIBA_MIN_GRADOS)
    )
    return BaseHidrologica(
        area=area, grid=grid, dem=dem, slope=slope, cover=cover, water=water, sea=sea, river=river,
        has_river=has_river, area_km2=area_km2, upstream_slope=upstream_slope, hand=hand,
        river_distance=river_distance, ravine=ravine, flood_zone=flood_zone, debris_domain=debris_domain,
    )


def hillshade(dem: np.ndarray) -> np.ndarray:
    """sombreado: the notebook's relief shading."""
    gy, gx = np.gradient(np.nan_to_num(dem, nan=np.nanmedian(dem)), RESOLUCION)
    return np.cos(np.arctan(np.hypot(gx, gy))) + 0.5 * np.sin(np.arctan2(-gy, gx))


def hydrography_classes(base: BaseHidrologica) -> np.ndarray:
    """leyendas.HIDROGRAFIA on the grid, 0 where there is none, in the notebook's order (each over the one
    before): drainage network, water seen at some time, rivers, sea."""
    out = np.zeros(base.dem.shape, "uint8")
    out[base.area_km2 >= A_MIN_KM2] = 3
    out[base.water > 0] = 2
    out[base.river] = 1
    out[base.sea] = 4
    return out


def hydrography_rgb(base: BaseHidrologica, classes: np.ndarray) -> list[np.ndarray]:
    """The notebook's «Cauces, quebradas y masas de agua» (cell 11) as an image: the shading in grey at 70 %, the
    drainage network in Blues by log10 of its basin (0.1 to ~300 km²), the water at 80 %, rivers and sea opaque.
    The network is widened to 40 m so it reads on screen and in print, the larger basin on top."""
    shade = hillshade(base.dem)
    lo, hi = np.nanmin(shade), np.nanmax(shade)
    grey = 1 - 0.7 * (1 - (shade - lo) / (hi - lo if hi > lo else 1))
    rgb = np.repeat(grey[..., None], 3, axis=-1)
    basin = np.where(base.area_km2 >= A_MIN_KM2, np.log10(base.area_km2 + 1e-4), -np.inf)
    basin = ndimage.grey_dilation(basin, size=2)
    network = np.isfinite(basin) & (classes != 4)
    rgb[network] = ramp(BLUES, (np.clip(basin[network], -1, 2.5) + 1) / 3.5) / 255
    water = classes == 2
    rgb[water] = 0.2 * rgb[water] + 0.8 * np.array(rgb_of(HIDROGRAFIA[2])) / 255
    for code in (1, 4):
        rgb[classes == code] = np.array(rgb_of(HIDROGRAFIA[code])) / 255
    rgb[~np.isfinite(base.dem)] = np.nan
    return [rgb[..., i] * 255 for i in range(3)]


def hydrography_summary(base: BaseHidrologica, mask: np.ndarray) -> dict:
    """The notebook's terrain table rows, inside the polygon: water, rivers and sea in km², the network in km."""
    return {
        "waterKm2": round(float(((base.water > 0) & ~base.sea & mask).sum() * PX_KM2), 3),
        "riverKm2": round(float((base.river & mask).sum() * PX_KM2), 3),
        "seaKm2": round(float((base.sea & mask).sum() * PX_KM2), 3),
        "networkKm": round(float(((base.area_km2 >= A_MIN_KM2) & ~base.sea & mask).sum() * RESOLUCION / 1000), 2),
    }


def hydrography_outputs(base: BaseHidrologica, mask: np.ndarray) -> tuple[Capa, bytes, dict]:
    """The «Cauces, quebradas y masas de agua» layer, its GeoTIFF (the classes; 255 outside the polygon) and its
    figures, delivered by INUND and ALUV whether or not they found events (the author's request, 01-11-2026)."""
    classes = hydrography_classes(base)
    image, bounds = rgb_png(hydrography_rgb(base, classes), base.grid, base.area)
    present = sorted(int(v) for v in np.unique(classes[mask]) if v)
    layer = Capa(id="hidrografia", name="Cauces, quebradas y masas de agua", legend="hidrografia", png=image, bounds=bounds, classes=present)
    tif = geotiff(np.where(mask, classes, 255).astype("uint8"), base.grid, nodata=255)
    return layer, tif, hydrography_summary(base, mask)


def load_base(area: Area, catalog: pystac_client.Client | None = None) -> BaseHidrologica:
    """DEM, WorldCover and JRC water read together on the 20 m grid, then the hydrology."""
    catalog = catalog or shared_catalog()
    grid = area.grid()
    with fase("lectura"), ThreadPoolExecutor(max_workers=3) as pool:
        dem = pool.submit(copy_context().run, load_static, catalog, *DEM, area, grid)
        cover = pool.submit(
            copy_context().run, load_static, catalog, *COBERTURA, area, grid, "nearest",
            lambda item: item.properties.get("esa_worldcover:product_version") == COBERTURA_VERSION,
        )
        water = pool.submit(copy_context().run, load_static, catalog, *AGUA_HISTORICA, area, grid, "nearest")
        dem, cover, water = dem.result().values, cover.result().values, water.result().values
    with fase("hidrologia"):
        return build_base(area, grid, dem, np.nan_to_num(cover, nan=0).astype("int16"), np.where(water == 1, 1, 0))
