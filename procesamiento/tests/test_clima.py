from datetime import date

import httpx
import pytest
from shapely.geometry import box

from geoclick_proc import clima
from geoclick_proc.area import Area
from geoclick_proc.clima import climate_products, monthly, record_end

SANTIAGO = Area(box(-70.64, -33.4466, -70.62, -33.43))
PERIOD = (date(2026, 1, 30), date(2026, 2, 2))


def open_meteo_body() -> dict:
    return {
        "latitude": -33.4,
        "longitude": -70.6,
        "daily": {
            "time": ["2026-01-30", "2026-01-31", "2026-02-01", "2026-02-02"],
            "precipitation_sum": [0.0, 2.5, None, 4.0],
            "temperature_2m_mean": [20.0, 22.0, 24.0, None],
            "temperature_2m_max": [28.0, 29.0, 30.0, None],
            "temperature_2m_min": [12.0, 13.0, 14.0, None],
        },
    }


def nasa_body() -> dict:
    return {"properties": {"parameter": {
        "PRECTOTCORR": {"20260130": 1.0, "20260131": -999.0, "20260201": 3.0, "20260202": 0.0},
        "T2M": {"20260130": 19.0, "20260131": 21.0, "20260201": -999.0, "20260202": 23.0},
        "T2M_MAX": {"20260130": 25.0, "20260131": 26.0, "20260201": 27.0, "20260202": 28.0},
        "T2M_MIN": {"20260130": 10.0, "20260131": 11.0, "20260201": 12.0, "20260202": 13.0},
    }}}


def products(handler):
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        return climate_products(SANTIAGO, *PERIOD, client=client, retry_after_s=0)


@pytest.fixture(autouse=True)
def far_from_today(monkeypatch):
    # The period is well before "today minus 6 days".
    monkeypatch.setattr(clima, "record_end", lambda date_to: date_to)


def test_open_meteo_gives_both_monthly_series():
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json=open_meteo_body())

    temp, precip = products(handler)
    params = seen[0].url.params
    assert seen[0].url.host == "archive-api.open-meteo.com"
    assert (params["start_date"], params["end_date"], params["timezone"]) == ("2026-01-30", "2026-02-02", "America/Santiago")
    # The polygon's centroid.
    assert (float(params["latitude"]), float(params["longitude"])) == pytest.approx((-33.4383, -70.63), abs=1e-4)
    assert precip.data == {"kind": "serie_mensual", "unit": "mm", "months": [{"month": "2026-01", "value": 2.5}, {"month": "2026-02", "value": 4.0}]}
    assert temp.data["months"] == [{"month": "2026-01", "value": 21.0}, {"month": "2026-02", "value": 24.0}]
    assert (precip.product, temp.product, precip.task, precip.source) == ("PRECIP", "TEMP", "climateSeries", "ERA5/ERA5-Land vía Open-Meteo")
    # The last day with rain data.
    assert precip.data_date == "2026-02-02"


def test_the_daily_csv_keeps_the_gaps():
    _, precip = products(lambda request: httpx.Response(200, json=open_meteo_body()))
    text = precip.files["precipitacion_diaria.csv"].decode("utf-8")
    assert text.startswith("﻿fecha,precipitacion_mm\n")
    assert "2026-02-01,\n" in text and "2026-01-31,2.5\n" in text


def test_a_5xx_is_retried_once():
    answers = [httpx.Response(503), httpx.Response(200, json=open_meteo_body())]
    assert products(lambda request: answers.pop(0))[1].source.endswith("Open-Meteo")
    assert answers == []


def test_nasa_power_is_the_backup_and_minus_999_is_no_data():
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "archive-api.open-meteo.com":
            return httpx.Response(400, json={"reason": "Parameter error"})
        assert request.url.params["start"] == "20260130"
        return httpx.Response(200, json=nasa_body())

    temp, precip = products(handler)
    assert precip.source == "NASA POWER (MERRA-2)"
    assert precip.data["months"] == [{"month": "2026-01", "value": 1.0}, {"month": "2026-02", "value": 3.0}]
    assert temp.data["months"] == [{"month": "2026-01", "value": 20.0}, {"month": "2026-02", "value": 23.0}]


def test_no_provider_means_no_product():
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.host)
        raise httpx.ConnectTimeout("sin red", request=request)

    assert products(handler) is None
    # Each provider: the call and its one retry.
    assert calls == ["archive-api.open-meteo.com"] * 2 + ["power.larc.nasa.gov"] * 2


def test_an_answer_without_values_falls_to_the_backup():
    empty = open_meteo_body()
    empty["daily"]["precipitation_sum"] = [None] * 4

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=empty if request.url.host == "archive-api.open-meteo.com" else nasa_body())

    assert products(handler)[1].source == "NASA POWER (MERRA-2)"


def test_monthly_sums_rain_and_averages_temperature():
    days = ["2026-01-30", "2026-01-31", "2026-02-01"]
    assert monthly(days, [1.0, 2.0, None], "sum") == [{"month": "2026-01", "value": 3.0}]
    assert monthly(days, [10.0, 11.0, 30.0], "mean") == [{"month": "2026-01", "value": 10.5}, {"month": "2026-02", "value": 30.0}]


def test_the_record_ends_six_days_before_today():
    assert record_end(date(2026, 10, 31), today=date(2026, 10, 31)) == date(2026, 10, 25)
    assert record_end(date(2026, 1, 31), today=date(2026, 10, 31)) == date(2026, 1, 31)


def test_cp08_with_open_meteos_circuit_open_nasa_power_answers_without_asking_it():
    asked = []

    def handler(request: httpx.Request) -> httpx.Response:
        asked.append(request.url.host)
        return httpx.Response(200, json=nasa_body())

    breaker = clima.Circuito(frozenset({"Open-Meteo"}))
    token = clima.CIRCUITO.set(breaker)
    try:
        temp, precip = products(handler)
    finally:
        clima.CIRCUITO.reset(token)
    assert precip.source == temp.source == "NASA POWER (MERRA-2)"
    assert asked == ["power.larc.nasa.gov"]
    assert breaker.respuestas == {"NASA POWER": True}


def test_cp08_an_open_meteo_outage_is_kept_for_its_circuit():
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "archive-api.open-meteo.com":
            return httpx.Response(503)
        return httpx.Response(200, json=nasa_body())

    breaker = clima.Circuito()
    token = clima.CIRCUITO.set(breaker)
    try:
        assert products(handler)[1].source == "NASA POWER (MERRA-2)"
    finally:
        clima.CIRCUITO.reset(token)
    assert breaker.respuestas == {"Open-Meteo": False, "NASA POWER": True}
