"""Builds the continental Chile region GeoClick! accepts, from Natural Earth 1:10m.

  tierra:    Chilean land without the oceanic islands (Rapa Nui, Salas y Gómez,
             Juan Fernández, Desventuradas). Chiloé and the coastal islands stay.
  permitida: tierra buffered by the territorial sea (12 nmi) minus Argentina,
             Bolivia and Peru, so a coastal area that includes sea is accepted.

Usage: python chile_continental.py <countries.geojson> <out.json>
"""
import json
import sys

from pyproj import Transformer
from shapely.geometry import MultiPolygon, Polygon, mapping, shape
from shapely.ops import transform, unary_union

TERRITORIAL_SEA_M = 22_224  # 12 nautical miles
OCEANIC_ISLANDS_WEST_OF = -77.0  # Juan Fernández is at -78.8; the coast never passes -75.7
SIMPLIFY_M = 400
MIN_ISLAND_KM2 = 5
LAND_SIMPLIFY_M = 1_200

src, out = sys.argv[1], sys.argv[2]
features = json.load(open(src, encoding="utf-8"))["features"]


def country(iso):
    return shape(next(f for f in features if f["properties"]["ADM0_A3"] == iso)["geometry"])


# South America Albers Equal Area: metres, so the buffer and the area filter are honest.
to_m = Transformer.from_crs("EPSG:4326", "ESRI:102033", always_xy=True).transform
to_deg = Transformer.from_crs("ESRI:102033", "EPSG:4326", always_xy=True).transform

chile = country("CHL")
parts = chile.geoms if isinstance(chile, MultiPolygon) else [chile]
mainland_parts = [p for p in parts if p.bounds[0] > OCEANIC_ISLANDS_WEST_OF]
land_m = transform(to_m, unary_union(mainland_parts))
land_m = unary_union([p for p in getattr(land_m, "geoms", [land_m]) if p.area / 1e6 >= MIN_ISLAND_KM2])

neighbours_m = transform(to_m, unary_union([country(iso) for iso in ("ARG", "BOL", "PER")]))
allowed_m = land_m.buffer(TERRITORIAL_SEA_M).difference(neighbours_m)


def finish(geom_m, tolerance):
    geom = transform(to_deg, geom_m.simplify(tolerance, preserve_topology=True))
    polys = list(getattr(geom, "geoms", [geom]))
    rounded = [
        Polygon(
            [(round(x, 4), round(y, 4)) for x, y in p.exterior.coords],
            [[(round(x, 4), round(y, 4)) for x, y in r.coords] for r in p.interiors],
        ).buffer(0)
        for p in polys
        if isinstance(p, Polygon)
    ]
    return unary_union(rounded)


land = finish(land_m, LAND_SIMPLIFY_M)
allowed = finish(allowed_m, SIMPLIFY_M)

collection = {
    "type": "FeatureCollection",
    "features": [
        {"type": "Feature", "properties": {"nombre": "permitida"}, "geometry": mapping(allowed)},
        {"type": "Feature", "properties": {"nombre": "tierra"}, "geometry": mapping(land)},
    ],
}
json.dump(collection, open(out, "w", encoding="utf-8"), separators=(",", ":"))

count = lambda g: sum(len(p.exterior.coords) + sum(len(r.coords) for r in p.interiors) for p in getattr(g, "geoms", [g]))
print("partes de Chile en NE:", len(parts), "-> continentales:", len(mainland_parts))
print("vértices tierra:", count(land), "permitida:", count(allowed))
print("km² tierra:", round(land_m.area / 1e6), "bounds permitida:", [round(v, 2) for v in allowed.bounds])
