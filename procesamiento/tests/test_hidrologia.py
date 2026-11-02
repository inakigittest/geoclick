import numpy as np
import pytest

from geoclick_proc.base_hidrologica import river_mask, separate_sea
from geoclick_proc.hidrologia import accumulate, fill_depressions, flow_directions, height_above_drainage, hydrology, resolve_flats


def valley(rows: int = 9, cols: int = 9) -> np.ndarray:
    """A V-shaped valley draining south: walls rise east and west of the middle column."""
    r, c = np.mgrid[0:rows, 0:cols]
    return (abs(c - cols // 2) * 10 + (rows - r) * 1.0).astype("float64")


def test_a_pit_is_filled_to_its_spill_level():
    dem = np.full((5, 5), 10.0)
    dem[2, 2] = 1.0
    dem[0, 2] = 5.0  # the spill point on the edge
    filled = fill_depressions(dem)
    assert filled[2, 2] == 10.0
    assert filled[0, 2] == 5.0


def test_the_valley_collects_everything_at_its_mouth():
    z = valley()
    receiver = flow_directions(z, 20)
    cells = accumulate(receiver, z)
    # The middle column's lowest interior cell gathers its own column and both walls above it.
    assert cells[-1, 4] == cells.max()
    assert cells[0, 0] == 1
    # Walls flow towards the middle column: from (2, 1), 10 m down over 20 m east beats the diagonals.
    assert receiver[2 * 9 + 1] == 2 * 9 + 2


def test_a_flat_drains_to_its_outlet_and_the_edge_counts_as_one():
    z = np.full((6, 6), 5.0)
    z[0, :] = z[-1, :] = z[:, 0] = 9.0
    z[:, -1] = 9.0
    z[3, -1] = 5.0  # an opening in the east edge, at the flat's height
    resolved = resolve_flats(z)
    interior = resolved[1:-1, 1:-1]
    # Strictly tilted towards the opening: every flat cell now has a lower neighbour.
    receiver = flow_directions(resolved, 20)
    assert all(receiver[r * 6 + c] >= 0 for r in range(1, 5) for c in range(1, 5))
    assert np.all(interior >= 5.0) and np.all(interior - 5.0 < 1e-3)


def test_hand_follows_the_flow_and_skips_the_grid_edge():
    z = valley()
    receiver = flow_directions(z, 20)
    drainage = np.zeros(z.shape, bool)
    drainage[1:-1, 4] = True
    hand = height_above_drainage(receiver, z, drainage)
    assert hand[4, 4] == 0
    assert hand[4, 2] == pytest.approx(z[4, 2] - z[hand_target_row(receiver, 4, 2), 4], abs=1e-9)
    assert np.isnan(hand[0, 0]) and np.isnan(hand[-1, 4])


def hand_target_row(receiver: np.ndarray, r: int, c: int) -> int:
    k = r * 9 + c
    while k % 9 != 4:
        k = receiver[k]
    return k // 9


def test_hydrology_gives_contributing_area_upstream_slope_and_hand():
    z = valley()
    drainage = np.zeros(z.shape, bool)
    drainage[1:-1, 4] = True
    slope = np.full(z.shape, 12.0, "float32")
    area_km2, upstream, hand = hydrology(z, drainage, slope, 20)
    assert area_km2.max() == pytest.approx(accumulate(flow_directions(resolve_flats(fill_depressions(z)), 20), z).max() * 400 / 1e6)
    assert np.allclose(upstream, 12.0)
    assert np.nanmin(hand) == 0


def test_the_sea_is_large_low_water_along_the_edge_and_a_pond_is_not_a_river():
    water = np.zeros((400, 400), int)
    dem = np.full(water.shape, 50.0)
    water[:, :200] = 1
    dem[:, :200] = 0.0  # 8 km of edge, 32 km² at sea level
    water[100:105, 300:305] = 1  # a 25-cell pond
    sea = separate_sea(water, dem)
    assert sea[:, :180].all() and not sea[:, 250:].any()
    assert not river_mask(np.where(sea, 0, water)).any()
    assert river_mask(np.where(sea, 0, water), min_pixels=20).sum() == 25


def test_the_hydrography_paints_as_the_notebook_network_then_water_rivers_and_sea():
    from types import SimpleNamespace

    from geoclick_proc.base_hidrologica import hydrography_classes, hydrography_summary

    shape = (4, 4)
    base = SimpleNamespace(
        dem=np.zeros(shape), area_km2=np.full(shape, 0.05), water=np.zeros(shape, int),
        river=np.zeros(shape, bool), sea=np.zeros(shape, bool),
    )
    base.area_km2[:, 1] = 2.0  # a ravine down the second column
    base.water[0, :] = 1  # water seen once along the top row…
    base.river[0, 2] = True  # …part of it a river
    base.sea[3, 3] = True
    classes = hydrography_classes(base)
    assert classes[:, 1].tolist() == [2, 3, 3, 3]
    assert classes[0].tolist() == [2, 2, 1, 2] and classes[3, 3] == 4 and classes[2, 2] == 0
    summary = hydrography_summary(base, np.ones(shape, bool))
    # 20 m cells: four ravine cells are 80 m; four water cells, 0,0016 km².
    assert summary == {"waterKm2": 0.002, "riverKm2": 0.0, "seaKm2": 0.0, "networkKm": 0.08}
