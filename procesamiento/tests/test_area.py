import numpy as np
import pytest
from shapely.geometry import Polygon

from geoclick_proc.area import Area, utm_crs

# Reference places of §8.
PICHIQUILLAIPE = (-41.540799, -72.762291)
SAN_JOSE_DE_MAIPO = (-33.64, -70.35)


def test_the_utm_zone_follows_the_centre():
    assert Area.square(*PICHIQUILLAIPE, 2.5).crs == "EPSG:32718"
    assert Area.square(*SAN_JOSE_DE_MAIPO, 8).crs == "EPSG:32719"
    assert utm_crs((10.0, 45.0, 10.1, 45.1)) == "EPSG:32632"


def test_the_notebook_square_has_its_size():
    area = Area.square(*PICHIQUILLAIPE, 2.5)
    assert area.km2 == pytest.approx(25, rel=0.02)
    # resolver_ubicacion rounds the corners to 5 decimals.
    assert all(round(value, 5) == value for value in area.bbox)


def test_the_grid_is_20_m_in_utm_and_covers_the_bbox():
    area = Area.square(*PICHIQUILLAIPE, 2.5)
    grid = area.grid()
    assert str(grid.crs) == "EPSG:32718"
    assert grid.resolution.x == 20 and grid.resolution.y == -20
    # The lon/lat bbox seen in UTM is a bit larger than the square: the notebook's 26.5 km².
    assert grid.shape[0] * grid.shape[1] * 400 / 1e6 == pytest.approx(26.5, abs=0.15)


def test_the_mask_is_the_polygon_on_the_grid():
    square = Area.square(*PICHIQUILLAIPE, 2.5)
    grid = square.grid()
    full = square.mask(grid)
    assert full.sum() * 400 / 1e6 == pytest.approx(square.km2, rel=0.02)

    # Half of the square, cut along its diagonal.
    x0, y0, x1, y1 = square.bbox
    triangle = Area(Polygon([(x0, y0), (x1, y0), (x1, y1), (x0, y0)]))
    half = triangle.mask(grid)
    assert half.sum() / full.sum() == pytest.approx(0.5, abs=0.02)
    assert not (half & ~full).any()
    assert half.dtype == np.bool_


def test_only_a_valid_polygon_is_an_area():
    ring = [[-70.64, -33.43], [-70.62, -33.43], [-70.62, -33.4466], [-70.64, -33.4466], [-70.64, -33.43]]
    assert Area.from_geojson({"type": "Polygon", "coordinates": [ring]}).km2 == pytest.approx(3.4, abs=0.1)
    with pytest.raises(ValueError):
        Area.from_geojson({"type": "Point", "coordinates": [-70.6, -33.4]})
    bowtie = [[-70.64, -33.43], [-70.62, -33.4466], [-70.62, -33.43], [-70.64, -33.4466], [-70.64, -33.43]]
    with pytest.raises(ValueError):
        Area.from_geojson({"type": "Polygon", "coordinates": [bowtie]})
