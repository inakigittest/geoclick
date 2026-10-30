import { describe, expect, it } from 'vitest'
import { squareAround, toGeoJsonPolygon } from '../utils/area'
import { validateArea } from './areaValidation'

const square = (lat: number, lng: number, halfSideKm: number) => toGeoJsonPolygon(squareAround({ lat, lng }, halfSideKm))
const codes = (polygon: ReturnType<typeof square>, userType: 'normal' | 'avanzado' = 'avanzado') =>
  validateArea(polygon, userType).issues.map((issue) => issue.code)

describe('validateArea', () => {
  it('CP-03: accepts a 3 km² polygon in Santiago', () => {
    const check = validateArea(square(-33.44, -70.63, 0.87), 'normal')
    expect(check.areaKm2).toBeCloseTo(3, 0)
    expect(check.issues).toEqual([])
  })

  it('accepts the Pichiquillaipe test area near 81 km², sea included', () => {
    // A nominal 9 × 9 km square measures 81.4 km² on turf's sphere, so the
    // test stays just under the cap; at the cap itself PostGIS decides.
    const check = validateArea(square(-41.540799, -72.762291, 4.47), 'avanzado')
    expect(check.areaKm2).toBeCloseTo(80.3, 1)
    expect(check.issues).toEqual([])
  })

  it('CP-04: offers the advanced type to a normal user with 30 km²', () => {
    expect(validateArea(square(-33.44, -70.63, 2.74), 'normal').issues).toEqual([
      { code: 'area_excede_tipo', limitKm2: 25, upgradeTo: 'avanzado' },
    ])
  })

  it('rejects anything over 81 km²', () => {
    expect(codes(square(-36.8, -73.0, 5))).toEqual(['area_excede_maximo'])
  })

  it.each([
    ['Mendoza, Argentina', -32.89, -68.84],
    ['Rapa Nui', -27.12, -109.35],
    ['Juan Fernández', -33.64, -78.83],
    ['the open Pacific', -36.0, -75.5],
  ])('CP-05: rejects an area in %s', (_place, lat, lng) => {
    expect(codes(square(lat, lng, 1))).toEqual(['fuera_de_chile'])
  })

  it('rejects an area that crosses the Andes into Argentina', () => {
    const check = validateArea(square(-32.83, -70.07, 4), 'avanzado')
    expect(check.issues).toEqual([{ code: 'fuera_de_chile', outsideKm2: expect.any(Number) }])
  })

  it.each([
    ['Arica', -18.48, -70.31],
    ['Chiloé', -42.48, -73.76],
    ['Puerto Williams', -54.93, -67.61],
    ['Punta Arenas', -53.16, -70.91],
  ])('accepts an area in %s', (_place, lat, lng) => {
    expect(codes(square(lat, lng, 1))).toEqual([])
  })

  it('asks for some land when the area is all territorial sea', () => {
    expect(codes(square(-33.02, -71.82, 0.5))).toEqual(['sin_tierra'])
  })
})
