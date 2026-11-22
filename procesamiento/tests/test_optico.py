from datetime import date

import numpy as np
import pytest
from shapely.geometry import box

from geoclick_proc import optico
from geoclick_proc.area import Area
from geoclick_proc.optico import Escena, ndvi_change, stretch

SANTIAGO = Area(box(-70.64, -33.4466, -70.62, -33.43))


def scene(day: str, red: float, nir: float, clear: bool = True, water: bool = False) -> Escena:
    grid = SANTIAGO.grid(optico.RESOLUCION_IMAGEN)
    full = lambda value: np.full(grid.shape, value, "float32")  # noqa: E731
    return Escena(
        date=day, clear_share=1.0, red=full(red), green=full(0.1), blue=full(0.1), nir=full(nir),
        clear=np.full(grid.shape, clear), water=np.full(grid.shape, water), grid=grid,
    )


def test_ndvi_is_blank_under_clouds():
    assert np.allclose(scene("2026-01-01", 0.1, 0.3).ndvi, 0.5)
    assert np.isnan(scene("2026-01-01", 0.1, 0.3, clear=False).ndvi).all()


def test_stretch_uses_the_clear_pixels_percentiles():
    band = np.linspace(0, 1, 101, dtype="float32")
    clear = band <= 0.5
    (out,) = stretch([band], clear)
    # 2nd and 98th percentiles of the clear half: 0.01 and 0.49.
    assert out[1] == 0 and out[49] == 255 and out[100] == 255
    assert out[25] == pytest.approx(255 * (0.25 - 0.01) / 0.48, abs=1)


def test_ndvi_change_counts_land_clear_on_both_dates():
    before, after = scene("2023-10-15", 0.1, 0.5), scene("2026-10-14", 0.1, 0.3)
    change = ndvi_change(before, after, SANTIAGO)
    assert change["kind"] == "comparacion_ndvi"
    assert change["before"] == {"date": "2023-10-15", "mean": 0.67} and change["after"] == {"date": "2026-10-14", "mean": 0.5}
    assert change["lossKm2"] == change["areaKm2"] == pytest.approx(SANTIAGO.km2, rel=0.02)
    assert change["gainKm2"] == 0
    # Water on either date is left out.
    assert ndvi_change(before, scene("2026-10-14", 0.1, 0.3, water=True), SANTIAGO)["areaKm2"] == 0


# --- choosing the scene, with the catalog replaced ----------------------------------------


@pytest.fixture
def fake_catalog(monkeypatch):
    """Dates with their clear share; reflectance returns a plain clear scene."""
    shares: dict[str, float] = {}
    checked: list[str] = []
    monkeypatch.setattr(optico, "scenes_by_date", lambda catalog, area, d0, d1, *_: [(day, [day]) for day in sorted(shares, reverse=True)])

    def clear_share(items, area, grid, mask, *_):
        checked.append(items[0])
        return shares[items[0]]

    def reflectance(items, grid, *_):
        full = np.full(grid.shape, 0.2, "float32")
        return {"B02": full, "B03": full, "B04": full, "B08": full * 2, "SCL": np.full(grid.shape, 4)}

    monkeypatch.setattr(optico, "clear_share", clear_share)
    monkeypatch.setattr(optico, "reflectance", reflectance)
    return shares, checked


def test_the_newest_date_over_90_percent_wins(fake_catalog):
    shares, _ = fake_catalog
    shares.update({"2026-10-14": 0.85, "2026-10-09": 0.95, "2026-10-04": 1.0})
    chosen = optico.clearest_recent(SANTIAGO, date(2025, 10, 16), date(2026, 10, 15), catalog=object())
    assert chosen.date == "2026-10-09" and chosen.clear_share == 0.95


def test_older_dates_are_checked_only_if_a_batch_has_none(fake_catalog):
    shares, checked = fake_catalog
    days = [f"2026-{month:02d}-01" for month in range(1, 11)]
    shares.update({day: 0.5 for day in days})
    shares["2026-01-01"] = 1.0
    chosen = optico.clearest_recent(SANTIAGO, date(2025, 10, 16), date(2026, 10, 15), catalog=object())
    assert chosen.date == "2026-01-01"
    assert len(checked) == 10

    checked.clear()
    shares["2026-10-01"] = 0.9
    assert optico.clearest_recent(SANTIAGO, date(2025, 10, 16), date(2026, 10, 15), catalog=object()).date == "2026-10-01"
    assert len(checked) == optico.LOTE


def test_no_clear_scene_means_no_product(fake_catalog):
    shares, _ = fake_catalog
    shares.update({"2026-07-01": 0.4, "2026-07-11": 0.89})
    assert optico.clearest_recent(SANTIAGO, date(2026, 6, 1), date(2026, 7, 31), catalog=object()) is None
    assert optico.optical_products(SANTIAGO, date(2026, 6, 1), date(2026, 7, 31), catalog=object()) is None


def test_a_comparison_without_a_clear_scene_keeps_the_recent_one(fake_catalog, monkeypatch):
    real = optico.clearest_recent
    monkeypatch.setattr(optico, "clearest_recent", lambda area, d0, d1, catalog, *rest: None if d0.year == 2023 else real(area, d0, d1, catalog, *rest))
    fake_catalog[0].update({"2026-10-14": 1.0})
    image, ndvi = optico.optical_products(SANTIAGO, date(2025, 10, 16), date(2026, 10, 15), (date(2023, 8, 17), date(2023, 10, 15)), catalog=object())
    assert image.comparison is None and ndvi.data is None
    assert image.message == ndvi.message == optico.SIN_ESCENA_ANTERIOR
    assert (image.product, ndvi.product, image.data_date) == ("IMG", "NDVI", "2026-10-14")


def test_older_pages_are_asked_only_until_a_clear_date(monkeypatch):
    from datetime import timedelta

    days = [(date(2026, 10, 15) - timedelta(days=5 * k)).isoformat() for k in range(30)]
    shares = {day: 0.5 for day in days}
    shares[days[12]] = 0.95
    asked: list[date] = []

    def page(catalog, area, d0, d1, *_):
        asked.append(d1)
        return [(day, [day]) for day in days if d0.isoformat() <= day <= d1.isoformat()][:5]

    reads: list[str] = []
    monkeypatch.setattr(optico, "scenes_by_date", page)
    monkeypatch.setattr(optico, "clear_share", lambda items, area, grid, mask, *_: shares[items[0]])

    def reflectance(items, grid, *_):
        reads.append(items[0])
        full = np.full(grid.shape, 0.2, "float32")
        return {"B02": full, "B03": full, "B04": full, "B08": full * 2, "SCL": np.full(grid.shape, 4)}

    monkeypatch.setattr(optico, "reflectance", reflectance)
    chosen = optico.clearest_recent(SANTIAGO, date(2024, 1, 1), date(2026, 10, 15), catalog=object())
    assert chosen.date == days[12]
    # Three pages of five, each starting the day before the oldest date of the previous one.
    assert asked == [date(2026, 10, 15), date.fromisoformat(days[4]) - timedelta(days=1), date.fromisoformat(days[9]) - timedelta(days=1)]
    # The newest date's bands were read ahead; the clear one is read when chosen.
    assert reads == [days[0], days[12]]


def test_when_the_newest_date_is_clear_its_bands_are_read_once(fake_catalog, monkeypatch):
    shares, _ = fake_catalog
    shares.update({"2026-10-14": 0.99, "2026-10-09": 1.0})
    reads: list[str] = []
    real = optico.reflectance
    monkeypatch.setattr(optico, "reflectance", lambda items, grid, *rest: reads.append(items[0]) or real(items, grid, *rest))
    assert optico.clearest_recent(SANTIAGO, date(2025, 10, 16), date(2026, 10, 15), catalog=object()).date == "2026-10-14"
    assert reads == ["2026-10-14"]


def test_a_clear_scene_with_broken_bands_gives_way_to_the_next_date(monkeypatch):
    # Seen on 29-10-2026 (S2C, tile T19HCA): a good SCL, bands of 0–255 that the offset turns into 0, a black image.
    shares = {"2026-10-31": 0.3, "2026-10-29": 1.0, "2026-10-14": 0.95}
    monkeypatch.setattr(optico, "scenes_by_date", lambda catalog, area, d0, d1, *_: [(d, [d]) for d in sorted(shares, reverse=True) if d <= d1.isoformat()])
    monkeypatch.setattr(optico, "clear_share", lambda items, area, grid, mask, *_: shares[items[0]])

    def reflectance(items, grid, *_):
        value = 0.0 if items[0] == "2026-10-29" else 0.2
        full = np.full(grid.shape, value, "float32")
        return {"B02": full, "B03": full, "B04": full, "B08": full * 2, "SCL": np.full(grid.shape, 4)}

    monkeypatch.setattr(optico, "reflectance", reflectance)
    chosen = optico.clearest_recent(SANTIAGO, date(2026, 10, 1), date(2026, 11, 1), catalog=object())
    assert chosen.date == "2026-10-14" and chosen.red.max() == pytest.approx(0.2)


def test_reflectance_scale_comes_from_the_catalog_or_the_baseline():
    import pystac

    def item(baseline: str, raster: list | None) -> pystac.Item:
        extra = {"raster:bands": raster} if raster else {}
        from datetime import datetime

        found = pystac.Item("s", None, None, datetime=datetime(2026, 11, 13), properties={"s2:processing_baseline": baseline})
        found.add_asset("red", pystac.Asset("https://example.org/red.tif", extra_fields=extra))
        found.add_asset("B04", pystac.Asset("https://example.org/B04.tif"))
        return found

    # Earth Search gives scale and offset; Planetary Computer only the baseline. Both: (DN - 1000) / 10000.
    assert optico.scale_offset(item("05.13", [{"scale": 0.0001, "offset": -0.1}]), "red") == (0.0001, -0.1)
    assert optico.scale_offset(item("05.13", None), "B04") == (1e-4, -0.1)
    assert optico.scale_offset(item("03.01", None), "B04") == (1e-4, 0.0)


def test_a_backup_source_is_searched_and_named_on_the_layers(fake_catalog, monkeypatch):
    shares, _ = fake_catalog
    shares.update({"2026-11-13": 1.0})
    used: list[str] = []
    real = optico.clearest_recent
    monkeypatch.setattr(optico, "clearest_recent", lambda area, d0, d1, catalog, fuente: used.append(fuente.nombre) or real(area, d0, d1, catalog, fuente))
    backup = optico.FuenteS2("Earth Search", "https://earth-search.aws.element84.com/v1", "sentinel-2-c1-l2a",
                             {"B02": "blue", "B03": "green", "B04": "red", "B08": "nir", "SCL": "scl"})
    token = optico.FUENTE_S2.set(backup)
    try:
        image, ndvi = optico.optical_products(SANTIAGO, date(2026, 10, 16), date(2026, 11, 15), catalog=object())
    finally:
        optico.FUENTE_S2.reset(token)
    assert used == ["Earth Search"]
    assert image.source == ndvi.source == "Sentinel-2 L2A (Earth Search)"
    assert optico.optical_products(SANTIAGO, date(2026, 10, 16), date(2026, 11, 15), catalog=object())[0].source == "Sentinel-2 L2A"


def test_readable_bands_need_reflectance_where_the_scene_is_clear():
    clear = np.ones((2, 2), bool)
    zeros, nan, water_blue = np.zeros((2, 2)), np.full((2, 2), np.nan), np.full((2, 2), 0.02)
    assert not optico.readable(zeros, zeros, clear) and not optico.readable(nan, nan, clear)
    assert optico.readable(zeros, water_blue, clear)
    assert not optico.readable(water_blue, water_blue, np.zeros((2, 2), bool))
