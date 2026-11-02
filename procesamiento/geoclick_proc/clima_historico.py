"""Climate history (task `climateHistory`: product CLIMA_HIST), the notebook's §6.6 and its cells 20 to 22:
the daily record since 1981 at the polygon's centroid, its years, normal, trend, extremes and return periods.

Open-Meteo weighs a request by its days and variables: 45 years of daily data use most of a minute's quota.
So each model cell's record is kept in Supabase (`privado.clima_celda`, the author's choice) and shared by
every query that falls in it: a cheap request of one day tells the cell, and only what the cache lacks is
downloaded.
"""

import csv
import io
import warnings
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta

import httpx
import numpy as np
from scipy import stats

from .area import Area
from .clima import (
    ALMACEN,
    OPEN_METEO,
    PROVEEDOR_NASA,
    PROVEEDOR_OPEN_METEO,
    CeldaStore,
    ClimateUnavailable,
    Serie,
    circuito,
    daily_csv,
    get_json,
    nasa_power,
    record_end,
)
from .cronometro import fase
from .parametros import ANIOS_NORMAL, PERIODOS_RETORNO, PRECIP_DESDE, UMBRAL_DIA_CALIDO, UMBRAL_DIA_LLUVIA_MM
from .salidas import Producto

VARIABLES = ("precipitation_sum", "temperature_2m_mean", "temperature_2m_max", "temperature_2m_min")
CAMPOS = ("precip_mm", "temp_mean_c", "temp_max_c", "temp_min_c")
FUENTE = "ERA5/ERA5-Land vía Open-Meteo"
# Open-Meteo's limit is per minute: a 429 is retried once after this wait (the notebook's 65 s).
ESPERA_CUOTA_S = 65.0
TIMEOUT_HISTORIA_S = 60.0
# ERA5T's last weeks are revised: the cache's tail is downloaded again.
DIAS_REVISADOS = 30
N_MAYORES = 15


@dataclass
class Celda:
    lat: float
    lon: float
    elevation: float | None


def model_cell(client: httpx.Client, lat: float, lon: float) -> Celda:
    """The Open-Meteo cell of a point: the model picks it near the point and with a similar elevation, not
    always the nearest one."""
    day = (date.today() - timedelta(days=30)).isoformat()
    data = get_json(client, OPEN_METEO, {
        "latitude": f"{lat:.4f}", "longitude": f"{lon:.4f}", "start_date": day, "end_date": day, "daily": "precipitation_sum",
        "timezone": "America/Santiago",
    # A 429 here is the minute's quota too: waiting beats falling back to NASA POWER, a coarser record.
    }, retry_after_s=ESPERA_CUOTA_S)
    return Celda(round(data["latitude"], 5), round(data["longitude"], 5), data.get("elevation"))


def download(client: httpx.Client, lat: float, lon: float, start: date, end: date) -> Serie:
    data = get_json(client, OPEN_METEO, {
        "latitude": f"{lat:.4f}", "longitude": f"{lon:.4f}", "start_date": start.isoformat(), "end_date": end.isoformat(),
        "timezone": "America/Santiago", "daily": ",".join(VARIABLES),
    }, retry_after_s=ESPERA_CUOTA_S, timeout_s=TIMEOUT_HISTORIA_S)
    daily = data["daily"]
    return Serie(daily["time"], *(daily[v] for v in VARIABLES), source=FUENTE)


def days_between(start: date, end: date) -> list[str]:
    return [(start + timedelta(days=i)).isoformat() for i in range((end - start).days + 1)]


def merge(cached: dict, tail: Serie) -> dict:
    """The cached record with a newer tail written over its last days."""
    start = date.fromisoformat(cached["desde"])
    keep = (date.fromisoformat(tail.days[0]) - start).days
    values = {field: cached["serie"][field][:keep] + getattr(tail, field) for field in CAMPOS}
    return {"desde": cached["desde"], "hasta": tail.days[-1], "fuente": cached["fuente"], "serie": values}


def cell_record(client: httpx.Client, lat: float, lon: float, end: date, store: CeldaStore | None) -> Serie:
    """Open-Meteo's daily record from 1981 to `end` at the point's model cell, through the cache."""
    start = date.fromisoformat(PRECIP_DESDE)
    with fase("celda"):
        cell = model_cell(client, lat, lon)
    cached = store.climate_cell(cell.lat, cell.lon) if store else None
    if cached and date.fromisoformat(cached["hasta"]) >= end:
        record = cached
    else:
        with fase("descarga"):
            if cached:
                tail_start = max(start, date.fromisoformat(cached["hasta"]) - timedelta(days=DIAS_REVISADOS))
                record = merge(cached, download(client, lat, lon, tail_start, end))
            else:
                serie = download(client, lat, lon, start, end)
                record = {"desde": serie.days[0], "hasta": serie.days[-1], "fuente": serie.source,
                          "serie": {field: getattr(serie, field) for field in CAMPOS}}
        if store:
            store.save_climate_cell(cell.lat, cell.lon, record | {"elevacion": cell.elevation})
    days = days_between(date.fromisoformat(record["desde"]), date.fromisoformat(record["hasta"]))
    serie = Serie(days, *(record["serie"][field] for field in CAMPOS), source=record["fuente"])
    # Cut at the query's end: a newer cache holds days the query did not ask for.
    n = sum(1 for day in days if day <= end.isoformat())
    return Serie(days[:n], *(getattr(serie, field)[:n] for field in CAMPOS), source=serie.source)


def history_series(area: Area, date_to: date, client: httpx.Client | None = None, store: CeldaStore | None = None) -> Serie:
    """Open-Meteo through the cell cache; NASA POWER (uncached) when Open-Meteo does not answer."""
    if client is None:
        with httpx.Client() as own:
            return history_series(area, date_to, own, store)
    point = area.polygon.centroid
    end = record_end(date_to)
    breaker = circuito()
    error: Exception = ClimateUnavailable(f"{PROVEEDOR_OPEN_METEO}: circuito abierto")
    if not breaker.abierto(PROVEEDOR_OPEN_METEO):
        try:
            serie = cell_record(client, point.y, point.x, end, store)
            breaker.anotar(PROVEEDOR_OPEN_METEO, True)
            return serie
        except (ClimateUnavailable, KeyError, ValueError) as failure:
            breaker.anotar(PROVEEDOR_OPEN_METEO, False)
            error = failure
    try:
        serie = nasa_power(client, point.y, point.x, date.fromisoformat(PRECIP_DESDE), end, timeout_s=TIMEOUT_HISTORIA_S)
    except (ClimateUnavailable, KeyError, ValueError) as backup:
        breaker.anotar(PROVEEDOR_NASA, False)
        raise ClimateUnavailable(f"{error} | {backup}") from backup
    breaker.anotar(PROVEEDOR_NASA, True)
    return serie


# --- the notebook's figures ---------------------------------------------------------------------------


def as_array(values: list[float | None]) -> np.ndarray:
    return np.array([np.nan if v is None else v for v in values], dtype="float64")


def return_period(mm: float, fit: tuple[float, float]) -> float:
    """periodo_retorno: 1 / (1 − F(x)) of the Gumbel fitted to the annual maxima."""
    return float(1 / max(1 - stats.gumbel_r.cdf(mm, *fit), 1e-6))


def rounded(value: float, digits: int = 1) -> float:
    return float(np.round(value, digits))


def climate_history(serie: Serie) -> dict:
    """The notebook's precipitation and temperature tables, over the years with 360 days or more."""
    days = np.array(serie.days, dtype="datetime64[D]")
    years = days.astype("datetime64[Y]").astype(int) + 1970
    months = days.astype("datetime64[M]").astype(int) % 12 + 1
    pp = as_array(serie.precip_mm)
    # pp3: the rolling 3-day sum over the whole record, NaN unless the three days have data.
    pp3 = np.full(pp.shape, np.nan)
    pp3[2:] = pp[2:] + pp[1:-1] + pp[:-2]

    counts = defaultdict(int)
    for year, value in zip(years, pp, strict=True):
        counts[year] += not np.isnan(value)
    complete = sorted(y for y, n in counts.items() if n >= 360)
    if len(complete) < 2:
        raise ClimateUnavailable("menos de dos años completos de lluvia")
    in_complete = np.isin(years, complete)

    rows = []
    for year in complete:
        sel = (years == year) & ~np.isnan(pp)
        values, when = pp[sel], days[sel]
        i = int(np.argmax(values))
        rows.append({
            "year": int(year),
            "totalMm": float(values.sum()),
            "rainDays": int((values >= UMBRAL_DIA_LLUVIA_MM).sum()),
            "over10": int((values > 10).sum()),
            "over30": int((values > 30).sum()),
            "maxDailyMm": float(values[i]),
            "maxDailyDate": str(when[i]),
            "max3DayMm": float(np.nanmax(pp3[years == year])),
        })
    totals = np.array([r["totalMm"] for r in rows])
    in_normal = np.array([ANIOS_NORMAL[0] <= r["year"] <= ANIOS_NORMAL[1] for r in rows])
    if in_normal.sum() >= 20:
        normal, normal_label = float(totals[in_normal].mean()), f"normal {ANIOS_NORMAL[0]}–{ANIOS_NORMAL[1]}"
    else:
        normal, normal_label = float(totals.mean()), f"promedio {complete[0]}–{complete[-1]}"
    # The notebook rounds its yearly table to one decimal before the trend and the Gumbel fits.
    for row in rows:
        row["anomalyPct"] = rounded(100 * (row["totalMm"] / normal - 1))
        for key in ("totalMm", "maxDailyMm", "max3DayMm"):
            row[key] = rounded(row[key])
    year_axis = np.array([r["year"] for r in rows], dtype="float64")
    total_r = np.array([r["totalMm"] for r in rows])
    sen = stats.theilslopes(total_r, year_axis)
    _, p_trend = stats.kendalltau(year_axis, total_r)
    fit_daily = stats.gumbel_r.fit(np.array([r["maxDailyMm"] for r in rows]))
    fit_3day = stats.gumbel_r.fit(np.array([r["max3DayMm"] for r in rows if not np.isnan(r["max3DayMm"])]))

    pc = np.where(in_complete, pp, np.nan)
    i_max = int(np.nanargmax(pc))
    by_month: dict[tuple[int, int], float] = defaultdict(float)
    for year, month, value in zip(years[in_complete], months[in_complete], pp[in_complete], strict=True):
        by_month[(year, month)] += 0.0 if np.isnan(value) else value
    month_rows = []
    for month in range(1, 13):
        sums = np.array([by_month[(y, month)] for y in complete])
        month_rows.append({
            "month": month, "meanMm": rounded(sums.mean()), "medianMm": rounded(np.median(sums)),
            "p10Mm": rounded(np.quantile(sums, 0.1)), "p90Mm": rounded(np.quantile(sums, 0.9)),
        })

    # The 15 largest daily rains of the complete years, more than 3 days apart.
    order = np.argsort(-np.nan_to_num(pc, nan=-1), kind="stable")
    chosen: list[int] = []
    for i in order:
        if len(chosen) == N_MAYORES or np.isnan(pc[i]):
            break
        if all(abs(int(i) - j) > 3 for j in chosen):
            chosen.append(int(i))
    largest = [{
        "date": str(days[i]), "mm": rounded(pp[i]),
        "mm3Day": rounded(np.nansum(pp[max(i - 1, 0): i + 2])),
        "returnYears": round(return_period(pp[i], fit_daily)),
    } for i in chosen]

    rain = pc[~np.isnan(pc) & (pc >= UMBRAL_DIA_LLUVIA_MM)]
    data = {
        "kind": "clima_historico",
        "record": {"from": serie.days[0], "to": serie.days[int(np.flatnonzero(~np.isnan(pp))[-1])], "completeYears": len(complete)},
        "normalLabel": normal_label,
        "normalAnnualMm": round(normal),
        "medianAnnualMm": round(float(np.median(total_r))),
        "wettestYear": {"year": rows[int(total_r.argmax())]["year"], "mm": round(float(total_r.max()))},
        "driestYear": {"year": rows[int(total_r.argmin())]["year"], "mm": round(float(total_r.min()))},
        "rainDaysPerYear": round(float(np.mean([r["rainDays"] for r in rows]))),
        "rainyDayP95P99Mm": [rounded(np.quantile(rain, 0.95)), rounded(np.quantile(rain, 0.99))],
        "annualTrendMmPerDecade": rounded(10 * sen.slope),
        "trendPValue": rounded(float(p_trend), 2),
        "maxDaily": {"mm": rounded(pp[i_max]), "date": str(days[i_max]), "returnYears": round(return_period(pp[i_max], fit_daily))},
        "returnPeriods": [
            {"years": t, "mm": rounded(stats.gumbel_r.ppf(1 - 1 / t, *fit_daily)), "mm3Day": rounded(stats.gumbel_r.ppf(1 - 1 / t, *fit_3day))}
            for t in PERIODOS_RETORNO
        ],
        "years": rows,
        "months": month_rows,
        "largest": largest,
    }
    data.update(temperature_history(serie, days, years))
    return data


def temperature_history(serie: Serie, days: np.ndarray, years: np.ndarray) -> dict:
    """The notebook's temperature table: years with 360 days of maxima or more; empty without temperature."""
    tmean, tmax, tmin = as_array(serie.temp_mean_c), as_array(serie.temp_max_c), as_array(serie.temp_min_c)
    complete = [int(y) for y in np.unique(years) if (~np.isnan(tmax[years == y])).sum() >= 360]
    if len(complete) < 2:
        return {}
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        means = np.array([np.nanmean(tmean[years == y]) for y in complete])
    frosts = np.array([int((tmin[years == y] <= 0).sum()) for y in complete])
    hot = np.array([int((tmax[years == y] >= UMBRAL_DIA_CALIDO).sum()) for y in complete])
    in_normal = np.array([ANIOS_NORMAL[0] <= y <= ANIOS_NORMAL[1] for y in complete])
    normal = float(means[in_normal].mean() if in_normal.sum() >= 20 else means.mean())
    axis = np.array(complete, dtype="float64")
    # Rounded to two decimals before the trend, as the notebook's table.
    sen = stats.theilslopes(np.round(means, 2), axis)
    _, p = stats.kendalltau(axis, np.round(means, 2))
    sel = np.isin(years, complete)
    i_hot = int(np.nanargmax(np.where(sel, tmax, np.nan)))
    return {
        "meanTempC": rounded(normal, 2),
        "tempTrendCPerDecade": rounded(10 * sen.slope, 2),
        "tempTrendPValue": rounded(float(p), 2),
        "frostDaysPerYear": rounded(float(frosts.mean())),
        "hotDaysPerYear": rounded(float(hot.mean())),
        "maxTemp": {"c": rounded(tmax[i_hot]), "date": str(days[i_hot])},
    }


def years_csv(data: dict) -> bytes:
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(["anio", "total_mm", "anomalia_pct", "dias_con_lluvia", "dias_sobre_10_mm", "dias_sobre_30_mm",
                     "maxima_diaria_mm", "fecha_maxima_diaria", "maxima_3_dias_mm"])
    for r in data["years"]:
        writer.writerow([r["year"], r["totalMm"], r["anomalyPct"], r["rainDays"], r["over10"], r["over30"], r["maxDailyMm"], r["maxDailyDate"], r["max3DayMm"]])
    return ("﻿" + out.getvalue()).encode("utf-8")


def history_products(area: Area, date_to: date, client: httpx.Client | None = None, store: CeldaStore | None = None) -> list[Producto] | None:
    """CLIMA_HIST, or None when no provider has two complete years (refunded)."""
    try:
        serie = history_series(area, date_to, client, store if store is not None else ALMACEN.get())
        with fase("calculo"):
            data = climate_history(serie)
    except ClimateUnavailable:
        return None
    files = {
        "clima_diario_historico.csv": daily_csv(serie, {
            "precipitacion_mm": serie.precip_mm, "temperatura_media_c": serie.temp_mean_c,
            "temperatura_maxima_c": serie.temp_max_c, "temperatura_minima_c": serie.temp_min_c,
        }),
        "precipitacion_anual.csv": years_csv(data),
    }
    return [Producto(product="CLIMA_HIST", task="climateHistory", source=serie.source, resolution_m=None,
                     data_date=data["record"]["to"], data=data, files=files)]
