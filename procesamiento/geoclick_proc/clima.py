"""Climate of the period (task `climateSeries`: products TEMP and PRECIP), from the notebook's §6.6.

One point, the polygon's centroid (the reanalysis cells are 10 to 25 km). Open-Meteo first, NASA
POWER as backup, each with Tabla 33's retry: 8 s timeout, one retry after 1 s on a timeout, 5xx
or 429. The record ends 6 days before today, as Open-Meteo's archive does.
"""

import contextvars
import csv
import io
import time
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Protocol

import httpx

from .area import Area
from .salidas import Producto

OPEN_METEO = "https://archive-api.open-meteo.com/v1/archive"
NASA_POWER = "https://power.larc.nasa.gov/api/temporal/daily/point"
TIMEOUT_S = 8.0
RETRY_AFTER_S = 1.0
RETRASO_DIAS = 6
USER_AGENT = "GeoClick/1.0 (proyecto de titulo INACAP)"
SIN_CLIMA = "Sin datos de clima para esas fechas; no se cobró."


class CeldaStore(Protocol):
    """Where the climate history keeps each model cell's daily record (step 5.5)."""

    def climate_cell(self, lat: float, lon: float) -> dict | None: ...
    def save_climate_cell(self, lat: float, lon: float, cell: dict) -> None: ...


# The worker's store for the task running now, set around each task like the shared tokens. Here and not in
# clima_historico, so the fast queue does not import scipy to set it.
ALMACEN: contextvars.ContextVar[CeldaStore | None] = contextvars.ContextVar("clima_celda", default=None)


class ClimateUnavailable(Exception):
    """Neither provider answered with data."""


@dataclass
class Serie:
    """Daily values; None where the provider has no data."""

    days: list[str]
    precip_mm: list[float | None]
    temp_mean_c: list[float | None]
    temp_max_c: list[float | None]
    temp_min_c: list[float | None]
    source: str


def get_json(
    client: httpx.Client, url: str, params: dict, retry_after_s: float = RETRY_AFTER_S, timeout_s: float = TIMEOUT_S
) -> dict:
    """Tabla 33's 8 s suit a period of the fast query (about 1 s); decades of daily data need longer."""
    for attempt in (1, 2):
        try:
            response = client.get(url, params=params, timeout=timeout_s, headers={"User-Agent": USER_AGENT})
        except httpx.TransportError:
            response = None
        if response is not None and response.status_code == 200:
            return response.json()
        retryable = response is None or response.status_code == 429 or response.status_code >= 500
        if attempt == 1 and retryable:
            time.sleep(retry_after_s)
            continue
        reason = "sin respuesta" if response is None else f"HTTP {response.status_code}"
        raise ClimateUnavailable(f"{url}: {reason}")
    raise ClimateUnavailable(url)  # not reached


def open_meteo(client: httpx.Client, lat: float, lon: float, start: date, end: date, **kw) -> Serie:
    data = get_json(client, OPEN_METEO, {
        "latitude": f"{lat:.4f}", "longitude": f"{lon:.4f}", "start_date": start.isoformat(), "end_date": end.isoformat(),
        "timezone": "America/Santiago",
        "daily": "precipitation_sum,temperature_2m_mean,temperature_2m_max,temperature_2m_min",
    }, **kw)
    daily = data["daily"]
    return Serie(
        days=daily["time"],
        precip_mm=daily["precipitation_sum"],
        temp_mean_c=daily["temperature_2m_mean"],
        temp_max_c=daily["temperature_2m_max"],
        temp_min_c=daily["temperature_2m_min"],
        source="ERA5/ERA5-Land vía Open-Meteo",
    )


def nasa_power(client: httpx.Client, lat: float, lon: float, start: date, end: date, **kw) -> Serie:
    data = get_json(client, NASA_POWER, {
        "parameters": "PRECTOTCORR,T2M,T2M_MAX,T2M_MIN", "community": "AG", "latitude": f"{lat:.4f}",
        "longitude": f"{lon:.4f}", "start": f"{start:%Y%m%d}", "end": f"{end:%Y%m%d}", "format": "JSON",
    }, **kw)
    values = data["properties"]["parameter"]
    keys = sorted(values["T2M"])

    def column(name: str, minimum: float) -> list[float | None]:
        # -999 means no data.
        return [value if (value := values[name].get(key)) is not None and value > minimum else None for key in keys]

    return Serie(
        days=[f"{key[:4]}-{key[4:6]}-{key[6:]}" for key in keys],
        precip_mm=column("PRECTOTCORR", -1),
        temp_mean_c=column("T2M", -99),
        temp_max_c=column("T2M_MAX", -99),
        temp_min_c=column("T2M_MIN", -99),
        source="NASA POWER (MERRA-2)",
    )


def record_end(date_to: date, today: date | None = None) -> date:
    return min(date_to, (today or date.today()) - timedelta(days=RETRASO_DIAS))


def daily_series(area: Area, date_from: date, date_to: date, client: httpx.Client | None = None, **kw) -> Serie:
    """The first provider that answers with at least one value."""
    point = area.polygon.centroid
    end = record_end(date_to)
    if end < date_from:
        raise ClimateUnavailable("el período termina en los últimos 6 días, aún sin datos")
    if client is None:
        # A client of its own, closed here; one passed in belongs to the caller.
        with httpx.Client() as own:
            return daily_series(area, date_from, date_to, own, **kw)
    errors = []
    for provider in (open_meteo, nasa_power):
        try:
            serie = provider(client, point.y, point.x, date_from, end, **kw)
        except (ClimateUnavailable, KeyError, ValueError) as error:
            errors.append(str(error))
            continue
        if any(value is not None for value in serie.precip_mm):
            return serie
        errors.append(f"{provider.__name__}: sin valores")
    raise ClimateUnavailable(" | ".join(errors))


def monthly(days: list[str], values: list[float | None], how: str) -> list[dict]:
    """MonthlySeries months: the sum (rain) or mean (temperature) of the days with data."""
    by_month: dict[str, list[float]] = defaultdict(list)
    for day, value in zip(days, values, strict=True):
        if value is not None:
            by_month[day[:7]].append(value)
    total = (lambda xs: sum(xs)) if how == "sum" else (lambda xs: sum(xs) / len(xs))
    return [{"month": month, "value": round(total(xs), 1)} for month, xs in sorted(by_month.items())]


def daily_csv(serie: Serie, columns: dict[str, list[float | None]]) -> bytes:
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(["fecha", *columns])
    for i, day in enumerate(serie.days):
        writer.writerow([day, *("" if values[i] is None else values[i] for values in columns.values())])
    # With a BOM, as the frontend's CSV, so Excel reads the accents.
    return ("﻿" + out.getvalue()).encode("utf-8")


def climate_products(area: Area, date_from: date, date_to: date, client: httpx.Client | None = None, **kw) -> list[Producto] | None:
    """TEMP and PRECIP for the period, or None when no provider has data (both refunded)."""
    try:
        serie = daily_series(area, date_from, date_to, client, **kw)
    except ClimateUnavailable:
        return None
    last = max(day for day, value in zip(serie.days, serie.precip_mm, strict=True) if value is not None)
    common = {"task": "climateSeries", "source": serie.source, "resolution_m": None, "data_date": last}
    return [
        Producto(
            product="TEMP",
            data={"kind": "serie_mensual", "unit": "°C", "months": monthly(serie.days, serie.temp_mean_c, "mean")},
            files={"temperatura_diaria.csv": daily_csv(serie, {
                "temperatura_media_c": serie.temp_mean_c, "temperatura_maxima_c": serie.temp_max_c, "temperatura_minima_c": serie.temp_min_c,
            })},
            **common,
        ),
        Producto(
            product="PRECIP",
            data={"kind": "serie_mensual", "unit": "mm", "months": monthly(serie.days, serie.precip_mm, "sum")},
            files={"precipitacion_diaria.csv": daily_csv(serie, {"precipitacion_mm": serie.precip_mm})},
            **common,
        ),
    ]
