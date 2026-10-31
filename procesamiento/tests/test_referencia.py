"""Against real Planetary Computer data: the package must give the report's figures (§8)."""

import time

import numpy as np
import pytest

from geoclick_proc.area import Area
from geoclick_proc.parametros import DEM
from geoclick_proc.stac import load_static, open_catalog

pytestmark = pytest.mark.red

PICHIQUILLAIPE = (-41.540799, -72.762291)


def test_pichiquillaipe_25_km2_elevation_is_0_to_184_m():
    area = Area.square(*PICHIQUILLAIPE, 2.5)
    grid = area.grid()
    started = time.monotonic()
    dem = load_static(open_catalog(), *DEM, area, grid).values
    elapsed = time.monotonic() - started
    print(f"DEM {grid.shape} en {elapsed:.1f} s")

    # Table 30: "Superficie analizada 26,5 km²" and "Elevación 0 a 184 m", over the notebook's grid.
    assert np.isfinite(dem).all()
    assert round(float(np.nanmin(dem))) == 0
    assert round(float(np.nanmax(dem))) == 184
    assert dem.size * 400 / 1e6 == pytest.approx(26.5, abs=0.15)
