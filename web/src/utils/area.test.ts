import { describe, expect, it } from 'vitest'
import { fromGeoJsonPolygon, toGeoJsonPolygon } from './area'

describe('fromGeoJsonPolygon', () => {
  it('gives back the vertices of a polygon sent to the API (step 6.6, Repetir consulta)', () => {
    const vertices = [
      { lat: -33.43, lng: -70.64 },
      { lat: -33.43, lng: -70.62 },
      { lat: -33.4466, lng: -70.62 },
      { lat: -33.4466, lng: -70.64 },
    ]
    const back = fromGeoJsonPolygon(toGeoJsonPolygon(vertices))
    expect(back).toHaveLength(4)
    expect(new Set(back.map((v) => `${v.lat},${v.lng}`))).toEqual(new Set(vertices.map((v) => `${v.lat},${v.lng}`)))
  })
})
