import io
from datetime import date

import pytest
from PIL import Image
from pypdf import PdfReader

from geoclick_proc.reporte import DatosReporte, build_report, fdate, graticule, num, spaced, value_axis, years_text

SQUARE = [(-72.80, -41.58), (-72.72, -41.58), (-72.72, -41.50), (-72.80, -41.50), (-72.80, -41.58)]
BOUNDS = [[-41.585, -72.805], [-41.495, -72.715]]


def png(colour=(31, 125, 114, 255), size=(80, 60)) -> bytes:
    out = io.BytesIO()
    Image.new("RGBA", size, colour).save(out, "PNG")
    return out.getvalue()


def manifest(code, task, data, layers=(), files=(), source="Sentinel-2 L2A", resolution=20, data_date="2026-03-10", comparison=None):
    return {
        "product": code, "task": task, "source": source, "resolutionM": resolution, "dataDate": data_date, "data": data,
        "message": None, "comparison": comparison, "files": [{"name": f, "path": f"{code}/{f}"} for f in files],
        "layers": [{"id": layer, "name": layer, "legend": layer, "bounds": BOUNDS, "path": f"{code}/{layer}.png", "classes": [1]} for layer in layers],
    }


TERRAIN = manifest("DEM", "terrain", {
    "kind": "terreno", "areaKm2": 80.3, "elevationM": {"min": 0, "median": 0, "max": 607}, "slopeMedianDeg": 0, "steepKm2": 2.56,
    "slopeClasses": [{"label": "0–5°", "km2": 54.07}, {"label": "5–15°", "km2": 17.38}, {"label": "15–25°", "km2": 6.32},
                     {"label": "25–35°", "km2": 2.05}, {"label": "Más de 35°", "km2": 0.51}],
}, layers=("elevacion", "pendiente"), files=("elevacion.tif",), source="Copernicus DEM GLO-30", resolution=30, data_date="2021-04-22")
COVER = manifest("COB", "terrain", {"kind": "cobertura", "classes": [{"code": 80, "km2": 45.65}, {"code": 10, "km2": 29.18}]},
                 layers=("cobertura",), source="ESA WorldCover v200", data_date="2021-12-31")
IMAGE = manifest("IMG", "opticalRecent", None, layers=("color_real",), resolution=10, data_date="2026-09-11")
FLOODS = manifest("INUND", "radarHistory", {"kind": "inundaciones", "radarPasses": 316,
                                            "events": [{"date": "2026-05-29", "km2": 0.315, "heightAboveRiverM": 4.21}]},
                  layers=("inundaciones",), files=("escaneo_radar.csv",), source="Sentinel-1 RTC, JRC y Copernicus DEM", data_date="2026-10-14")
SCAN = ("﻿fecha,agua_anomala_llanura_km2,terreno_alto_oscurecido_pct,llanura_oscurecida_pct,llanura_con_dato_pct,sospecha_nieve\n"
        "2026-05-22,0.07,0.0,12.0,100.0,no\n2026-05-29,0.26,6.378,35.135,100.0,no\n2026-06-10,0.1,9.5,17.0,100.0,si\n")
HISTORY = manifest("CLIMA_HIST", "climateHistory", {
    "kind": "clima_historico", "record": {"from": "1981-01-01", "to": "2026-10-15", "completeYears": 2}, "normalLabel": "normal 1991–2020",
    "normalAnnualMm": 3277, "medianAnnualMm": 3238, "wettestYear": {"year": 2002, "mm": 4134}, "driestYear": {"year": 1998, "mm": 2132},
    "rainDaysPerYear": 203, "rainyDayP95P99Mm": [43.4, 67.3], "annualTrendMmPerDecade": -107.1, "trendPValue": 0.03,
    "maxDaily": {"mm": 132.9, "date": "1990-04-08", "returnYears": 26},
    "returnPeriods": [{"years": t, "mm": 80.0 + t, "mm3Day": 150.0 + t} for t in (2, 5, 10, 25, 50, 100)],
    "years": [{"year": 2024, "totalMm": 2845.0, "anomalyPct": -13.2, "rainDays": 205, "over10": 90, "over30": 30, "maxDailyMm": 65.0,
               "maxDailyDate": "2024-04-25", "max3DayMm": 111.7},
              {"year": 2025, "totalMm": 3674.0, "anomalyPct": 12.1, "rainDays": 203, "over10": 95, "over30": 35, "maxDailyMm": 50.7,
               "maxDailyDate": "2025-08-11", "max3DayMm": 123.7}],
    "months": [{"month": m, "meanMm": 200.0, "medianMm": 190.0, "p10Mm": 80.0, "p90Mm": 300.0} for m in range(1, 13)],
    "largest": [{"date": "1990-04-08", "mm": 132.9, "mm3Day": 155.7, "returnYears": 26}, {"date": "1984-07-04", "mm": 132.4, "mm3Day": 203.3, "returnYears": 141}],
    "meanTempC": 10.7, "tempTrendCPerDecade": 0.12, "tempTrendPValue": 0.0, "frostDaysPerYear": 2.1, "hotDaysPerYear": 0.0,
    "maxTemp": {"c": 29.8, "date": "2013-01-19"},
}, files=("precipitacion_anual.csv",), source="ERA5/ERA5-Land vía Open-Meteo", resolution=None, data_date="2026-10-15")


def report(manifests: dict, states: dict | None = None) -> str:
    files = {f"{m['product']}/{layer['id']}.png": png() for m in manifests.values() for layer in m["layers"]}
    files["INUND/escaneo_radar.csv"] = SCAN.encode("utf-8")
    datos = DatosReporte(
        id="8b4ad9ee-3e53-47e6-b6a4-74fbd148d258", polygon=SQUARE, area_km2=80.3, date_from="2019-01-01", date_to="2026-10-15",
        created_at="2026-11-01T04:10:00Z", states=states or {code: {"status": "listo"} for code in manifests}, manifests=manifests,
        charged_credits=159,
    )
    pdf = build_report(datos, lambda path: files[path], date(2026, 11, 1))
    assert pdf.startswith(b"%PDF")
    # One line: a table cell may wrap.
    return " ".join(" ".join(page.extract_text() for page in PdfReader(io.BytesIO(pdf)).pages).split())


def test_numbers_and_dates_as_the_app_writes_them():
    assert (num(3277), num(-107.1, 1), num(0.315, 2), num(1234567.891, 2)) == ("3.277", "-107,1", "0,32", "1.234.567,89")
    assert fdate("2026-05-29") == fdate("2026-05-29T04:10:00Z") == "29-05-2026"
    assert (years_text(26), years_text(141), years_text(1)) == ("26 años", "más de 100 años", "menos de 2 años")


def test_cp10_the_report_names_the_area_products_sources_and_dates():
    text = report({"IMG": IMAGE, "DEM": TERRAIN, "COB": COVER, "INUND": FLOODS, "CLIMA_HIST": HISTORY})
    # CP-10: area, products, sources and dates.
    assert "Caracterización preliminar del área" in text and "80,3 km²" in text and "01-01-2019 a 15-10-2026" in text
    for name, source in (("Imagen satelital", "Sentinel-2 L2A"), ("Elevación y pendiente", "Copernicus DEM GLO-30"),
                         ("Cobertura de suelo", "ESA WorldCover v200"), ("Inundaciones", "Sentinel-1 RTC, JRC y Copernicus DEM"),
                         ("Clima histórico", "ERA5/ERA5-Land vía Open-Meteo")):
        assert name in text and source in text
    assert "11-09-2026" in text and "22-04-2021" in text and "Se cobraron 159 créditos" in text
    # Each section with its figures.
    assert "Terreno" in text and "0 a 607 m" in text and "45,65" in text
    assert "1 inundación detectada en 316 pasadas" in text and "0,32 km²" in text and "Historial por mes" in text
    assert "3.277 mm" in text and "-107,1 mm" in text and "132,9 mm" in text and "más de 100 años" in text and "2,1" in text
    assert "Limitaciones" in text and "Referencias" in text and "escaneo_radar.csv" in text


def test_only_the_sections_of_the_products_the_query_has():
    text = report({"DEM": TERRAIN, "COB": COVER})
    assert "Terreno" in text and "Pendiente y cobertura" in text
    for absent in ("Inundaciones", "Precipitaciones", "Aluviones", "Imagen satelital y NDVI", "Clima del período"):
        assert absent not in text
    # Its references only: terrain sources, not the climate's.
    assert "Zanaga" in text and "Open-Meteo" not in text


def test_a_product_not_delivered_is_named_with_its_reason():
    states = {"DEM": {"status": "listo"}, "INUND": {"status": "no_disponible", "message": "Sin ríos en el área o sin pasadas de radar en esas fechas; no se cobró."}}
    text = report({"DEM": TERRAIN}, states)
    assert "no disponible" in text and "Sin ríos en el área" in text
    assert "inundación detectada" not in text


@pytest.mark.parametrize("missing", ["IMG", "DEM"])
def test_the_cover_map_falls_back_without_the_image(missing):
    products = {"IMG": IMAGE, "DEM": TERRAIN, "COB": COVER}
    del products[missing]
    text = report(products)
    assert ("sobre la imagen Sentinel-2" in text) == (missing != "IMG")


def test_the_map_frame_carries_round_coordinates():
    # About 6 km across at 33° S, on a frame 16 cm wide: steps of 0.01°, labelled as the app writes numbers.
    ticks = graticule(-70.635, -70.565, 450, "E", "O")
    assert [label for _, label in ticks] == ["70,63° O", "70,62° O", "70,61° O", "70,60° O", "70,59° O", "70,58° O", "70,57° O"]
    assert [label for _, label in graticule(-33.418, -33.385, 200, "N", "S")] == ["33,41° S", "33,40° S", "33,39° S"]


def test_a_value_axis_of_zeros_still_reads_and_steps_are_round():
    # The radar scan of an area without floods: every pass 0 km² (before, five labels «0,00» and «0,01»).
    assert value_axis(0) == (1, 0.2, 1)
    assert value_axis(197.3) == (200, 50, 0)
    assert value_axis(0.315) == (0.4, 0.1, 1)


def test_axis_labels_that_would_touch_keep_the_later_one():
    # A period from November 2018: «2018» two passes before «2019» goes.
    labels = ["2018", "", "2019"] + [""] * 40 + ["2020"]
    assert spaced(labels, 200) == ["", "", "2019"] + [""] * 40 + ["2020"]
    assert spaced(["Ene", "Feb", "Mar"], 60) == ["Ene", "Feb", "Mar"]


def test_the_terrain_has_elevation_slope_and_cover_maps():
    text = report({"DEM": TERRAIN, "COB": COVER})
    assert "Elevación (viridis" in text and "Pendiente del terreno en cinco clases" in text and "Cobertura de suelo ESA WorldCover." in text
    # The slope's legend, with the classes the area has.
    assert "0–5°" in text and "Más de 35°" in text


def test_floods_bring_the_hydrography_map_even_without_events():
    floods = {**FLOODS, "data": {**FLOODS["data"], "events": [], "hydrography": {"waterKm2": 0.031, "riverKm2": 0.009, "seaKm2": 0, "networkKm": 57.1}},
              "layers": [{"id": "hidrografia", "name": "Cauces, quebradas y masas de agua", "legend": "hidrografia", "bounds": BOUNDS,
                          "path": "INUND/hidrografia.png", "classes": [1, 2, 3]}]}
    aluv = manifest("ALUV", "opticalSeasons", {"kind": "temporadas", "seasons": [{"from": 2024, "to": 2025, "ha": 0.3, "patches": 1}], "totalHa": 0.3,
                                               "composites": [], "hydrography": floods["data"]["hydrography"]}, layers=("hidrografia",))
    text = report({"INUND": floods, "ALUV": aluv})
    assert "0 inundaciones detectadas" in text
    assert "Cauces, quebradas y masas de agua sobre el relieve sombreado" in text and "57,1 km de red de drenaje" in text
    assert "Ríos / esteros (JRC)" in text and "Mar" not in text.split("Figura")[1]
    # Once, though ALUV carries it too.
    assert text.count("sobre el relieve sombreado") == 1
