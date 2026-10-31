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
    monkeypatch.setattr(optico, "scenes_by_date", lambda catalog, area, d0, d1: [(day, [day]) for day in sorted(shares, reverse=True)])

    def clear_share(items, area, grid, mask):
        checked.append(items[0])
        return shares[items[0]]

    def reflectance(items, grid):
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
    monkeypatch.setattr(optico, "clearest_recent", lambda area, d0, d1, catalog: None if d0.year == 2023 else real(area, d0, d1, catalog))
    fake_catalog[0].update({"2026-10-14": 1.0})
    image, ndvi = optico.optical_products(SANTIAGO, date(2025, 10, 16), date(2026, 10, 15), (date(2023, 8, 17), date(2023, 10, 15)), catalog=object())
    assert image.comparison is None and ndvi.data is None
    assert image.message == ndvi.message == optico.SIN_ESCENA_ANTERIOR
    assert (image.product, ndvi.product, image.data_date) == ("IMG", "NDVI", "2026-10-14")
