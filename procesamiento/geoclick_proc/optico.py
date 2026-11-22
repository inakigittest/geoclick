"""Recent image and NDVI (task `opticalRecent`: products IMG and NDVI), and the comparison of CU-05.

For the fast query the notebook's yearly composites are replaced by the most recent clear scene of
the period (contexto §6.3, proposal): the newest date whose clear pixels, by the Scene
Classification, cover at least 90 % of the polygon, among scenes under 30 % tile cloud cover.
"""

from collections.abc import Callable
from concurrent.futures import Future, ThreadPoolExecutor
from contextvars import ContextVar, copy_context
from dataclasses import dataclass, field
from datetime import date, timedelta

import numpy as np
import odc.stac
import pystac
import pystac_client
from odc.geo.geobox import GeoBox

from .area import Area
from .cronometro import fase
from .leyendas import BRBG
from .parametros import S2_NUBES_MAX, SCL_DESPEJADO, STAC_URL
from .salidas import Capa, Producto, geotiff, layer_png, ramp, rgb_png
from .stac import LECTURAS, shared_catalog, sign

COLECCION = "sentinel-2-l2a"
FUENTE = "Sentinel-2 L2A"
# Red, green and blue are 10 m bands: the image is delivered at their resolution.
RESOLUCION_IMAGEN = 10
# The Scene Classification is a 20 m band; it decides whether a date is clear.
RESOLUCION_SCL = 20
DESPEJE_MINIMO = 0.9
# Dates checked together, newest first, and at most this many before giving up.
LOTE = 8
MAX_FECHAS = 24
# Scenes per catalog request: a light first page; older ones are asked only if none of these is clear.
MAX_ESCENAS = 24
# NDVI change that counts as loss or gain in the comparison.
CAMBIO_NDVI = 0.1
SIN_ESCENA = "Sin imágenes despejadas en esas fechas; no se cobró."
# The bands read, by their Sentinel-2 names.
BANDAS = ("B02", "B03", "B04", "B08", "SCL")


@dataclass(frozen=True)
class FuenteS2:
    """A STAC catalog with Sentinel-2 L2A (step 9.3): Planetary Computer, or a backup added from Catálogo.
    `bandas` maps each Sentinel-2 band to the asset key of the catalog's items (B04 -> "red" in Earth Search)."""

    nombre: str
    url: str
    coleccion: str
    bandas: dict[str, str] = field(default_factory=lambda: {band: band for band in BANDAS})
    # Signs each file's URL just before it is read; None when the files are public.
    firmar: Callable[[str], str] | None = None

    @property
    def respaldo(self) -> bool:
        return self.url != STAC_URL


PLANETARY = FuenteS2("Microsoft Planetary Computer", STAC_URL, COLECCION, firmar=sign)
# The source of this task; the worker sets a backup when Planetary Computer fails (worker.run_task).
FUENTE_S2: ContextVar[FuenteS2] = ContextVar("fuente_s2", default=PLANETARY)


def scale_offset(item: pystac.Item, asset: str) -> tuple[float, float]:
    """Digital number -> reflectance: from the asset's raster:bands when the catalog gives them (Earth Search:
    0.0001 and -0.1), otherwise the processing baseline (Planetary Computer: an offset of 1000 since 04.00)."""
    bands = item.assets[asset].extra_fields.get("raster:bands") if asset in item.assets else None
    if bands and "scale" in bands[0]:
        return float(bands[0]["scale"]), float(bands[0].get("offset", 0.0))
    baseline = str(item.properties.get("s2:processing_baseline", "00.00"))
    return 1e-4, (-0.1 if baseline >= "04.00" else 0.0)
SIN_ESCENA_ANTERIOR = "Sin imagen despejada en el período de comparación."


@dataclass
class Escena:
    date: str
    clear_share: float
    red: np.ndarray
    green: np.ndarray
    blue: np.ndarray
    nir: np.ndarray
    # Clear pixels (SCL 2, 4, 5, 6, 7) and water (SCL 6), on the 10 m grid.
    clear: np.ndarray
    water: np.ndarray
    grid: GeoBox

    @property
    def ndvi(self) -> np.ndarray:
        """(B08 − B04) / (B08 + B04) on clear pixels; NaN under clouds, shadows and snow."""
        value = (self.nir - self.red) / np.maximum(self.nir + self.red, 1e-4)
        return np.where(self.clear, value, np.nan).astype("float32")


def scenes_by_date(
    catalog: pystac_client.Client, area: Area, date_from: date, date_to: date, fuente: FuenteS2 = PLANETARY
) -> list[tuple[str, list[pystac.Item]]]:
    """Sentinel-2 L2A under 30 % tile cloud cover, grouped by day, newest first: one request of up to
    MAX_ESCENAS scenes."""
    items = catalog.search(
        collections=[fuente.coleccion],
        bbox=area.bbox,
        datetime=f"{date_from.isoformat()}/{date_to.isoformat()}",
        query={"eo:cloud_cover": {"lt": S2_NUBES_MAX}},
        sortby=[{"field": "properties.datetime", "direction": "desc"}],
        limit=MAX_ESCENAS,
        max_items=MAX_ESCENAS,
    ).items()
    by_day: dict[str, list[pystac.Item]] = {}
    for item in items:
        by_day.setdefault(item.datetime.date().isoformat(), []).append(item)
    return sorted(by_day.items(), reverse=True)


def readable(nir: np.ndarray, blue: np.ndarray, clear: np.ndarray) -> bool:
    """Whether a scene's bands hold reflectance where its SCL says clear. Planetary Computer can serve a scene with
    a good SCL and broken bands (seen: S2C of 29-10-2026, tile T19HCA, bands of 0–255 instead of thousands): after
    the offset they are all 0 or NaN, and the true colour came out black. Even water reflects some blue."""
    if not clear.any():
        return False
    return float(np.mean((np.nan_to_num(nir[clear]) > 0) | (np.nan_to_num(blue[clear]) > 0))) >= 0.5


def clear_share(items: list[pystac.Item], area: Area, grid: GeoBox, mask: np.ndarray, fuente: FuenteS2 = PLANETARY) -> float:
    """Share of the polygon with a clear pixel that day; no data (outside the swath) counts as not clear."""
    asset = fuente.bandas["SCL"]
    scl = odc.stac.load(items, patch_url=fuente.firmar, bands=[asset], geobox=grid, resampling="nearest", groupby="solar_day")
    values = scl[asset].isel(time=0).values
    return float(np.isin(values[mask], SCL_DESPEJADO).mean()) if mask.any() else 0.0


def reflectance(items: list[pystac.Item], grid: GeoBox, fuente: FuenteS2 = PLANETARY) -> dict[str, np.ndarray]:
    """cargar_s2: reflectance 0–1.5 with the 04.00 baseline offset, plus the Scene Classification; by their
    Sentinel-2 names, whatever the catalog calls them."""
    assets = {band: fuente.bandas[band] for band in BANDAS}
    data = odc.stac.load(
        items, patch_url=fuente.firmar, bands=list(assets.values()), geobox=grid,
        resampling={assets["SCL"]: "nearest", "*": "bilinear"}, groupby="solar_day", pool=LECTURAS,
    ).isel(time=0)
    out = {}
    for band in ("B02", "B03", "B04", "B08"):
        scale, offset = scale_offset(items[0], assets[band])
        out[band] = np.clip(data[assets[band]].values.astype("float32") * scale + offset, 0, 1.5)
    out["SCL"] = data[assets["SCL"]].values
    return out


def clearest_recent(
    area: Area, date_from: date, date_to: date, catalog: pystac_client.Client | None = None, fuente: FuenteS2 = PLANETARY
) -> Escena | None:
    """The newest date of the window with ≥ 90 % of the polygon clear, or None.

    The newest date is usually the clear one, so its bands are read while the clouds of the first
    batch are checked (K1): when it qualifies, reading and checking overlap instead of adding up.
    """
    catalog = catalog or shared_catalog(fuente.url)
    scl_grid = area.grid(RESOLUCION_SCL)
    scl_mask = area.mask(scl_grid)
    grid = area.grid(RESOLUCION_IMAGEN)
    mask = area.mask(grid)
    checked = 0
    window_end = date_to
    chosen: tuple[str, list[pystac.Item], float] | None = None
    broken: set[str] = set()
    with ThreadPoolExecutor(max_workers=LOTE + 1) as pool:
        newest: tuple[str, Future] | None = None
        while True:
            while chosen is None and checked < MAX_FECHAS and window_end >= date_from:
                with fase("busqueda"):
                    page = scenes_by_date(catalog, area, date_from, window_end, fuente)[: MAX_FECHAS - checked]
                if not page:
                    break
                if newest is None:
                    newest = (page[0][0], pool.submit(copy_context().run, reflectance, page[0][1], grid, fuente))
                for start in range(0, len(page), LOTE):
                    batch = page[start : start + LOTE]
                    with fase("nubes"):
                        shares = list(pool.map(lambda c: clear_share(c[1], area, scl_grid, scl_mask, fuente), batch))
                    # Newest first: the first one over the threshold in this batch wins.
                    chosen = next(((day, items, share) for (day, items), share in zip(batch, shares, strict=True)
                                   if share >= DESPEJE_MINIMO and day not in broken), None)
                    if chosen:
                        break
                checked += len(page)
                # The next request starts the day before the oldest date seen.
                window_end = date.fromisoformat(page[-1][0]) - timedelta(days=1)
            if chosen is None:
                return None
            day, items, share = chosen
            with fase("bandas"):
                bands = newest[1].result() if newest and newest[0] == day else reflectance(items, grid, fuente)
            if readable(bands["B08"], bands["B02"], np.isin(bands["SCL"], SCL_DESPEJADO) & mask):
                break
            # Broken bands at the source: the search goes on from the day before (the newer dates were not clear).
            broken.add(day)
            chosen, window_end = None, date.fromisoformat(day) - timedelta(days=1)
    return Escena(
        date=day,
        clear_share=round(share, 3),
        red=bands["B04"],
        green=bands["B03"],
        blue=bands["B02"],
        nir=bands["B08"],
        clear=np.isin(bands["SCL"], SCL_DESPEJADO),
        water=bands["SCL"] == 6,
        grid=grid,
    )


def stretch(bands: list[np.ndarray], clear: np.ndarray) -> list[np.ndarray]:
    """rgb_uint8: each band stretched between its 2nd and 98th percentiles over clear pixels."""
    out = []
    for band in bands:
        values = band[clear] if clear.any() else band[np.isfinite(band)]
        low, high = np.nanpercentile(values, [2, 98]) if values.size else (0.0, 0.3)
        out.append(np.clip((np.nan_to_num(band) - low) / max(high - low, 1e-6) * 255, 0, 255).astype("float32"))
    return out


def scene_layers(scene: Escena, area: Area, suffix: str = "") -> tuple[Capa, Capa, dict[str, bytes]]:
    """True colour and NDVI of one scene, and their GeoTIFF files."""
    mask = area.mask(scene.grid)
    rgb = stretch([scene.red, scene.green, scene.blue], scene.clear & mask)
    colour_png, bounds = rgb_png(rgb, scene.grid, area)
    ndvi = scene.ndvi

    def paint_ndvi(values: np.ndarray) -> np.ndarray:
        rgba = np.zeros(values.shape + (4,), dtype="uint8")
        rgba[..., :3] = ramp(BRBG, (np.nan_to_num(values) + 1) / 2)
        rgba[..., 3] = 255
        return rgba

    ndvi_png, _ = layer_png(ndvi, scene.grid, area, paint_ndvi, resampling="bilinear")
    outside = ~mask
    colour_tif = np.where(outside[None], 0, np.stack(rgb)).astype("uint8")
    files = {
        f"color_real{suffix}.tif": geotiff(colour_tif, scene.grid, nodata=0),
        f"ndvi{suffix}.tif": geotiff(np.where(outside, np.nan, ndvi).astype("float32"), scene.grid),
    }
    name = " anterior" if suffix else ""
    return (
        Capa(f"color_real{suffix}", f"Color real{name}", "color_real", colour_png, bounds),
        Capa(f"ndvi{suffix}", f"NDVI{name}", "ndvi", ndvi_png, bounds),
        files,
    )


def ndvi_change(before: Escena, after: Escena, area: Area) -> dict:
    """NdviChangeData: mean NDVI of both dates and the land that lost or gained more than 0.1.
    Only pixels clear on both dates count, and water (SCL 6 on either) is left out."""
    land = area.mask(after.grid) & before.clear & after.clear & ~before.water & ~after.water
    a, b = before.ndvi[land], after.ndvi[land]
    delta = b - a
    px = RESOLUCION_IMAGEN**2 / 1e6
    return {
        "kind": "comparacion_ndvi",
        "before": {"date": before.date, "mean": round(float(a.mean()), 2) if a.size else None},
        "after": {"date": after.date, "mean": round(float(b.mean()), 2) if b.size else None},
        "lossKm2": round(float((delta < -CAMBIO_NDVI).sum() * px), 2),
        "gainKm2": round(float((delta > CAMBIO_NDVI).sum() * px), 2),
        "areaKm2": round(float(land.sum() * px), 2),
    }


def optical_products(
    area: Area,
    date_from: date,
    date_to: date,
    compare: tuple[date, date] | None = None,
    catalog: pystac_client.Client | None = None,
) -> list[Producto] | None:
    """IMG and NDVI from the newest clear scene, with the earlier one when CU-05 asks for it.
    None when the period has no clear scene: both products are `no_disponible` and refunded.
    Read from FUENTE_S2: Planetary Computer, or the backup the worker set."""
    fuente = FUENTE_S2.get()
    with fase("catalogo"):
        catalog = catalog or shared_catalog(fuente.url)
    with ThreadPoolExecutor(max_workers=2) as pool:
        # copy_context: each thread adds its phases to the task's measurement.
        recent = pool.submit(copy_context().run, clearest_recent, area, date_from, date_to, catalog, fuente)
        earlier = pool.submit(copy_context().run, clearest_recent, area, compare[0], compare[1], catalog, fuente) if compare else None
        scene = recent.result()
        before = earlier.result() if earlier else None
    if scene is None:
        return None

    with fase("capas"):
        colour, ndvi_layer, files = scene_layers(scene, area)
    # A backup says where the scene came from: "Sentinel-2 L2A (Earth Search)".
    source = f"{FUENTE} ({fuente.nombre})" if fuente.respaldo else FUENTE
    image = Producto(
        product="IMG", task="opticalRecent", source=source, resolution_m=RESOLUCION_IMAGEN, data_date=scene.date,
        data=None, layers=[colour], files={k: v for k, v in files.items() if k.startswith("color_real")},
    )
    ndvi = Producto(
        product="NDVI", task="opticalRecent", source=source, resolution_m=RESOLUCION_IMAGEN, data_date=scene.date,
        data=None, layers=[ndvi_layer], files={k: v for k, v in files.items() if k.startswith("ndvi")},
    )
    if compare:
        if before is None:
            image.message = ndvi.message = SIN_ESCENA_ANTERIOR
        else:
            old_colour, old_ndvi, old_files = scene_layers(before, area, "_anterior")
            image.comparison = {"dataDate": before.date, "layers": [old_colour]}
            ndvi.comparison = {"dataDate": before.date, "layers": [old_ndvi]}
            image.files.update({k: v for k, v in old_files.items() if k.startswith("color_real")})
            ndvi.files.update({k: v for k, v in old_files.items() if k.startswith("ndvi")})
            ndvi.data = ndvi_change(before, scene, area)
    return [image, ndvi]
