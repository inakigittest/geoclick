from datetime import date, timedelta

import httpx
import numpy as np
import pytest
from shapely.geometry import box

from geoclick_proc import clima_historico
from geoclick_proc.area import Area
from geoclick_proc.clima import Serie
from geoclick_proc.clima_historico import climate_history, history_products, history_series

PUNTO = Area(box(-72.77, -41.55, -72.75, -41.53))
CELDA = (-41.51142, -72.75214)


def synthetic(years: range, rain: float = 5.0, wet_year: int | None = None) -> Serie:
    """Every day `rain` mm and 10 °C (a frost on each 1 January); one storm a year on 1 June, of 50 mm plus
    the year's offset, and a wetter year if asked."""
    start, end = date(years.start, 1, 1), date(years.stop - 1, 12, 31)
    days = [start + timedelta(days=i) for i in range((end - start).days + 1)]
    precip = [rain + (45.0 + d.year - years.start if (d.month, d.day) == (6, 1) else 0) + (1.0 if d.year == wet_year else 0) for d in days]
    return Serie([d.isoformat() for d in days], precip, [10.0] * len(days), [15.0] * len(days),
                 [-1.0 if (d.month, d.day) == (1, 1) else 5.0 for d in days], source="prueba")


def test_the_notebooks_figures_on_a_synthetic_record():
    data = climate_history(synthetic(range(1981, 2026), wet_year=2002))
    assert data["record"] == {"from": "1981-01-01", "to": "2025-12-31", "completeYears": 45}
    assert data["normalLabel"] == "normal 1991–2020"
    # 1991–2020: 5 mm a day, the storm and one leap day in 4.
    assert data["wettestYear"]["year"] == 2002 and data["rainDaysPerYear"] == 365
    # The storm grows 1 mm a year: the largest is the last; the storms are a year apart, so all 15 are storms.
    assert data["maxDaily"]["mm"] == 94.0 and data["maxDaily"]["date"] == "2025-06-01"
    assert [d["date"][5:] for d in data["largest"]] == ["06-01"] * 15
    assert data["largest"][0]["mm3Day"] == 104.0
    assert [r["years"] for r in data["returnPeriods"]] == [2, 5, 10, 25, 50, 100]
    assert data["meanTempC"] == 10.0 and data["tempTrendCPerDecade"] == 0 and data["frostDaysPerYear"] == 1.0
    assert len(data["years"]) == 45 and len(data["months"]) == 12


def test_a_year_with_fewer_than_360_days_is_left_out():
    serie = synthetic(range(1981, 1984))
    cut = 365 + 365  # 1983 starts here and keeps only 5 days with data
    serie.precip_mm[cut + 5:] = [None] * (len(serie.precip_mm) - cut - 5)
    data = climate_history(serie)
    assert data["record"]["completeYears"] == 2 and data["normalLabel"] == "promedio 1981–1982"


class FakeStore:
    def __init__(self, cells=None):
        self.cells = dict(cells or {})
        self.saved = []

    def climate_cell(self, lat, lon):
        return self.cells.get((lat, lon))

    def save_climate_cell(self, lat, lon, cell):
        self.saved.append((lat, lon, cell["desde"], cell["hasta"]))
        self.cells[(lat, lon)] = cell


def open_meteo(requests: list):
    def handler(request: httpx.Request) -> httpx.Response:
        q = request.url.params
        requests.append((q["start_date"], q["end_date"], q["daily"]))
        start, end = date.fromisoformat(q["start_date"]), date.fromisoformat(q["end_date"])
        days = [(start + timedelta(days=i)).isoformat() for i in range((end - start).days + 1)]
        daily = {"time": days} | {v: [1.0] * len(days) for v in q["daily"].split(",")}
        return httpx.Response(200, json={"latitude": CELDA[0], "longitude": CELDA[1], "elevation": 18.0, "daily": daily})
    return handler


@pytest.fixture(autouse=True)
def end_is_the_query_end(monkeypatch):
    monkeypatch.setattr(clima_historico, "record_end", lambda date_to: date_to)


def test_a_cell_is_downloaded_once_and_shared():
    requests: list = []
    store = FakeStore()
    with httpx.Client(transport=httpx.MockTransport(open_meteo(requests))) as client:
        first = history_series(PUNTO, date(2025, 12, 31), client, store)
        assert (first.days[0], first.days[-1]) == ("1981-01-01", "2025-12-31")
        assert store.saved == [(*CELDA, "1981-01-01", "2025-12-31")]
        # One request to learn the cell (one day, rain only), one for the 45 years.
        assert [r[2] for r in requests] == ["precipitation_sum", ",".join(clima_historico.VARIABLES)]
        requests.clear()
        # Another query in the same cell, ending earlier: only the cell is asked, and the record is cut.
        again = history_series(PUNTO, date(2025, 6, 30), client, store)
        assert [r[2] for r in requests] == ["precipitation_sum"] and again.days[-1] == "2025-06-30"


def test_a_stale_cell_downloads_only_its_tail():
    requests: list = []
    days = (date(2025, 12, 31) - date(1981, 1, 1)).days + 1
    cached = {"desde": "1981-01-01", "hasta": "2025-12-31", "fuente": "ERA5/ERA5-Land vía Open-Meteo",
              "serie": {f: [0.0] * days for f in clima_historico.CAMPOS}}
    store = FakeStore({CELDA: cached})
    with httpx.Client(transport=httpx.MockTransport(open_meteo(requests))) as client:
        serie = history_series(PUNTO, date(2026, 3, 31), client, store)
    # The last 30 days of the cache are downloaded again (ERA5T is revised), then the new ones.
    assert requests[1][:2] == ("2025-12-01", "2026-03-31")
    assert serie.days[-1] == "2026-03-31" and len(serie.days) == days + 90
    assert serie.precip_mm[days - 32: days - 29] == [0.0, 1.0, 1.0]
    assert store.saved[-1][3] == "2026-03-31"


def test_without_open_meteo_nasa_power_and_without_both_a_refund(monkeypatch):
    def nasa_only(request: httpx.Request) -> httpx.Response:
        if "open-meteo" in request.url.host:
            return httpx.Response(400)
        return httpx.Response(200, json={"properties": {"parameter": {k: {"19810101": 2.0} for k in ("PRECTOTCORR", "T2M", "T2M_MAX", "T2M_MIN")}}})

    with httpx.Client(transport=httpx.MockTransport(nasa_only)) as client:
        assert history_series(PUNTO, date(2025, 12, 31), client).source.startswith("NASA POWER")
    with httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(400))) as client:
        assert history_products(PUNTO, date(2025, 12, 31), client, FakeStore()) is None


def test_the_product_carries_the_figures_and_two_tables(monkeypatch):
    monkeypatch.setattr(clima_historico, "history_series", lambda *a: synthetic(range(2000, 2026)))
    [product] = history_products(PUNTO, date(2026, 10, 15), store=FakeStore())
    assert (product.product, product.task, product.data_date) == ("CLIMA_HIST", "climateHistory", "2025-12-31")
    assert product.data["normalLabel"] == "normal 1991–2020" or product.data["normalLabel"].startswith("promedio")
    assert set(product.files) == {"clima_diario_historico.csv", "precipitacion_anual.csv"}
    rows = product.files["precipitacion_anual.csv"].decode("utf-8-sig").splitlines()
    assert rows[0].startswith("anio,total_mm") and len(rows) == 27
    assert np.isfinite(product.data["returnPeriods"][-1]["mm"])


def test_cp08_the_history_skips_open_meteo_while_its_circuit_is_open():
    from geoclick_proc import clima

    asked = []

    def handler(request: httpx.Request) -> httpx.Response:
        asked.append(request.url.host)
        return httpx.Response(200, json={"properties": {"parameter": {k: {"19810101": 2.0} for k in ("PRECTOTCORR", "T2M", "T2M_MAX", "T2M_MIN")}}})

    breaker = clima.Circuito(frozenset({"Open-Meteo"}))
    token = clima.CIRCUITO.set(breaker)
    try:
        with httpx.Client(transport=httpx.MockTransport(handler)) as client:
            assert history_series(PUNTO, date(2025, 12, 31), client).source.startswith("NASA POWER")
    finally:
        clima.CIRCUITO.reset(token)
    assert set(asked) == {"power.larc.nasa.gov"} and breaker.respuestas == {"NASA POWER": True}
