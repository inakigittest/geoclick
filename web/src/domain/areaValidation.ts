import turfArea from '@turf/area'
import booleanIntersects from '@turf/boolean-intersects'
import difference from '@turf/difference'
import { feature, featureCollection } from '@turf/helpers'
import type { MultiPolygon, Polygon } from 'geojson'
import chileContinental from '../data/chileContinental.json'
import { checkAreaLimit, type AreaLimitIssue } from './effort'
import type { UserType } from './types'

/**
 * Continental Chile as GeoClick! accepts it, built from Natural Earth 1:10m
 * (public domain) by procesamiento/limites/chile_continental.py:
 * - `permitida`: Chilean land plus the 12 nmi territorial sea, minus Argentina,
 *   Bolivia and Peru, so a coastal area that takes in some sea is accepted;
 * - `tierra`: Chilean land without Rapa Nui, Salas y Gómez, Juan Fernández and
 *   Desventuradas.
 */
const [allowedRegion, landRegion] = chileContinental.features as unknown as [
  { geometry: MultiPolygon | Polygon },
  { geometry: MultiPolygon | Polygon },
]

/** Chilean land, for anything that must tell land from sea (the sample terrain). */
export const chileLand: MultiPolygon | Polygon = landRegion.geometry

/**
 * The boundary is simplified (about 400 m), so an area drawn right on the
 * Andes border may show a sliver outside it. Up to this share is tolerated.
 */
export const OUTSIDE_TOLERANCE_SHARE = 0.01

export type AreaIssue =
  | AreaLimitIssue
  | { code: 'fuera_de_chile'; outsideKm2: number }
  | { code: 'sin_tierra' }

export interface AreaCheck {
  areaKm2: number
  issues: AreaIssue[]
}

/**
 * CU-11 in the browser, for an immediate answer while drawing. The API repeats
 * it in PostGIS with the same boundary, and its answer is the one that counts.
 */
export function validateArea(polygon: Polygon, userType: UserType): AreaCheck {
  const areaKm2 = turfArea(polygon) / 1_000_000
  const issues: AreaIssue[] = []

  const limitIssue = checkAreaLimit(areaKm2, userType)
  if (limitIssue) issues.push(limitIssue)

  const outside = difference(featureCollection([feature(polygon), feature(allowedRegion.geometry)]))
  const outsideKm2 = outside ? turfArea(outside) / 1_000_000 : 0
  if (outsideKm2 > areaKm2 * OUTSIDE_TOLERANCE_SHARE) {
    issues.push({ code: 'fuera_de_chile', outsideKm2 })
  } else if (!booleanIntersects(polygon, landRegion.geometry)) {
    issues.push({ code: 'sin_tierra' })
  }

  return { areaKm2, issues }
}
