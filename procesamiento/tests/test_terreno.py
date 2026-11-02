import re
from pathlib import Path

import numpy as np
import pytest
from rasterio.io import MemoryFile

from geoclick_proc import leyendas
from geoclick_proc.area import Area
from geoclick_proc.salidas import geotiff, layer_png, png, ramp
from geoclick_proc.terreno import cover_summary, slope_class, slope_degrees, terrain_summary

LEGENDS_TS = Path(__file__).resolve().parents[2] / "web" / "src" / "domain" / "legends.ts"


def test_slope_of_a_plane():
    # Rising 20 m every 20 m cell eastwards: 45°.
    dem = np.tile(np.arange(10, dtype="float32") * 20, (10, 1))
    assert slope_degrees(dem) == pytest.approx(np.full((10, 10), 45.0), abs=1e-4)
    assert slope_degrees(np.zeros((5, 5), "float32")).max() == 0


def blocks(*values: float) -> np.ndarray:
    """2 × 2 blocks of 25 × 25 cells: each block is 0.25 km² at 20 m."""
    a, b, c, d = values
    return np.block([[np.full((25, 25), a), np.full((25, 25), b)], [np.full((25, 25), c), np.full((25, 25), d)]]).astype("float32")


def test_terrain_summary_uses_the_notebook_classes():
    summary = terrain_summary(blocks(0, 10, 20, 30), blocks(0, 5, 24.9, 40))
    assert summary["areaKm2"] == 1.0
    assert summary["elevationM"] == {"min": 0, "median": 15, "max": 30}
    # [0, 5) / [5, 15) / [15, 25) / [25, 35) / 35 and over: one block in each but 25–35°.
    assert [c["km2"] for c in summary["slopeClasses"]] == [0.25, 0.25, 0.25, 0.0, 0.25]
    assert summary["steepKm2"] == 0.25
    assert summary["slopeMedianDeg"] == pytest.approx(15.0, abs=0.1)


def test_the_mask_restricts_every_figure():
    mask = blocks(1, 1, 1, 0).astype(bool)
    summary = terrain_summary(blocks(0, 10, 20, 3000), np.zeros((50, 50), "float32"), mask)
    assert summary["elevationM"]["max"] == 20 and summary["areaKm2"] == 0.75
    cover = blocks(10, 10, 80, 30).astype("int16")
    assert cover_summary(cover, mask)["classes"] == [{"code": 10, "km2": 0.5}, {"code": 80, "km2": 0.25}]
    # 0 (no data) is not a class.
    assert cover_summary(blocks(10, 0, 0, 0).astype("int16"))["classes"] == [{"code": 10, "km2": 0.25}]


def test_slope_classes_for_the_layer():
    classes = slope_class(np.array([0, 4.9, 5, 14.9, 15, 25, 35, 60, np.nan], "float32"))
    assert classes[:-1].tolist() == [0, 0, 1, 1, 2, 3, 4, 4]
    assert np.isnan(classes[-1])


def test_the_colours_are_the_frontends():
    source = LEGENDS_TS.read_text(encoding="utf-8")

    def array(name: str) -> tuple[str, ...]:
        return tuple(re.findall(r"#[0-9a-f]{6}", re.search(rf"const {name} = \[(.*?)\]", source, re.S).group(1)))

    assert array("VIRIDIS") == leyendas.VIRIDIS
    assert array("BRBG") == leyendas.BRBG
    cover = re.search(r"COVER_CLASSES = \[(.*?)\n\]", source, re.S).group(1)
    assert {int(v): c for v, c in re.findall(r"value: (\d+), label: '[^']*', color: '(#[0-9a-f]{6})'", cover)} == leyendas.COBERTURA
    slope = re.search(r"SLOPE_CLASSES = \[(.*?)\n\]", source, re.S).group(1)
    assert tuple(re.findall(r"color: '(#[0-9a-f]{6})'", slope)) == leyendas.PENDIENTE
    assert tuple(re.findall(r"label: '([^']*)'", slope)) == leyendas.PENDIENTE_ETIQUETAS
    assert re.search(r"SLOPE_BREAKS_DEG = \[([^\]]*)\]", source).group(1).replace(" ", "") == ",".join(map(str, leyendas.PENDIENTE_CORTES))
    floods = re.search(r"inundaciones: \{(.*?)\n  \},", source, re.S).group(1)
    assert {int(v): c for v, c in re.findall(r"value: (\d+), label: '[^']*', color: '(#[0-9a-f]{6})'", floods)} == leyendas.INUNDACIONES
    hydro = re.search(r"hidrografia: \{(.*?)\n  \},", source, re.S).group(1)
    assert {int(v): c for v, c in re.findall(r"value: (\d+), label: '[^']*', color: '(#[0-9a-f]{6})'", hydro)} == leyendas.HIDROGRAFIA
    assert {int(v): label for v, label in re.findall(r"value: (\d+), label: '([^']*)'", hydro)} == leyendas.HIDROGRAFIA_ETIQUETAS
    assert re.search(r"cicatrices: \{.*?color: '(#[0-9a-f]{6})'", source).group(1) == leyendas.CICATRICES
    assert re.search(r"quemas: \{.*?color: '(#[0-9a-f]{6})'", source).group(1) == leyendas.QUEMAS


def test_ramp_matches_rampColor():
    # rampColor(VIRIDIS, 0 / 0.5 / 1) in legends.ts.
    assert ramp(leyendas.VIRIDIS, np.array([0.0, 0.5, 1.0])).tolist() == [[68, 1, 84], [33, 145, 140], [253, 231, 37]]


def test_a_layer_png_is_in_lon_lat_and_clear_outside_the_polygon():
    area = Area.square(-41.540799, -72.762291, 2.5)
    grid = area.grid()
    values = np.ones(grid.shape, "float32")
    data, bounds = layer_png(values, grid, area, lambda v: np.full(v.shape + (4,), 255, "uint8"))
    (south, west), (north, east) = bounds
    x0, y0, x1, y1 = area.bbox
    assert south <= y0 and north >= y1 and west <= x0 and east >= x1
    with MemoryFile(data) as memory, memory.open() as image:
        assert image.driver == "PNG" and image.count == 4
        alpha = image.read(4)
    # The square fills most of its own bounds; the margin the reprojection adds stays clear.
    assert 0.85 < (alpha == 255).mean() < 1.0


def test_png_and_geotiff_round_trip():
    rgba = np.zeros((3, 4, 4), "uint8")
    rgba[..., 3] = 255
    with MemoryFile(png(rgba)) as memory, memory.open() as image:
        assert (image.width, image.height) == (4, 3)

    area = Area.square(-33.64, -70.35, 1)
    grid = area.grid()
    values = np.arange(grid.shape[0] * grid.shape[1], dtype="float32").reshape(grid.shape)
    with MemoryFile(geotiff(values, grid)) as memory, memory.open() as tiff:
        assert tiff.crs.to_epsg() == 32719
        assert tiff.compression.value == "DEFLATE"
        assert tiff.read(1).tolist() == values.tolist()
    # Several bands, each with its name: the season intervals of ALUV and INCEN.
    stack = np.stack([values, values * 2]).astype("float32")
    with MemoryFile(geotiff(stack, grid, descriptions=["2019–2020", "2020–2021"])) as memory, memory.open() as tiff:
        assert tiff.count == 2 and tiff.descriptions == ("2019–2020", "2020–2021")
