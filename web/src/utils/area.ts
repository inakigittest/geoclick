import type { GeographicArea, GeographicCoordinates } from '../types/geography'

/**
 * GeoClick is scoped to small areas (parcels, plots), so the recommended
 * ceiling is intentionally low. This constant is UI-facing guidance only —
 * it is not enforced yet. Real validation (blocking selection, server-side
 * checks) will be added once the backend is in place.
 */
export const RECOMMENDED_MAX_AREA_HECTARES = 1

const EARTH_RADIUS_METERS = 6_378_137

/**
 * Approximates polygon area on an equirectangular projection centered on
 * the polygon's own latitude. This is accurate to within a fraction of a
 * percent for areas in the hectare range, which is all GeoClick targets.
 */
export function calculatePolygonAreaHectares(vertices: GeographicCoordinates[]): number {
  if (vertices.length < 3) return 0

  const avgLat = vertices.reduce((sum, v) => sum + v.lat, 0) / vertices.length
  const latRad = (avgLat * Math.PI) / 180
  const metersPerDegreeLat = (Math.PI / 180) * EARTH_RADIUS_METERS
  const metersPerDegreeLng = metersPerDegreeLat * Math.cos(latRad)

  const points = vertices.map((v) => ({
    x: v.lng * metersPerDegreeLng,
    y: v.lat * metersPerDegreeLat,
  }))

  let shoelaceSum = 0
  for (let i = 0; i < points.length; i++) {
    const current = points[i]
    const next = points[(i + 1) % points.length]
    shoelaceSum += current.x * next.y - next.x * current.y
  }

  const areaSquareMeters = Math.abs(shoelaceSum) / 2
  return areaSquareMeters / 10_000
}

export function calculateCentroid(vertices: GeographicCoordinates[]): GeographicCoordinates {
  const lat = vertices.reduce((sum, v) => sum + v.lat, 0) / vertices.length
  const lng = vertices.reduce((sum, v) => sum + v.lng, 0) / vertices.length
  return { lat, lng }
}

export function buildRectangleArea(vertices: GeographicCoordinates[]): GeographicArea {
  return {
    id: `area-${Date.now()}`,
    type: 'rectangle',
    vertices,
    center: calculateCentroid(vertices),
    areaHectares: calculatePolygonAreaHectares(vertices),
    createdAt: new Date().toISOString(),
  }
}

export function formatHectares(value: number): string {
  return `${value.toFixed(value < 0.1 ? 3 : 2)} ha`
}

export function formatCoordinates(coords: GeographicCoordinates): string {
  return `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`
}
