"""Builds the places the location search offers (web/src/data/lugares.json), from the Biblioteca del Congreso
Nacional's vector maps (https://www.bcn.cl/siit/mapas_vectoriales, free use citing the BCN as source):

  regiones, provincias y comunas: División regional, provincial y comunal, with their official codes (CUT).
  masas lacustres:                the named lakes, lagoons, reservoirs, salt flats and glaciers.

Only what GeoClick! can query (the author's choice, 06-11-2026): no «Zona sin demarcar», and no Isla de Pascua or Juan
Fernández (the BCN layers have no Antártica commune). Each place keeps its extent, so the map fits all of it; a region's
and a province's extent is that of their queryable communes (the BCN polygon of Valparaíso reaches Rapa Nui).

Usage (pyshp is only needed here, so it is not a project dependency):
  python -m uv run --with pyshp==2.3.1 python limites/lugares.py <folder with the unzipped shapefiles> ../web/src/data/lugares.json
"""

import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

import shapefile
from pyproj import Transformer
from shapely.geometry import shape
from shapely.ops import transform
from shapely.strtree import STRtree

src, out = Path(sys.argv[1]), Path(sys.argv[2])
to_deg = Transformer.from_crs("EPSG:3857", "EPSG:4326", always_xy=True).transform

# The official names (the BCN layer keeps older spellings such as «Bío-Bío»).
REGIONES = {
    15: "Región de Arica y Parinacota", 1: "Región de Tarapacá", 2: "Región de Antofagasta", 3: "Región de Atacama",
    4: "Región de Coquimbo", 5: "Región de Valparaíso", 13: "Región Metropolitana de Santiago",
    6: "Región del Libertador General Bernardo O'Higgins", 7: "Región del Maule", 16: "Región de Ñuble",
    8: "Región del Biobío", 9: "Región de La Araucanía", 14: "Región de Los Ríos", 10: "Región de Los Lagos",
    11: "Región de Aysén del General Carlos Ibáñez del Campo", 12: "Región de Magallanes y de la Antártica Chilena",
}
FUERA_PROVINCIAS = {52}  # Isla de Pascua
FUERA_COMUNAS = {5104, 5201}  # Juan Fernández, Isla de Pascua
TIPOS_LACUSTRES = {"Lago", "Laguna", "Embalse", "Salar", "Tranque", "Estero", "Glaciar", "Ventisquero"}


def text(value) -> str:
    """The BCN tables mix encodings: some names are UTF-8 read as Latin-1. Repair those, keep the rest."""
    s = str(value or "").strip()
    try:
        return s.encode("latin-1").decode("utf-8")
    except (UnicodeEncodeError, UnicodeDecodeError):
        return s


def read(name: str):
    path = next(src.rglob(name))
    reader = shapefile.Reader(str(path), encoding="latin-1")
    for record, geom in zip(reader.records(), reader.shapes(), strict=True):
        yield record.as_dict(), transform(to_deg, shape(geom.__geo_interface__)).buffer(0)


def box(geom) -> list[float]:
    return [round(v, 4) for v in geom.bounds]


continental = shape(next(f for f in json.load(open(out.parent / "chileContinental.json", encoding="utf-8"))["features"]
                         if f["properties"]["nombre"] == "permitida")["geometry"])

regiones, provincias, comunas = {}, {}, {}
for rec, geom in read("Regional.shp"):
    if rec["codregion"] in REGIONES:
        regiones[rec["codregion"]] = geom
for rec, geom in read("Provincias.shp"):
    code = rec["cod_prov"]
    if code and code not in FUERA_PROVINCIAS:
        provincias[code] = (text(rec["Provincia"]), geom)
for rec, geom in read("comunas.shp"):
    code = rec["cod_comuna"]
    if code and code not in FUERA_COMUNAS:
        comunas[code] = (text(rec["Comuna"]), geom)

assert (len(regiones), len(provincias), len(comunas)) == (16, 55, 343), (len(regiones), len(provincias), len(comunas))
for code in comunas:
    assert code // 100 in provincias and code // 100 // 10 in regiones, code


def extent(codes: list[int]) -> list[float]:
    bounds = [comunas[c][1].bounds for c in codes]
    return [round(f(b[i] for b in bounds), 4) for i, f in enumerate((min, min, max, max))]


places = []
for code in sorted(regiones):
    places.append({"t": "region", "n": REGIONES[code], "c": code, "b": extent([c for c in comunas if c // 100 // 10 == code])})
for code, (name, _) in sorted(provincias.items()):
    places.append({"t": "provincia", "n": name, "c": code, "r": code // 10, "b": extent([c for c in comunas if c // 100 == code])})
for code, (name, geom) in sorted(comunas.items()):
    places.append({"t": "comuna", "n": name, "c": code, "p": code // 100, "r": code // 100 // 10, "b": box(geom)})

# Named water bodies: each placed in the commune that holds its inner point; one entry per name and commune
# (a lake drawn in several polygons is one place).
tree_geoms = [geom for _, geom in comunas.values()]
tree, codes = STRtree(tree_geoms), list(comunas)
lakes: dict[tuple[str, str, int], list] = {}
spellings: dict[tuple[str, str, int], str] = {}
seen_spellings: dict[str, Counter] = defaultdict(Counter)
skipped = Counter()
for rec, geom in read("masas_lacustres.shp"):
    name, kind = text(rec["Nombre"]), text(rec["Tipo"]).replace("Lagna", "Laguna")
    name = name[:1].upper() + name[1:]
    if not name or name.lower().startswith("sin nombre"):
        continue
    kind = kind if kind in TIPOS_LACUSTRES else next((t for t in TIPOS_LACUSTRES if name.startswith(t)), "Laguna")
    point = geom.representative_point()
    hit = next((codes[i] for i in tree.query(point) if tree_geoms[i].contains(point)), None)
    if hit is None:
        skipped["fuera de las comunas consultables"] += 1
        continue
    # The same lake is sometimes written twice («Lago Siete ISlas», «Lago Siete Islas»): one entry per name.
    key = (name.lower(), kind, hit)
    seen_spellings[name.lower()][name] += 1
    spellings.setdefault(key, name)
    if key in lakes:
        w, s, e, n = lakes[key]
        x0, y0, x1, y1 = geom.bounds
        lakes[key] = [min(w, x0), min(s, y0), max(e, x1), max(n, y1)]
    else:
        lakes[key] = list(geom.bounds)
# One spelling per name across the country: the most common one; on a tie, the one that starts with a capital and has
# fewer of them («Laguna Verde», not «laguna verde» nor «Laguna VErde»).
canonical = {lower: max(counts, key=lambda w: (counts[w], w[:1].isupper(), -sum(ch.isupper() for ch in w)))
             for lower, counts in seen_spellings.items()}
for key, bounds in sorted(lakes.items()):
    (lower, kind, comuna), name = key, canonical[key[0]]
    places.append({"t": "agua", "k": kind, "n": name, "m": comuna, "r": comuna // 100 // 10, "b": [round(v, 4) for v in bounds]})

# Every place must sit in the area GeoClick! accepts (its inner point, as a sanity check of the codes).
outside = [p["n"] for p in places if p["t"] != "agua" and not continental.intersects(shape({"type": "Point", "coordinates": [
    (p["b"][0] + p["b"][2]) / 2, (p["b"][1] + p["b"][3]) / 2]}).buffer(0.5))]
assert not outside, outside

data = {
    "fuente": "Biblioteca del Congreso Nacional de Chile, mapas vectoriales (división político-administrativa y masas lacustres)",
    "nombres": {"provincias": {str(c): n for c, (n, _) in provincias.items()}, "comunas": {str(c): n for c, (n, _) in comunas.items()},
                "regiones": {str(c): n for c, n in REGIONES.items()}},
    "lugares": places,
}
out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
count = Counter(p["t"] for p in places)
print(f"{count['region']} regiones, {count['provincia']} provincias, {count['comuna']} comunas, {count['agua']} masas de agua "
      f"({dict(Counter(p['k'] for p in places if p['t'] == 'agua'))}); omitidas: {dict(skipped)}; {out.stat().st_size // 1024} KB")
