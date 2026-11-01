from datetime import date
from types import SimpleNamespace

import numpy as np

from geoclick_proc import inundaciones
from geoclick_proc.area import Area
from geoclick_proc.inundaciones import choose_events, detect_flood, flood_analysis, flood_events, reference_dates, scan_csv, snow_suspicion


def row(day: date, km2: float, snow: bool = False, data_pct: float = 100.0) -> dict:
    return {"fecha": day, "mes": day.month, "aguaAnomalaKm2": km2, "altoOscurecidoPct": 0.0, "llanuraOscurecidaPct": 0.0, "llanuraConDatoPct": data_pct, "sospechaNieve": snow}


def test_snow_darkens_high_ground_about_as_much_as_the_plain():
    # Pichiquillaipe 25 km² on 29-05-2026: 9.6 % of high ground against 17.2 % of the plain.
    assert snow_suspicion(9.583, 17.241)
    # 81 km² the same day: 6.4 % against 35.1 %, a flood.
    assert not snow_suspicion(6.378, 35.135)
    assert not snow_suspicion(3.0, 5.0)


def test_events_are_the_largest_dates_ten_days_apart():
    scan = [
        row(date(2020, 6, 28), 0.5),
        row(date(2020, 7, 3), 0.4),  # 5 days after a larger one
        row(date(2021, 5, 1), 0.3, snow=True),
        row(date(2022, 6, 1), 0.2, data_pct=70),
        row(date(2023, 6, 1), 0.05),  # under 0.1 km²
        *[row(date(2024, month, 1), 0.1 + month / 100) for month in range(1, 8)],
    ]
    chosen = choose_events(scan)
    assert len(chosen) == 6 and chosen == sorted(chosen)
    assert date(2020, 6, 28) in chosen and date(2020, 7, 3) not in chosen
    assert not {date(2021, 5, 1), date(2022, 6, 1), date(2023, 6, 1)} & set(chosen)
    # The five largest of 2024 make the other five.
    assert [d for d in chosen if d.year == 2024] == [date(2024, m, 1) for m in range(3, 8)]


def test_the_summer_reference_takes_at_most_twelve_passes():
    dates = [date(year, month, 15) for year in range(2019, 2027) for month in range(1, 13)]
    chosen = reference_dates(dates)
    assert len(chosen) == 12 and all(d.month <= 3 for d in chosen)
    assert chosen[0] == date(2019, 1, 15) and chosen[-1] == date(2026, 3, 15)
    # No summer pass: every pass is the reference.
    winter = [date(2025, 6, 1), date(2025, 7, 1)]
    assert reference_dates(winter) == winter


def test_a_flood_is_new_water_on_gentle_slope_in_patches_of_five():
    before = np.full((10, 10), -10.0)
    after = before.copy()
    after[2:5, 2:5] = -20  # 9 pixels of new water
    after[8, 8] = -20  # a lone pixel
    slope = np.zeros((10, 10))
    flood = detect_flood(before, after, slope)
    assert flood.sum() == 9 and not flood[8, 8]
    # Water already there, or on a steep slope, is not a flood.
    assert not detect_flood(after, after, slope).any()
    assert not detect_flood(before, after, np.full((10, 10), 10.0)).any()


def test_the_analysis_finds_the_flood_and_leaves_the_snow_out(monkeypatch):
    """A synthetic valley: high ground in the west quarter, plain elsewhere. A flood covers the north
    half of the plain on 10-06-2024; on 20-07-2024 everything darkens (snow)."""
    area = Area.square(-41.540799, -72.762291, 1)
    grid = area.grid()
    h, w = grid.shape
    hand = np.full((h, w), 2.0, "float32")
    hand[:, : w // 4] = 50
    base = SimpleNamespace(
        area=area, grid=grid, has_river=True, dem=np.zeros((h, w), "float32"), slope=np.ones((h, w), "float32"),
        hand=hand, flood_zone=np.ones((h, w), bool),
    )
    summer = [date(2024, 1, 5), date(2024, 2, 5), date(2024, 3, 5)]
    by_date = {d: [d] for d in [*summer, date(2024, 6, 10), date(2024, 7, 20), date(2024, 9, 1)]}
    monkeypatch.setattr(inundaciones, "search_passes", lambda *a: (164, by_date))

    def fake_db(items, g):
        db = np.full(g.shape, -10.0, "float32")
        rows, cols = g.shape
        if items == [date(2024, 6, 10)]:
            db[: rows // 2, cols // 4 :] = -20
        if items == [date(2024, 7, 20)]:
            db[:] = -20
        return db

    monkeypatch.setattr(inundaciones, "load_db", fake_db)
    result = flood_analysis(base, date(2024, 1, 1), date(2024, 12, 31), catalog=object())
    assert len(result.scan) == 6 and result.failed_dates == []
    snow = next(r for r in result.scan if r["fecha"] == date(2024, 7, 20))
    assert snow["sospechaNieve"] and snow["altoOscurecidoPct"] == 100
    assert list(result.events) == ["2024-06-10"]
    [event] = flood_events(result, base)
    plain_north = (h // 2) * (w - w // 4) * 400 / 1e6
    assert abs(event["km2"] - plain_north) < 0.05 * plain_north
    assert event["heightAboveRiverM"] == 2.0
    assert result.frequency.max() == 1
    assert scan_csv(result.scan).decode("utf-8-sig").splitlines()[0].startswith("fecha,agua_anomala_llanura_km2")


def test_without_rivers_the_radar_is_not_searched(monkeypatch):
    monkeypatch.setattr(inundaciones, "search_passes", lambda *a: (_ for _ in ()).throw(AssertionError("searched")))
    result = flood_analysis(SimpleNamespace(has_river=False), date(2024, 1, 1), date(2024, 12, 31))
    assert result.dates == [] and result.scan == []
