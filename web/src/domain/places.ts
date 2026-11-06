/**
 * The places the location search offers (step 8.1): Chile's 16 regions, 55 provinces and 343 communes that
 * GeoClick! can query, and 1,152 named lakes, lagoons, reservoirs, salt flats and glaciers. The data comes from the
 * Biblioteca del Congreso Nacional's vector maps, built by procesamiento/limites/lugares.py into
 * data/lugares.json; each place keeps its extent, so the map fits all of it.
 */
import type { NamedLocation, PlaceKind } from '../types/geography'

/** data/lugares.json as the generator writes it: short keys keep the file small. */
export interface PlacesFile {
  fuente: string
  nombres: { regiones: Record<string, string>; provincias: Record<string, string>; comunas: Record<string, string> }
  lugares: Array<{
    t: PlaceKind
    n: string
    /** Official code (CUT) of a region, province or commune. */
    c?: number
    /** Region, province and commune a place belongs to. */
    r?: number
    p?: number
    m?: number
    /** Kind of water body: Lago, Laguna, Embalse… */
    k?: string
    /** [west, south, east, north] in degrees. */
    b: [number, number, number, number]
  }>
}

const KIND_LABEL: Record<Exclude<PlaceKind, 'agua'>, string> = { region: 'Región', provincia: 'Provincia', comuna: 'Comuna' }
/** Among equally good matches, the larger unit first: someone typing «Santiago» most likely wants the region or the city. */
const KIND_ORDER: Record<PlaceKind, number> = { region: 0, provincia: 1, comuna: 2, agua: 3 }

export function toPlaces(file: PlacesFile): NamedLocation[] {
  const { regiones, provincias, comunas } = file.nombres
  return file.lugares.map((p) => {
    const region = p.r === undefined ? undefined : regiones[String(p.r)]
    const context =
      p.t === 'region'
        ? KIND_LABEL.region
        : p.t === 'provincia'
          ? `${KIND_LABEL.provincia} · ${region}`
          : p.t === 'comuna'
            ? `${KIND_LABEL.comuna} · Provincia de ${provincias[String(p.p)]} · ${region}`
            : `${p.k} · ${comunas[String(p.m)]}, ${region}`
    const [west, south, east, north] = p.b
    return {
      name: p.n,
      kind: p.t,
      context,
      bounds: { south, west, north, east },
      coordinates: { lat: (south + north) / 2, lng: (west + east) / 2 },
    }
  })
}

/** Lower case, without accents or ñ's tilde, so «nunoa» finds Ñuñoa and «biobio» finds Biobío. */
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

/**
 * The best matches for what was typed: the whole name first, then names that start with it, then names with a
 * word that starts with it, then names that contain it; within each, the larger unit and the shorter name first.
 */
export function searchPlaces(places: NamedLocation[], query: string, limit = 8): NamedLocation[] {
  const q = normalize(query)
  if (q.length < 2) return []
  const scored: Array<{ place: NamedLocation; score: number }> = []
  for (const place of places) {
    const name = normalize(place.name)
    // Regions are written «Región de Ñuble»: what people type is «Ñuble».
    const bare = name.replace(/^region (de los |de la |del |de )?/, '')
    const score =
      name === q || bare === q ? 0 : name.startsWith(q) || bare.startsWith(q) ? 1 : ` ${name}`.includes(` ${q}`) ? 2 : name.includes(q) ? 3 : -1
    if (score >= 0) scored.push({ place, score })
  }
  scored.sort(
    (a, b) =>
      a.score - b.score ||
      KIND_ORDER[a.place.kind] - KIND_ORDER[b.place.kind] ||
      a.place.name.length - b.place.name.length ||
      a.place.name.localeCompare(b.place.name, 'es'),
  )
  return scored.slice(0, limit).map((s) => s.place)
}
