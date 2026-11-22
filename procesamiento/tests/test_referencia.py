"""Against real Planetary Computer data: the package must give the report's figures (§8)."""

import time

import numpy as np
import pytest
from shapely.geometry import Polygon

from geoclick_proc.area import Area
from geoclick_proc.parametros import DEM
from geoclick_proc.stac import load_static, open_catalog
from geoclick_proc.terreno import cover_summary, load_terrain, terrain_products, terrain_summary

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


# --- the terrain tables of the three reports (section 1, "Terreno") ------------------------

SLOPE_LABELS = ("0–5°", "5–15°", "15–25°", "25–35°", "Más de 35°")


def tables(area: Area) -> tuple[dict, dict]:
    terreno = load_terrain(area)
    summary = terrain_summary(terreno.dem, terreno.slope)
    cover = {row["code"]: row["km2"] for row in cover_summary(terreno.cover)["classes"]}
    return summary, cover


@pytest.mark.parametrize(
    ("radius_km", "report"),
    [
        (
            2.5,
            {"area": 26.522, "max": 184.2, "steep": 0.331, "slopes": (20.014, 4.813, 1.365, 0.317, 0.014),
             "cover": {80: 17.37, 10: 7.084, 30: 1.931, 50: 0.082, 60: 0.029, 90: 0.023, 20: 0.002}},
        ),
        (
            4.5,
            {"area": 85.933, "max": 640.8, "steep": 3.086, "slopes": (57.266, 18.615, 6.966, 2.364, 0.722),
             "cover": {80: 48.34, 10: 31.916, 30: 5.369, 50: 0.209, 60: 0.068, 90: 0.024, 40: 0.003, 20: 0.003}},
        ),
    ],
    ids=["25 km²", "81 km²"],
)
def test_pichiquillaipe_terrain_is_the_reports(radius_km, report):
    """reporte_Pichiquillaipe_25_km2.pdf and _81_km2.pdf: same area, so the same figures to the metre."""
    summary, cover = tables(Area.square(*PICHIQUILLAIPE, radius_km))
    assert summary["areaKm2"] == report["area"]
    assert summary["elevationM"] == {"min": 0, "median": 0, "max": report["max"]}
    assert summary["slopeMedianDeg"] == 0
    assert summary["steepKm2"] == report["steep"]
    assert tuple(row["km2"] for row in summary["slopeClasses"]) == report["slopes"]
    assert {code: km2 for code, km2 in cover.items() if km2 > 0} == report["cover"]


def test_san_jose_de_maipo_terrain_is_the_reports():
    """reporte_San_José_de_Maipo-2.pdf prints its bbox with 4 decimals: (-70.4386, -33.7141, -70.2654,
    -33.5699). Its size is the notebook's square of radius 8 km, and rounding pins the centre to within
    0.00003° of (-33.642, -70.352). That square gives the report's table to the metre."""
    area = Area.square(-33.642, -70.352, 8)
    assert tuple(round(value, 4) for value in area.bbox) == (-70.4386, -33.7141, -70.2654, -33.5699)
    summary, cover = tables(area)
    assert summary["areaKm2"] == 264.062
    assert summary["elevationM"] == {"min": 802.5, "median": 1683.1, "max": 2837.8}
    assert summary["slopeMedianDeg"] == 26.7
    assert summary["steepKm2"] == 147.816
    assert tuple(row["km2"] for row in summary["slopeClasses"]) == (9.792, 34.02, 72.434, 102.662, 45.154)
    assert cover == {30: 110.373, 20: 102.876, 60: 28.34, 10: 19.732, 50: 1.57, 80: 0.808, 40: 0.363}


def test_a_drawn_polygon_gives_both_products_clipped_to_it():
    """Part of the San José de Maipo valley, drawn as a pentagon: the product as the worker will store it."""
    area = Area(Polygon([(-70.38, -33.62), (-70.33, -33.61), (-70.31, -33.65), (-70.35, -33.67), (-70.39, -33.65)]))
    dem, cover = terrain_products(load_terrain(area))
    assert (dem.product, dem.task, dem.source, dem.resolution_m, dem.data_date) == ("DEM", "terrain", "Copernicus DEM GLO-30", 30, "2021-04-22")
    assert (cover.product, cover.source, cover.data_date) == ("COB", "ESA WorldCover v200", "2021-12-31")
    # Figures over the polygon, not its bounding box.
    assert dem.data["areaKm2"] == pytest.approx(area.km2, rel=0.01)
    assert sum(row["km2"] for row in cover.data["classes"]) == pytest.approx(area.km2, rel=0.01)
    assert [layer.id for layer in dem.layers] == ["elevacion", "pendiente"]
    assert dem.layers[0].range == [dem.data["elevationM"]["min"], dem.data["elevationM"]["max"]]
    assert cover.layers[0].classes == [row["code"] for row in cover.data["classes"]]
    assert set(dem.files) == {"elevacion.tif", "pendiente.tif"} and set(cover.files) == {"cobertura.tif"}
    # Small enough to serve as map layers (the report expected about 0.7 MB per layer at 81 km²).
    assert all(len(layer.png) < 500_000 for layer in dem.layers + cover.layers)


# --- recent image and NDVI (step 4.2) ----------------------------------------------------------


def test_santiago_gets_its_newest_clear_scene():
    from datetime import date

    from geoclick_proc.optico import DESPEJE_MINIMO, clearest_recent, optical_products

    area = Area(Polygon([(-70.64, -33.43), (-70.62, -33.43), (-70.62, -33.4466), (-70.64, -33.4466)]))
    scene = clearest_recent(area, date(2025, 10, 16), date(2026, 10, 15))
    assert scene is not None and scene.clear_share >= DESPEJE_MINIMO
    assert "2025-10-16" <= scene.date <= "2026-10-15"
    image, ndvi = optical_products(area, date(2025, 10, 16), date(2026, 10, 15))
    assert (image.source, image.resolution_m, image.data_date) == ("Sentinel-2 L2A", 10, scene.date)
    assert [layer.legend for layer in image.layers + ndvi.layers] == ["color_real", "ndvi"]
    assert set(image.files) == {"color_real.tif"} and set(ndvi.files) == {"ndvi.tif"}


def test_earth_search_as_backup_gives_planetary_computers_scene():
    """Step 9.3: the same date and the same reflectance from a backup STAC catalog with other asset names."""
    from datetime import date

    from geoclick_proc.optico import FUENTE_S2, PLANETARY, FuenteS2, clearest_recent, optical_products

    area = Area(Polygon([(-70.64, -33.43), (-70.62, -33.43), (-70.62, -33.4466), (-70.64, -33.4466)]))
    earth = FuenteS2("Earth Search", "https://earth-search.aws.element84.com/v1", "sentinel-2-c1-l2a",
                     {"B02": "blue", "B03": "green", "B04": "red", "B08": "nir", "SCL": "scl"})
    window = (date(2026, 10, 1), date(2026, 11, 20))
    pc, es = clearest_recent(area, *window, fuente=PLANETARY), clearest_recent(area, *window, fuente=earth)
    assert pc.date == es.date
    both = pc.clear & es.clear
    assert np.abs(pc.red[both] - es.red[both]).mean() < 0.02 and np.abs(pc.nir[both] - es.nir[both]).mean() < 0.02
    token = FUENTE_S2.set(earth)
    try:
        image, _ = optical_products(area, *window)
    finally:
        FUENTE_S2.reset(token)
    assert (image.source, image.data_date) == ("Sentinel-2 L2A (Earth Search)", es.date)


def test_the_maipo_valley_compared_with_2023():
    from datetime import date

    from geoclick_proc.optico import optical_products

    area = Area(Polygon([(-70.38, -33.62), (-70.33, -33.61), (-70.31, -33.65), (-70.35, -33.67), (-70.39, -33.65)]))
    image, ndvi = optical_products(area, date(2025, 10, 16), date(2026, 10, 15), (date(2023, 8, 17), date(2023, 10, 15)))
    assert "2023-08-17" <= image.comparison["dataDate"] <= "2023-10-15"
    assert [layer.id for layer in ndvi.comparison["layers"]] == ["ndvi_anterior"]
    change = ndvi.data
    assert change["kind"] == "comparacion_ndvi" and change["before"]["date"] == image.comparison["dataDate"]
    # Mountain scrub and the town: a plausible mean NDVI, and most of the polygon compared.
    assert 0.2 < change["after"]["mean"] < 0.7 and change["areaKm2"] > 0.8 * area.km2


# --- climate (step 4.3): the reports' 1991–2020 normals at the notebook's centre point -----------


def test_the_climate_normals_are_the_reports():
    """Pichiquillaipe: 3,277 mm and 10.7 °C a year. Only one place: Open-Meteo's free tier weighs each
    request by its days and variables, and two 30-year requests in one minute exceed its limit. San José
    de Maipo's 686 mm was checked the same way on 31-10-2026 (contexto/04-procesamiento/objetivo.md)."""
    from datetime import date

    from geoclick_proc.clima import daily_series

    # Thirty years of daily data take longer than the fast query's 8 s.
    serie = daily_series(Area.square(*PICHIQUILLAIPE, 2.5), date(1991, 1, 1), date(2020, 12, 31), timeout_s=60)
    assert serie.source == "ERA5/ERA5-Land vía Open-Meteo"
    years: dict[str, list[float]] = {}
    for day, value in zip(serie.days, serie.precip_mm, strict=True):
        if value is not None:
            years.setdefault(day[:4], []).append(value)
    # The notebook's normal: mean of the yearly totals of years with 360 days or more.
    annual = [sum(values) for values in years.values() if len(values) >= 360]
    assert round(sum(annual) / len(annual)) == 3277
    temps = [value for value in serie.temp_mean_c if value is not None]
    assert round(sum(temps) / len(temps), 1) == 10.7


def test_the_climate_of_a_period_as_the_frontend_reads_it():
    from datetime import date

    from geoclick_proc.clima import climate_products

    temp, precip = climate_products(Area.square(*PICHIQUILLAIPE, 2.5), date(2025, 1, 1), date(2025, 12, 31))
    assert precip.source == "ERA5/ERA5-Land vía Open-Meteo"
    assert [m["month"] for m in precip.data["months"]] == [f"2025-{month:02d}" for month in range(1, 13)]
    # The rainiest point of the three: about 2,000 to 4,500 mm a year.
    assert 2000 < sum(m["value"] for m in precip.data["months"]) < 4500
    assert all(-5 < m["value"] < 25 for m in temp.data["months"])
    assert precip.data_date == "2025-12-31"


# --- the hydrological base (step 5.1): the reports' terrain table and pysheds' HAND coverage --------


@pytest.mark.parametrize(
    ("area", "report", "hand_share"),
    [
        (Area.square(*PICHIQUILLAIPE, 2.5), {"aguaKm2": 17.353, "riosKm2": 0.566, "marKm2": 16.64, "quebradasKm": 49.16, "urbanoKm2": 0.082}, 0.249),
        (Area.square(*PICHIQUILLAIPE, 4.5), {"aguaKm2": 48.371, "riosKm2": 0.564, "marKm2": 47.411, "quebradasKm": 278.46, "urbanoKm2": 0.209}, 0.213),
        (Area.square(-33.642, -70.352, 8), {"aguaKm2": 1.47, "riosKm2": 0.976, "marKm2": 0.0, "quebradasKm": 458.06, "urbanoKm2": 1.57}, 0.818),
    ],
    ids=["Pichiquillaipe 25", "Pichiquillaipe 81", "San José de Maipo"],
)
def test_the_hydrological_base_is_the_reports(area, report, hand_share):
    """Water, rivers, sea, ravine length and built-up area as in the reports (pysheds there). The share of
    cells with a flow-based HAND is pysheds' too (checked cell by cell on 31-10-2026)."""
    from geoclick_proc.base_hidrologica import load_base
    from geoclick_proc.hidrologia import flow_directions, height_above_drainage, resolve_flats, fill_depressions

    base = load_base(area)
    assert base.summary() == report
    z = np.where(np.isfinite(base.dem), base.dem, np.nanmin(base.dem))
    resolved = resolve_flats(fill_depressions(z))
    flow_hand = height_above_drainage(flow_directions(resolved, 20), resolved, base.river)
    assert round(float(np.isfinite(flow_hand).mean()), 3) == hand_share
    # After the notebook's fallback (nearest river cell) every cell has a HAND.
    assert np.isfinite(base.hand).all()


# --- floods (step 5.3): the reports' radar scan and events, 2019-01-01 to 2026-10-15 ---------------

PERIODO = ("2019-01-01", "2026-10-15")


@pytest.mark.parametrize(
    ("area", "passes", "events", "top"),
    [
        # Table "Inundaciones": one event; the scan's largest date (0.26 km² of anomalous water at 100 m).
        (Area.square(*PICHIQUILLAIPE, 4.5), 316, [{"date": "2026-05-29", "km2": 0.315, "heightAboveRiverM": 4.21}], ("2026-05-29", 0.26, 6.378, 35.135, False)),
        # None: the same date darkens high ground too and is suspected of snow.
        (Area.square(*PICHIQUILLAIPE, 2.5), 316, [], ("2026-05-29", 0.1, 9.583, 17.241, True)),
        (Area.square(-33.642, -70.352, 8), 347, [], None),
    ],
    ids=["Pichiquillaipe 81", "Pichiquillaipe 25", "San José de Maipo"],
)
def test_the_floods_are_the_reports(area, passes, events, top):
    """Over the whole grid, as the notebook: the same passes, scan and events as the three reports."""
    from datetime import date

    from geoclick_proc.base_hidrologica import load_base
    from geoclick_proc.inundaciones import flood_analysis, flood_events

    base = load_base(area)
    result = flood_analysis(base, *map(date.fromisoformat, PERIODO))
    assert (result.orbit is not None, len(result.dates), result.failed_dates) == (True, passes, [])
    assert flood_events(result, base) == events
    largest = max(result.scan, key=lambda r: r["aguaAnomalaKm2"])
    if top is None:
        assert largest["aguaAnomalaKm2"] == 0
    else:
        assert (largest["fecha"].isoformat(), round(largest["aguaAnomalaKm2"], 2), round(largest["altoOscurecidoPct"], 3),
                round(largest["llanuraOscurecidaPct"], 3), largest["sospechaNieve"]) == top


def test_the_floods_product_over_the_polygon():
    """INUND as the worker stores it, over Pichiquillaipe's 81 km² square."""
    from datetime import date

    from geoclick_proc.inundaciones import flood_products

    [flood] = flood_products(Area.square(*PICHIQUILLAIPE, 4.5), *map(date.fromisoformat, PERIODO))
    assert (flood.product, flood.task, flood.resolution_m, flood.message) == ("INUND", "radarHistory", 20, None)
    assert flood.data["kind"] == "inundaciones" and flood.data["radarPasses"] == 316
    assert [e["date"] for e in flood.data["events"]] == ["2026-05-29"]
    assert flood.data["events"][0]["km2"] == pytest.approx(0.315, abs=0.01)
    assert flood.data_date <= "2026-10-15"
    [layer] = flood.layers
    assert (layer.legend, layer.classes) == ("inundaciones", [1])
    assert set(flood.files) == {"inundaciones.tif", "escaneo_radar.csv"}
    assert len(flood.files["escaneo_radar.csv"].decode("utf-8-sig").splitlines()) == 317


# --- debris flows and burns (step 5.4): the reports' dry-season tables, 2019–2026 --------------------

TEMPORADAS_PICHIQUILLAIPE = [
    (2019, "2019-01-26", "2019-03-27"), (2020, "2020-01-01", "2020-03-29"), (2021, "2021-02-04", "2021-03-21"),
    (2022, "2022-01-10", "2022-02-22"), (2023, "2023-01-28", "2023-03-04"), (2024, "2024-01-30", "2024-02-19"),
    (2025, "2025-01-29", "2025-03-25"), (2026, "2026-01-02", "2026-03-10"),
]


def seasons_of(area: Area):
    from datetime import date

    from geoclick_proc.base_hidrologica import load_base
    from geoclick_proc.temporadas import season_analysis

    base = load_base(area)
    return base, season_analysis(base, *map(date.fromisoformat, PERIODO))


@pytest.mark.parametrize(
    ("radius_km", "scars", "burns", "totals", "details"),
    [
        (2.5, [(0, 0), (0.16, 1), (16.88, 21), (0.2, 1), (0.64, 3), (0.32, 1), (0.36, 2)], [0, 0, 5.28, 0, 1.24, 0, 0], (18.52, 6.52),
         [(2021, 5.28, 0.199, (10, 97), 24.9, 5.7), (2023, 1.24, 0.047, (30, 77), 4.2, 1.8)]),
        (4.5, [(2.84, 9), (1.64, 7), (120.52, 125), (2.36, 7), (7.76, 32), (0.72, 3), (2.08, 7)], [0, 0, 59.08, 5.84, 3.88, 1.16, 1.68], (135.92, 71.64),
         [(2021, 59.08, 0.688, (10, 100), 357.4, 29.9), (2022, 5.84, 0.068, (10, 100), 144.9, 5.2), (2023, 3.88, 0.045, (10, 74), 145.7, 3.2),
          (2024, 1.16, 0.013, (10, 83), 108.4, 7.4), (2025, 1.68, 0.02, (10, 100), 119.1, 8.6)]),
    ],
    ids=["25 km²", "81 km²"],
)
def test_pichiquillaipe_scars_and_burns_are_the_reports(radius_km, scars, burns, totals, details):
    """Tables "Aluviones e incendios por temporada" and "Incendios detectados por satélite": the same scenes,
    hectares, patches, cover (bosque 10, pastizal 30), elevation and slope; totals 18.5/6.5 and 135.9/71.6 ha."""
    from geoclick_proc.temporadas import burn_details, hectares, union

    base, result = seasons_of(Area.square(*PICHIQUILLAIPE, radius_km))
    assert [(c.year, c.days[0].isoformat(), c.days[-1].isoformat()) for c in result.composites] == TEMPORADAS_PICHIQUILLAIPE
    assert all(len(c.days) == 5 for c in result.composites)
    assert [(i.start, i.end) for i in result.intervals] == [(y, y + 1) for y in range(2019, 2026)]
    assert [(hectares(i.scars), i.scar_patches) for i in result.intervals] == scars
    assert [hectares(i.burns) for i in result.intervals] == burns
    shape = base.dem.shape
    assert (hectares(union([i.scars for i in result.intervals], shape)), hectares(union([i.burns for i in result.intervals], shape))) == totals
    rows = burn_details(base, result, np.ones(shape, bool))
    assert [(r["from"], r["ha"], r["areaPct"], (r["cover"]["code"], r["cover"]["pct"]), r["elevationMedianM"], r["slopeMedianDeg"]) for r in rows] == details


def test_san_jose_de_maipo_seasons_and_the_scars_the_rules_kept():
    """reporte_San_José_de_Maipo-2.pdf came from an earlier notebook: the same composites, and its scar table is
    reproduced to the patch without the known-water and NDWI exclusions the notebook added later (checked on
    01-11-2026). With today's rules the first two intervals, which have no water, match it."""
    from geoclick_proc.temporadas import hectares

    _, result = seasons_of(Area.square(-33.642, -70.352, 8))
    assert [(c.year, c.days[0].isoformat(), c.days[-1].isoformat()) for c in result.composites] == [
        (2019, "2019-02-18", "2019-03-25"), (2020, "2020-02-03", "2020-03-24"), (2021, "2021-01-13", "2021-03-24"),
        (2022, "2022-03-01", "2022-03-26"), (2023, "2023-02-14", "2023-03-16"), (2024, "2024-01-30", "2024-03-30"),
        (2025, "2025-01-02", "2025-03-17"), (2026, "2026-01-29", "2026-03-30"),
    ]
    assert [(hectares(i.scars), i.scar_patches) for i in result.intervals[:2]] == [(19.2, 35), (0.2, 1)]


def test_the_season_products_over_the_polygon():
    """ALUV and INCEN as the worker stores them, over Pichiquillaipe's 25 km² square."""
    from datetime import date

    from geoclick_proc.temporadas import season_products

    aluv, incen = season_products(Area.square(*PICHIQUILLAIPE, 2.5), *map(date.fromisoformat, PERIODO))
    assert (aluv.product, incen.product, aluv.task, aluv.resolution_m, aluv.data_date) == ("ALUV", "INCEN", "opticalSeasons", 20, "2026-03-10")
    assert [(s["from"], s["to"]) for s in aluv.data["seasons"]] == [(s["from"], s["to"]) for s in incen.data["seasons"]] == [(y, y + 1) for y in range(2019, 2026)]
    assert aluv.data["kind"] == incen.data["kind"] == "temporadas"
    # Over the polygon: the grid's margin outside the square (and part of a burn there) is left out.
    assert 17 < aluv.data["totalHa"] <= 18.52 and 5 < incen.data["totalHa"] <= 6.52
    assert [layer.legend for layer in aluv.layers + incen.layers] == ["cicatrices", "quemas"]
    assert set(aluv.files) == {"cicatrices.tif"} and set(incen.files) == {"quemas.tif"}
    assert [b["from"] for b in incen.data["burns"]] == [2021, 2023]


# --- climate history (step 5.5): the reports' precipitation and temperature summaries ---------------


def test_pichiquillaipe_climate_history_is_the_reports():
    """Both Pichiquillaipe reports: record 1981 to 15-10-2026, 45 complete years, and every figure of their
    precipitation and temperature summaries and return-period table."""
    from datetime import date

    from geoclick_proc.clima_historico import history_products

    [product] = history_products(Area.square(*PICHIQUILLAIPE, 2.5), date(2026, 10, 15))
    d = product.data
    assert product.source == "ERA5/ERA5-Land vía Open-Meteo"
    assert d["record"]["completeYears"] == 45 and d["normalLabel"] == "normal 1991–2020"
    assert (d["normalAnnualMm"], d["medianAnnualMm"], d["rainDaysPerYear"]) == (3277, 3238, 203)
    assert (d["wettestYear"], d["driestYear"]) == ({"year": 2002, "mm": 4134}, {"year": 1998, "mm": 2132})
    assert d["maxDaily"] == {"mm": 132.9, "date": "1990-04-08", "returnYears": 26}
    assert (d["annualTrendMmPerDecade"], d["trendPValue"]) == (-107.1, 0.03)
    assert [(r["years"], r["mm"], r["mm3Day"]) for r in d["returnPeriods"]] == [
        (2, 81.4, 153.7), (5, 101.6, 186.9), (10, 115.0, 208.8), (25, 131.9, 236.6), (50, 144.5, 257.2), (100, 157.0, 277.6)]
    assert (round(d["meanTempC"], 1), d["tempTrendCPerDecade"], d["frostDaysPerYear"]) == (10.7, 0.12, 2.1)
    assert d["maxTemp"] == {"c": 29.8, "date": "2013-01-19"} and d["hotDaysPerYear"] == 0


def test_san_jose_de_maipo_climate_history():
    """reporte_San_José_de_Maipo-2.pdf (an earlier notebook): the same normal, median, wettest and driest
    years, rain days and trend. Its largest day, 04-07-1984, measured 134.7 mm then and 132.4 mm in
    Open-Meteo on 01-11-2026; the return-period table moves by 0.2 mm at most."""
    from datetime import date

    from geoclick_proc.clima_historico import history_products

    [product] = history_products(Area.square(-33.642, -70.352, 8), date(2026, 10, 15))
    d = product.data
    assert (d["normalAnnualMm"], d["medianAnnualMm"], d["rainDaysPerYear"]) == (686, 666, 82)
    assert (d["wettestYear"], d["driestYear"]) == ({"year": 1982, "mm": 1389}, {"year": 2019, "mm": 308})
    assert (d["annualTrendMmPerDecade"], d["trendPValue"]) == (-66.9, 0.01)
    assert d["maxDaily"]["date"] == "1984-07-04" and d["maxDaily"]["returnYears"] > 100
    report = [54.4, 73.8, 86.6, 102.8, 114.8, 126.7]
    assert all(abs(r["mm"] - mm) <= 0.21 for r, mm in zip(d["returnPeriods"], report, strict=True))
