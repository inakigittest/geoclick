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

export interface NamedLocation {
  name: string
  region: string
  coordinates: GeographicCoordinates
}
