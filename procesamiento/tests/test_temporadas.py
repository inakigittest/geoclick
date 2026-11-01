from datetime import date, datetime
from types import SimpleNamespace

import numpy as np

from geoclick_proc import temporadas
from geoclick_proc.area import Area
from geoclick_proc.temporadas import Compuesto, burn_details, interval, least_cloudy_days, season_analysis, season_windows


def test_one_dry_season_per_year_cut_at_the_end_of_the_period():
    windows = season_windows(date(2019, 6, 1), date(2021, 2, 10))
    # The notebook takes the January–March of every year of the period, even before its first day.
    assert windows == {2019: (date(2019, 1, 1), date(2019, 3, 31)), 2020: (date(2020, 1, 1), date(2020, 3, 31)), 2021: (date(2021, 1, 1), date(2021, 2, 10))}
    assert 2022 not in season_windows(date(2021, 1, 1), date(2021, 12, 31))


def test_the_five_least_cloudy_days_in_date_order(monkeypatch):
    clouds = {1: 20, 2: 3, 3: 9, 4: 3, 5: 15, 6: 1, 7: 28}
    items = [SimpleNamespace(datetime=datetime(2024, 1, day), properties={"eo:cloud_cover": c}) for day, c in clouds.items()]
    monkeypatch.setattr(temporadas, "search_items", lambda *a, **k: items)
    chosen = least_cloudy_days(None, (0, 0, 1, 1), date(2024, 1, 1), date(2024, 3, 31))
    assert list(chosen) == [date(2024, 1, d) for d in (2, 3, 4, 5, 6)]


def flat(shape, **bands) -> Compuesto:
    values = {"B02": 0.05, "B03": 0.06, "B04": 0.04, "B08": 0.35, "B12": 0.10} | bands
    return Compuesto(year=0, days=[date(2024, 1, 1)], bands={k: np.full(shape, v, "float32") for k, v in values.items()})


def plain_base(shape):
    h, w = shape
    return SimpleNamespace(
        dem=np.full(shape, 100.0, "float32"), slope=np.full(shape, 3.0, "float32"), cover=np.full(shape, 10, "int16"),
        sea=np.zeros(shape, bool), river=np.zeros(shape, bool), water=np.zeros(shape, "uint8"), debris_domain=np.ones(shape, bool),
    )


def test_a_scar_is_vegetation_lost_and_ground_brighter_inside_the_ravines():
    shape = (40, 40)
    base = plain_base(shape)
    before = flat(shape)
    after = flat(shape)
    # A 3 × 3 landslide: NDVI drops and the visible bands brighten.
    for band, value in {"B02": 0.12, "B03": 0.13, "B04": 0.14, "B08": 0.20}.items():
        after.bands[band][5:8, 5:8] = value
    after.bands["B04"][20, 20], after.bands["B08"][20, 20] = 0.14, 0.20  # one pixel: under 4
    inside = np.ones(shape, bool)
    item = interval(base, before, after, inside)
    assert item.scars.sum() == 9 and item.scar_patches == 1
    # Outside the ravines, on built-up land, over 2,500 m or on known water, nothing.
    for change in ({"debris_domain": np.zeros(shape, bool)}, {"cover": np.full(shape, 50, "int16")},
                   {"dem": np.full(shape, 2600.0, "float32")}, {"water": np.ones(shape, "uint8")}):
        assert not interval(SimpleNamespace(**(vars(base) | change)), before, after, inside).scars.any()
    # And only inside the polygon.
    assert not interval(base, before, after, np.zeros(shape, bool)).scars.any()


def test_a_burn_is_a_large_drop_of_nbr_on_vegetated_land_of_a_hectare_or_more():
    shape = (40, 40)
    base = plain_base(shape)
    before = flat(shape)
    after = flat(shape)
    # 6 × 6 pixels (1.44 ha) burnt: NIR falls, SWIR rises.
    after.bands["B08"][10:16, 10:16] = 0.12
    after.bands["B12"][10:16, 10:16] = 0.25
    # 4 × 4 (0.64 ha): under a hectare.
    after.bands["B08"][25:29, 25:29] = 0.12
    after.bands["B12"][25:29, 25:29] = 0.25
    item = interval(base, before, after, np.ones(shape, bool))
    # The opening (a cross, as scipy's default) rounds the square's four corners off: 32 pixels, 1.28 ha.
    assert item.burns.sum() == 32 and item.burns[11:15, 10:16].all() and not item.burns[10, 10]
    # Bare land before (NDVI under 0.3) does not burn.
    bare = flat(shape, B08=0.06)
    assert not interval(base, bare, after, np.ones(shape, bool)).burns.any()
    [row] = burn_details(base, SimpleNamespace(intervals=[item]), np.ones(shape, bool))
    assert row["ha"] == 1.28 and row["cover"] == {"code": 10, "pct": 100} and row["areaPct"] == 2.0


def test_the_analysis_compares_consecutive_seasons_with_images(monkeypatch):
    area = Area.square(-41.540799, -72.762291, 1)
    grid = area.grid()
    base = SimpleNamespace(area=area, grid=grid, **vars(plain_base(grid.shape)))
    available = {2019: 2, 2020: 0, 2021: 3}

    def days(catalog, bbox, start, end):
        return {date(start.year, 1, d + 1): [start.year] for d in range(available.get(start.year, 0))}

    def scene(items, g):
        c = flat(g.shape)
        if items == [2021]:
            c.bands["B08"][:] = 0.12
            c.bands["B12"][:] = 0.25
        return {k: v.astype("float16") for k, v in c.bands.items()}

    monkeypatch.setattr(temporadas, "least_cloudy_days", days)
    monkeypatch.setattr(temporadas, "load_clear", scene)
    result = season_analysis(base, date(2019, 1, 1), date(2021, 12, 31), catalog=object())
    # 2020 had no images: the interval goes from 2019 to 2021, as in the notebook.
    assert [c.year for c in result.composites] == [2019, 2021]
    assert [(i.start, i.end) for i in result.intervals] == [(2019, 2021)]
    assert result.intervals[0].burns.mean() > 0.9
