import turfArea from '@turf/area'
import type { Polygon } from 'geojson'
import type { AreaGeometryType, GeographicArea, GeographicCoordinates } from '../types/geography'

/**
 * GeoJSON polygon for the API (RFC 7946): [lng, lat] positions, the ring
 * closed by repeating its first point and wound counter-clockwise.
 */
export function toGeoJsonPolygon(vertices: GeographicCoordinates[]): Polygon {
  const ring = vertices.map((v) => [v.lng, v.lat])
  // Shoelace sign: positive means counter-clockwise in lng/lat axes.
  const signedArea = ring.reduce((sum, [x1, y1], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length]
    return sum + (x1 * y2 - x2 * y1)
  }, 0)
  const ccw = signedArea >= 0 ? ring : [...ring].reverse()
  return { type: 'Polygon', coordinates: [[...ccw, ccw[0]]] }
}

/** The vertices of a GeoJSON polygon's outer ring, without the repeated closing point. */
export function fromGeoJsonPolygon(polygon: Polygon): GeographicCoordinates[] {
  const ring = polygon.coordinates[0] ?? []
  const open = ring.length > 1 && ring[0][0] === ring.at(-1)![0] && ring[0][1] === ring.at(-1)![1] ? ring.slice(0, -1) : ring
  return open.map(([lng, lat]) => ({ lat, lng }))
}

/** Geodesic area on the WGS84 sphere; PostGIS (geography) gives the authoritative value. */
export function calculateAreaKm2(vertices: GeographicCoordinates[]): number {
  if (vertices.length < 3) return 0
  return turfArea(toGeoJsonPolygon(vertices)) / 1_000_000
}

export function calculateCentroid(vertices: GeographicCoordinates[]): GeographicCoordinates {
  const lat = vertices.reduce((sum, v) => sum + v.lat, 0) / vertices.length
  const lng = vertices.reduce((sum, v) => sum + v.lng, 0) / vertices.length
  return { lat, lng }
}

export function buildArea(type: AreaGeometryType, vertices: GeographicCoordinates[]): GeographicArea {
  return {
    id: `area-${Date.now()}`,
    type,
    vertices,
    center: calculateCentroid(vertices),
    areaKm2: calculateAreaKm2(vertices),
    createdAt: new Date().toISOString(),
  }
}

/** Square of side 2 × `halfSideKm` around a point, as the notebook builds its areas. */
export function squareAround(center: GeographicCoordinates, halfSideKm: number): GeographicCoordinates[] {
  const dLat = halfSideKm / 110.574
  const dLng = halfSideKm / (111.32 * Math.cos((center.lat * Math.PI) / 180))
  return [
    { lat: center.lat + dLat, lng: center.lng - dLng },
    { lat: center.lat + dLat, lng: center.lng + dLng },
    { lat: center.lat - dLat, lng: center.lng + dLng },
    { lat: center.lat - dLat, lng: center.lng - dLng },
  ]
}

export function formatCoordinates(coords: GeographicCoordinates): string {
  return `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`
}
