/**
 * Domain types shared across the app. These mirror what the future
 * FastAPI backend is expected to return, so the mock data layer in
 * `data/` and `services/` can be swapped for real HTTP calls later
 * without changing the components that consume them.
 */

export interface GeographicCoordinates {
  lat: number
  lng: number
}

export type AreaGeometryType = 'rectangle' | 'polygon'

export interface GeographicArea {
  id: string
  type: AreaGeometryType
  /** Polygon vertices in order, closing implicitly (first point is not repeated). */
  vertices: GeographicCoordinates[]
  center: GeographicCoordinates
  areaKm2: number
  createdAt: string
}

export type PlaceKind = 'region' | 'provincia' | 'comuna' | 'agua'

/** A place the location search offers (domain/places.ts). */
export interface NamedLocation {
  name: string
  kind: PlaceKind
  /** What it is and where: «Comuna · Provincia de Cordillera · Región Metropolitana de Santiago». */
  context: string
  /** Its whole extent, which the map fits. */
  bounds: { south: number; west: number; north: number; east: number }
  coordinates: GeographicCoordinates
}
