"""Debris flows and burns (task `opticalSeasons`: products ALUV and INCEN), the notebook's §6.5 and its cells
13 and 17, on the hydrological base (step 5.1). One Sentinel-2 composite per dry season (January to March)
and the change between consecutive seasons: the event happened between the two.

The notebook read the scenes one by one; here every scene of every season is read at once, which puts the
whole analysis inside one function call (step 5.0). Without a mask the figures cover the whole grid, as the
notebook did (that is how the tests reproduce the reports); with the polygon's mask, only the area asked for.
"""

import warnings
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import date, timedelta

import numpy as np
import odc.stac
import pystac
import pystac_client
from odc.geo.geobox import GeoBox
from scipy import ndimage

from .area import Area
from .base_hidrologica import PX_KM2, BaseHidrologica, hydrography_outputs, load_base
from .cronometro import fase
from .leyendas import CICATRICES, QUEMAS
from .optico import readable
from .parametros import (
    ELEV_MAX_CICATRIZ_M,
    MESES_SECOS,
    MIN_HA_QUEMA,
    MIN_PIX_CICATRIZ,
    NDVI_MIN_QUEMA,
    RESOLUCION,
    S2_MAX_ESCENAS,
    S2_NUBES_MAX,
    SCL_DESPEJADO,
    UMBRAL_DBRILLO,
    UMBRAL_DNBR,
    UMBRAL_DNDVI,
)
from .salidas import Capa, Producto, by_class, geotiff, layer_png
from .stac import search_items, shared_catalog, sign

COLECCION = "sentinel-2-l2a"
BANDAS = ("B02", "B03", "B04", "B08", "B12")
FUENTE_ALUVIONES = "Sentinel-2 L2A y Copernicus DEM"
FUENTE_QUEMAS = "Sentinel-2 L2A"
# Scenes read at the same time: up to 5 per season, 8 seasons in 2019–2026.
HILOS = 20
COBERTURA_AGUA, COBERTURA_URBANA = 80, 50


@dataclass
class Compuesto:
    """compuesto_periodo: the median of a season's least cloudy scenes, clouds, shadows and snow left out."""

    year: int
    days: list[date]
    bands: dict[str, np.ndarray]

    @property
    def valid(self) -> np.ndarray:
        return np.isfinite(self.bands["B04"])

    def index(self, a: str, b: str) -> np.ndarray:
        return (self.bands[a] - self.bands[b]) / np.maximum(self.bands[a] + self.bands[b], 1e-4)

    @property
    def ndvi(self) -> np.ndarray:
        return self.index("B08", "B04")

    @property
    def nbr(self) -> np.ndarray:
        return self.index("B08", "B12")

    @property
    def brightness(self) -> np.ndarray:
        return (self.bands["B02"] + self.bands["B03"] + self.bands["B04"]) / 3

    def looks_like_water(self) -> np.ndarray:
        """parece_agua: NDWI (green against near infrared) over 0."""
        return self.index("B03", "B08") > 0


@dataclass
class Intervalo:
    """The change from one dry season to the next."""

    start: int
    end: int
    scars: np.ndarray
    burns: np.ndarray
    scar_patches: int = 0


@dataclass
class Temporadas:
    composites: list[Compuesto] = field(default_factory=list)
    intervals: list[Intervalo] = field(default_factory=list)


def season_windows(date_from: date, date_to: date) -> dict[int, tuple[date, date]]:
    """The dry season of each year of the period (the notebook's cell 13), the last one cut at `date_to`."""
    first, last = min(MESES_SECOS), max(MESES_SECOS)
    windows = {}
    for year in range(date_from.year, date_to.year + 1):
        start = date(year, first, 1)
        if start > date_to:
            continue
        end = date(year + (last == 12), last % 12 + 1, 1) - timedelta(days=1)
        windows[year] = (start, min(end, date_to))
    return windows


def least_cloudy_days(catalog: pystac_client.Client, bbox: tuple, start: date, end: date) -> dict[date, list[pystac.Item]]:
    """buscar_s2 and the choice of compuesto_periodo: scenes under 30 % tile cloud cover grouped by day,
    the 5 least cloudy days (in the catalog's order when tied), in date order."""
    by_day: dict[date, list[pystac.Item]] = {}
    for item in search_items(catalog, collections=[COLECCION], bbox=bbox, datetime=f"{start.isoformat()}/{end.isoformat()}",
                             query={"eo:cloud_cover": {"lt": S2_NUBES_MAX}}):
        by_day.setdefault(item.datetime.date(), []).append(item)
    cloudiness = {day: float(np.mean([i.properties.get("eo:cloud_cover", np.nan) for i in items])) for day, items in by_day.items()}
    chosen = sorted(sorted(by_day, key=lambda day: cloudiness[day])[:S2_MAX_ESCENAS])
    return {day: by_day[day] for day in chosen}


def load_clear(items: list[pystac.Item], grid: GeoBox) -> dict[str, np.ndarray]:
    """cargar_s2: reflectance 0–1.5 (with the 04.00 baseline offset) where the scene is clear and without
    snow (SCL 2, 4, 5, 6, 7), NaN elsewhere; kept in float16, as the notebook stacked them."""
    data = odc.stac.load(
        items, patch_url=sign, bands=[*BANDAS, "SCL"], geobox=grid,
        resampling={"SCL": "nearest", "*": "bilinear"}, groupby="solar_day",
    ).isel(time=0)
    baseline = str(items[0].properties.get("s2:processing_baseline", "00.00"))
    offset = 1000 if baseline >= "04.00" else 0
    clear = np.isin(data["SCL"].values, SCL_DESPEJADO)
    if not readable(data["B08"].values.astype("float32") - offset, data["B02"].values.astype("float32") - offset, clear):
        # Broken bands at the source: the scene counts as all cloud, so it cannot pull the median down.
        clear = np.zeros_like(clear)
    return {
        band: np.where(clear, np.clip((data[band].values.astype("float32") - offset) / 10000, 0, 1.5), np.nan).astype("float16")
        for band in BANDAS
    }


def composite(year: int, scenes: list[dict[str, np.ndarray]], days: list[date]) -> Compuesto:
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        bands = {band: np.nanmedian(np.stack([scene[band] for scene in scenes]).astype("float32"), axis=0) for band in BANDAS}
    return Compuesto(year=year, days=days, bands=bands)


def without_small_patches(mask: np.ndarray, min_pixels: int) -> np.ndarray:
    """sin_manchas_chicas: patches (4-connected) of `min_pixels` or more."""
    labels, n = ndimage.label(mask)
    if not n:
        return mask
    sizes = ndimage.sum(mask, labels, index=np.arange(1, n + 1))
    return np.isin(labels, np.where(sizes >= min_pixels)[0] + 1)


def interval(base: BaseHidrologica, a: Compuesto, b: Compuesto, inside: np.ndarray) -> Intervalo:
    """The notebook's cell 17 for one pair of consecutive seasons."""
    known_water = base.sea | base.river | (base.water > 0) | (base.cover == COBERTURA_AGUA)
    with np.errstate(invalid="ignore"):
        ok = a.valid & b.valid & ~known_water & ~a.looks_like_water() & ~b.looks_like_water()
        d_ndvi = b.ndvi - a.ndvi
        scars = (
            (d_ndvi < UMBRAL_DNDVI) & (b.brightness - a.brightness > UMBRAL_DBRILLO) & ok
            & base.debris_domain & ~(base.cover == COBERTURA_URBANA) & (base.dem < ELEV_MAX_CICATRIZ_M)
        )
        burns = ((a.nbr - b.nbr) > UMBRAL_DNBR) & (d_ndvi < UMBRAL_DNDVI) & (a.ndvi >= NDVI_MIN_QUEMA) & ok
    scars = without_small_patches(scars, MIN_PIX_CICATRIZ) & inside
    min_burn_pixels = max(1, int(MIN_HA_QUEMA * 1e4 / RESOLUCION**2))
    burns = without_small_patches(ndimage.binary_opening(burns, iterations=1), min_burn_pixels) & inside
    return Intervalo(start=a.year, end=b.year, scars=scars, burns=burns, scar_patches=int(ndimage.label(scars)[1]))


def season_analysis(
    base: BaseHidrologica,
    date_from: date,
    date_to: date,
    mask: np.ndarray | None = None,
    catalog: pystac_client.Client | None = None,
    threads: int = HILOS,
) -> Temporadas:
    """One composite per dry season of the period, then scars and burns between consecutive ones."""
    catalog = catalog or shared_catalog()
    windows = season_windows(date_from, date_to)
    inside = np.ones(base.dem.shape, bool) if mask is None else mask
    with ThreadPoolExecutor(threads) as pool:
        with fase("busqueda"):
            days = dict(zip(windows, pool.map(lambda w: least_cloudy_days(catalog, base.area.bbox, *w), windows.values()), strict=True))
        reads = [(year, day, items) for year, chosen in days.items() for day, items in chosen.items()]
        with fase("lectura_s2"):
            scenes = list(pool.map(lambda r: load_clear(r[2], base.grid), reads))
    result = Temporadas()
    with fase("cambios"):
        for year in sorted(days):
            if not days[year]:
                # The notebook: "sin compuesto" for that season; the next interval spans the gap.
                continue
            stack = [scene for (y, _, _), scene in zip(reads, scenes, strict=True) if y == year]
            result.composites.append(composite(year, stack, list(days[year])))
        for a, b in zip(result.composites[:-1], result.composites[1:], strict=False):
            result.intervals.append(interval(base, a, b, inside))
    return result


def hectares(mask: np.ndarray) -> float:
    return round(float(mask.sum() * PX_KM2 * 100), 2)


def burn_details(base: BaseHidrologica, result: Temporadas, inside: np.ndarray) -> list[dict]:
    """The report's "Incendios detectados por satélite": per interval with burns, its share of the area, the
    land cover most burned and the burns' median elevation and slope."""
    area_px = int((inside & np.isfinite(base.dem)).sum())
    rows = []
    for item in result.intervals:
        burned = item.burns
        if not burned.any():
            continue
        code, count = Counter(base.cover[burned].tolist()).most_common(1)[0]
        rows.append({
            "from": item.start,
            "to": item.end,
            "ha": hectares(burned),
            "areaPct": round(100 * float(burned.sum()) / max(area_px, 1), 3),
            "cover": {"code": int(code), "pct": round(100 * count / int(burned.sum()))},
            "elevationMedianM": round(float(np.nanmedian(base.dem[burned])), 1),
            "slopeMedianDeg": round(float(np.nanmedian(base.slope[burned])), 1),
        })
    return rows


def union(masks: list[np.ndarray], shape: tuple[int, int]) -> np.ndarray:
    return np.any(masks, axis=0) if masks else np.zeros(shape, bool)


def season_products(area: Area, date_from: date, date_to: date) -> list[Producto] | None:
    """ALUV and INCEN over the polygon; None with fewer than two dry seasons with images (refunded)."""
    base = load_base(area)
    mask = area.mask(base.grid)
    result = season_analysis(base, date_from, date_to, mask)
    if not result.intervals:
        return None
    with fase("capas"):
        scars = union([i.scars for i in result.intervals], mask.shape)
        burns = union([i.burns for i in result.intervals], mask.shape)
        seasons = [
            {"year": c.year, "scenes": len(c.days), "from": c.days[0].isoformat(), "to": c.days[-1].isoformat(),
             "dataPct": round(100 * float(c.valid[mask].mean()), 3)}
            for c in result.composites
        ]
        common = {"resolution_m": RESOLUCION, "task": "opticalSeasons", "data_date": result.composites[-1].days[-1].isoformat()}
        # The scars stand on the ravines: ALUV carries the hydrography too.
        hydro_layer, hydro_tif, hydro = hydrography_outputs(base, mask)

        def deliver(code: str, source: str, union_mask: np.ndarray, per_interval: list[dict], legend: str, name: str, colour: str, extra: dict) -> Producto:
            layers = []
            if union_mask.any():
                image, bounds = layer_png(np.where(union_mask, 1, np.nan), base.grid, area, lambda v: by_class(v, {1: colour}))
                layers.append(Capa(id=legend, name=name, legend=legend, png=image, bounds=bounds, classes=[1]))
            files = {}
            if code == "ALUV":
                layers += [hydro_layer] if hydro_layer else []
                files["hidrografia.tif"] = hydro_tif
            # One band per interval: 1 where it happened, 0 where not, 255 outside the polygon.
            bands = np.stack([np.where(mask, m, 255) for m in ([i.scars for i in result.intervals] if code == "ALUV" else [i.burns for i in result.intervals])]).astype("uint8")
            return Producto(
                product=code, source=source,
                data={"kind": "temporadas", "seasons": per_interval, "totalHa": hectares(union_mask), "composites": seasons, **extra},
                layers=layers, files={f"{legend}.tif": geotiff(bands, base.grid, nodata=255, descriptions=[f"{i.start}–{i.end}" for i in result.intervals]), **files}, **common,
            )

        return [
            deliver("ALUV", FUENTE_ALUVIONES, scars,
                    [{"from": i.start, "to": i.end, "ha": hectares(i.scars), "patches": i.scar_patches} for i in result.intervals],
                    "cicatrices", "Cicatrices de aluvión o remoción", CICATRICES, {"hydrography": hydro}),
            deliver("INCEN", FUENTE_QUEMAS, burns,
                    [{"from": i.start, "to": i.end, "ha": hectares(i.burns)} for i in result.intervals],
                    "quemas", "Áreas quemadas", QUEMAS, {"burns": burn_details(base, result, mask)}),
        ]
