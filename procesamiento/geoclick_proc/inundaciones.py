"""Floods (task `radarHistory`: product INUND), the notebook's §6.4 and its cell 7, on the hydrological
base (step 5.1). The notebook read the ~316 radar dates one by one (~1.5 s each); here they are read
in parallel, which puts the whole analysis inside one function call (step 5.0).

Without a mask the scan and the events cover the whole grid, as the notebook did (that is how the tests
reproduce the reports); with the polygon's mask they cover only the area asked for.
"""

import csv
import io
import warnings
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import date

import numpy as np
import odc.stac
import pystac
import pystac_client
import pystac_client.exceptions
from odc.geo.geobox import GeoBox
from scipy import ndimage

from .area import Area
from .base_hidrologica import PX_KM2, BaseHidrologica, load_base
from .cronometro import fase
from .leyendas import INUNDACIONES
from .parametros import (
    AREA_MIN_EVENTO_KM2,
    HAND_LLANURA_M,
    HAND_MAX_ETIQUETA_M,
    MAX_ESCENAS_REFERENCIA,
    MESES_REFERENCIA,
    N_EVENTOS,
    PENDIENTE_MAX_GRADOS,
    RELACION_NIEVE,
    RES_ESCANEO,
    RESOLUCION,
    SEPARACION_MIN_DIAS,
    UMBRAL_AGUA_DB,
    UMBRAL_CAMBIO_DB,
    UMBRAL_NIEVE_PCT,
)
from .salidas import Capa, Producto, by_class, geotiff, layer_png
from .stac import shared_catalog, sign

COLECCION = "sentinel-1-rtc"
FUENTE = "Sentinel-1 RTC, JRC y Copernicus DEM"
# Dates read at the same time (step 5.0: 316 dates in 13–18 s on Vercel with 16–32).
HILOS = 24
BUSQUEDAS = 3


@dataclass
class Inundaciones:
    orbit: int | None
    dates: list[date]
    scan: list[dict] = field(default_factory=list)
    failed_dates: list[date] = field(default_factory=list)
    events: dict[str, np.ndarray] = field(default_factory=dict)
    frequency: np.ndarray | None = None


def search_passes(catalog: pystac_client.Client, bbox: tuple, date_from: date, date_to: date) -> tuple[int | None, dict[date, list[pystac.Item]]]:
    """buscar_historial: the relative orbit with most passes, its scenes grouped by date."""
    for attempt in range(BUSQUEDAS):
        try:
            items = list(catalog.search(collections=[COLECCION], bbox=bbox, datetime=f"{date_from.isoformat()}/{date_to.isoformat()}").items())
            break
        except pystac_client.exceptions.APIError:
            # The search pages through ~700 scenes; the catalog sometimes drops one page's connection.
            if attempt == BUSQUEDAS - 1:
                raise
    if not items:
        return None, {}
    orbit = Counter(item.properties.get("sat:relative_orbit") for item in items).most_common(1)[0][0]
    by_date: dict[date, list[pystac.Item]] = {}
    for item in items:
        if item.properties.get("sat:relative_orbit") == orbit:
            by_date.setdefault(item.datetime.date(), []).append(item)
    return orbit, dict(sorted(by_date.items()))


def load_db(items: list[pystac.Item], grid: GeoBox) -> np.ndarray:
    """cargar_s1_db: VV backscatter in dB with a 3 × 3 median filter against speckle."""
    data = odc.stac.load(items, patch_url=sign, bands=["vv"], geobox=grid, resampling="bilinear", groupby="solar_day")
    vv = data["vv"].isel(time=0).astype("float32").values
    vv = np.where(vv > 0, vv, np.nan)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        db = 10 * np.log10(vv)
        filled = np.where(np.isfinite(db), db, np.nanmedian(db))
    return np.where(np.isfinite(db), ndimage.median_filter(filled, size=3), np.nan)


def reference_dates(dates: list[date]) -> list[date]:
    """referencia_verano's dates: the summer passes, at most 12 evenly spread; all months if none."""
    months = MESES_REFERENCIA if any(d.month in MESES_REFERENCIA for d in dates) else sorted({d.month for d in dates})
    chosen = [d for d in dates if d.month in months]
    if len(chosen) > MAX_ESCENAS_REFERENCIA:
        idx = np.linspace(0, len(chosen) - 1, MAX_ESCENAS_REFERENCIA).astype(int)
        chosen = [chosen[i] for i in idx]
    return chosen


def summer_reference(by_date: dict, dates: list[date], grid: GeoBox, pool: ThreadPoolExecutor) -> np.ndarray:
    stack = list(pool.map(lambda d: load_db(by_date[d], grid), dates))
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        return np.nanmedian(np.stack(stack), axis=0).astype("float32")


def snow_suspicion(high_pct: float, plain_pct: float) -> bool:
    """sospecha_nieve: high ground darkens too, and about as much as the plain (a real flood darkens the
    plain far more): wet snow or saturated soil, not a flood."""
    return bool(high_pct > UMBRAL_NIEVE_PCT and high_pct > RELACION_NIEVE * plain_pct)


def choose_events(scan: list[dict]) -> list[date]:
    """elegir_eventos: dates without suspicion, with data over > 80 % of the plain and ≥ 0.1 km² of anomalous
    water; the largest first, up to 6, at least 10 days apart."""
    candidates = [
        row for row in scan
        if not row["sospechaNieve"] and row["llanuraConDatoPct"] > 80 and row["aguaAnomalaKm2"] >= AREA_MIN_EVENTO_KM2
    ]
    candidates.sort(key=lambda row: -row["aguaAnomalaKm2"])
    chosen: list[date] = []
    for row in candidates:
        if all(abs((row["fecha"] - other).days) >= SEPARACION_MIN_DIAS for other in chosen):
            chosen.append(row["fecha"])
        if len(chosen) >= N_EVENTOS:
            break
    return sorted(chosen)


def detect_flood(before_db: np.ndarray, after_db: np.ndarray, slope: np.ndarray) -> np.ndarray:
    """detectar_inundacion: water after (< −15 dB), a drop over 3 dB and no water before, on gentle slope;
    patches of 5 pixels or more."""
    with np.errstate(invalid="ignore"):
        flood = (after_db < UMBRAL_AGUA_DB) & ((after_db - before_db) < UMBRAL_CAMBIO_DB) & ~(before_db < UMBRAL_AGUA_DB) & (slope < PENDIENTE_MAX_GRADOS)
    labels, n = ndimage.label(flood)
    if n:
        sizes = ndimage.sum(flood, labels, index=np.arange(1, n + 1))
        flood = np.isin(labels, np.where(sizes >= 5)[0] + 1)
    return flood


def flood_analysis(
    base: BaseHidrologica,
    date_from: date,
    date_to: date,
    mask: np.ndarray | None = None,
    catalog: pystac_client.Client | None = None,
    threads: int = HILOS,
) -> Inundaciones:
    """The notebook's cell 7: scan of every pass at 100 m, events chosen, each mapped at 20 m."""
    if not base.has_river:
        # Without rivers or streams the notebook skips the fluvial flood analysis.
        return Inundaciones(orbit=None, dates=[])
    catalog = catalog or shared_catalog()
    with fase("busqueda"):
        orbit, by_date = search_passes(catalog, base.area.bbox, date_from, date_to)
    result = Inundaciones(orbit=orbit, dates=list(by_date))
    if not by_date:
        return result

    factor = int(RES_ESCANEO / RESOLUCION)
    coarse = base.grid.zoom_out(factor)
    inside = np.ones(base.dem.shape, bool) if mask is None else mask
    plain = base.flood_zone & (base.hand < HAND_LLANURA_M) & (base.slope < PENDIENTE_MAX_GRADOS) & inside
    high = base.flood_zone & (base.hand > 30) & (base.slope < 15) & np.isfinite(base.dem) & inside
    plain_c, high_c = plain[::factor, ::factor], high[::factor, ::factor]
    coarse_km2 = RES_ESCANEO**2 / 1e6

    with ThreadPoolExecutor(threads) as pool:
        with fase("referencia"):
            reference = summer_reference(by_date, reference_dates(result.dates), coarse, pool)

        def scan_one(day: date) -> dict | None:
            try:
                db = load_db(by_date[day], coarse)
            except Exception:  # noqa: BLE001 - a failed date is reported, as the notebook did
                return None
            h, w = min(db.shape[0], reference.shape[0]), min(db.shape[1], reference.shape[1])
            db, ref = db[:h, :w], reference[:h, :w]
            with np.errstate(invalid="ignore"):
                anomaly = (db < UMBRAL_AGUA_DB) & ((db - ref) < UMBRAL_CAMBIO_DB)
            pl, hi = plain_c[:h, :w], high_c[:h, :w]
            high_pct = 100 * (anomaly & hi).sum() / max(hi.sum(), 1)
            plain_pct = 100 * (anomaly & pl).sum() / max(pl.sum(), 1)
            return {
                "fecha": day,
                "mes": day.month,
                "aguaAnomalaKm2": float((anomaly & pl).sum() * coarse_km2),
                "altoOscurecidoPct": float(high_pct),
                "llanuraOscurecidaPct": float(plain_pct),
                "llanuraConDatoPct": float(np.isfinite(db)[pl].mean() * 100) if pl.any() else 0.0,
                "sospechaNieve": snow_suspicion(high_pct, plain_pct),
            }

        with fase("escaneo"):
            rows = list(pool.map(scan_one, result.dates))
        result.scan = [row for row in rows if row is not None]
        result.failed_dates = [day for day, row in zip(result.dates, rows, strict=True) if row is None]

        chosen = choose_events(result.scan)
        frequency = np.zeros(base.dem.shape, "uint8")
        if chosen:
            with fase("eventos"):
                reference_20 = summer_reference(by_date, reference_dates(result.dates), base.grid, pool)
                after = list(pool.map(lambda d: load_db(by_date[d], base.grid), chosen))
            for day, after_db in zip(chosen, after, strict=True):
                flooded = detect_flood(reference_20, after_db, base.slope) & base.flood_zone & (base.hand <= HAND_MAX_ETIQUETA_M) & inside
                if flooded.sum() >= 10:
                    result.events[day.isoformat()] = flooded
                    frequency += flooded.astype("uint8")
        result.frequency = frequency
    return result


def flood_events(result: Inundaciones, base: BaseHidrologica) -> list[dict]:
    """eventos_inundacion: date, km² and mean height above the river of each event."""
    return [
        {"date": day, "km2": round(float(m.sum() * PX_KM2), 3), "heightAboveRiverM": round(float(np.nanmean(base.hand[m])), 2)}
        for day, m in result.events.items()
    ]


def monthly_history(result: Inundaciones) -> list[dict]:
    """historial_por_mes: passes, mean anomalous water and share of dates suspected of snow, per month."""
    out = []
    for month in sorted({row["mes"] for row in result.scan}):
        rows = [row for row in result.scan if row["mes"] == month]
        out.append({
            "mes": month,
            "pasadas": len(rows),
            "aguaAnomalaMediaKm2": round(float(np.mean([r["aguaAnomalaKm2"] for r in rows])), 3),
            "sospechaNievePct": round(100 * float(np.mean([r["sospechaNieve"] for r in rows])), 3),
        })
    return out


def scan_csv(scan: list[dict]) -> bytes:
    """escaneo_historico: one row per radar pass."""
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(["fecha", "agua_anomala_llanura_km2", "terreno_alto_oscurecido_pct", "llanura_oscurecida_pct", "llanura_con_dato_pct", "sospecha_nieve"])
    for row in scan:
        writer.writerow([
            row["fecha"].isoformat(), round(row["aguaAnomalaKm2"], 3), round(row["altoOscurecidoPct"], 3),
            round(row["llanuraOscurecidaPct"], 3), round(row["llanuraConDatoPct"], 3), "si" if row["sospechaNieve"] else "no",
        ])
    # With a BOM, as the frontend's CSV, so Excel reads the accents.
    return ("\ufeff" + out.getvalue()).encode("utf-8")


def flood_products(area: Area, date_from: date, date_to: date) -> list[Producto] | None:
    """INUND over the polygon: the events, how many times each cell flooded and the scan of every pass;
    None without rivers or radar passes (refunded)."""
    base = load_base(area)
    mask = area.mask(base.grid)
    result = flood_analysis(base, date_from, date_to, mask)
    if not result.scan:
        return None
    with fase("capas"):
        frequency = np.minimum(result.frequency, 3)
        layers = []
        if result.events:
            values = np.where(frequency > 0, frequency, np.nan)
            image, bounds = layer_png(values, base.grid, area, lambda v: by_class(v, INUNDACIONES))
            classes = sorted(int(value) for value in np.unique(frequency) if value > 0)
            layers.append(Capa(id="inundaciones", name="Inundaciones por punto", legend="inundaciones", png=image, bounds=bounds, classes=classes))
        files = {
            "inundaciones.tif": geotiff(np.where(mask, frequency, 255).astype("uint8"), base.grid, nodata=255),
            "escaneo_radar.csv": scan_csv(result.scan),
        }
    failed = len(result.failed_dates)
    return [
        Producto(
            product="INUND",
            task="radarHistory",
            source=FUENTE,
            resolution_m=RESOLUCION,
            data_date=result.dates[-1].isoformat(),
            data={"kind": "inundaciones", "radarPasses": len(result.dates), "events": flood_events(result, base)},
            layers=layers,
            files=files,
            message=f"{failed} de {len(result.dates)} pasadas de radar no se pudieron leer." if failed else None,
        )
    ]
