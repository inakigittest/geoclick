import { describe, expect, it } from 'vitest'
import lugares from '../data/lugares.json'
import { normalize, searchPlaces, toPlaces, type PlacesFile } from './places'

const file = lugares as unknown as PlacesFile
const places = toPlaces(file)
const count = (kind: string) => places.filter((p) => p.kind === kind).length

describe('the places of the search (BCN)', () => {
  it('has every region, province and commune GeoClick! can query, and none it cannot', () => {
    expect([count('region'), count('provincia'), count('comuna')]).toEqual([16, 55, 343])
    const names = places.map((p) => p.name)
    for (const outside of ['Isla de Pascua', 'Juan Fernández', 'Antártica', 'Zona sin demarcar']) expect(names).not.toContain(outside)
    expect(count('agua')).toBeGreaterThan(1000)
  })

  it('places each commune in its province and region, by its official code', () => {
    const { regiones, provincias } = file.nombres
    for (const c of file.lugares.filter((p) => p.t === 'comuna')) {
      expect(Math.floor(c.c! / 100)).toBe(c.p)
      expect(provincias[String(c.p)]).toBeTruthy()
      expect(regiones[String(c.r)]).toBeTruthy()
    }
  })

  it('keeps every extent inside continental Chile', () => {
    for (const { bounds: b, name } of places) {
      expect(b.west < b.east && b.south < b.north, name).toBe(true)
      expect(b.west >= -76 && b.east <= -66 && b.south >= -56.1 && b.north <= -17.4, name).toBe(true)
    }
    // Valparaíso's BCN polygon reaches Rapa Nui; its extent here is that of its continental communes.
    expect(places.find((p) => p.name === 'Región de Valparaíso')!.bounds.west).toBeGreaterThan(-72.5)
  })

  it('says what each place is and where', () => {
    expect(places.find((p) => p.kind === 'comuna' && p.name === 'Puente Alto')!.context).toBe(
      'Comuna · Provincia de Cordillera · Región Metropolitana de Santiago',
    )
    expect(places.find((p) => p.name === 'Lago Llanquihue')!.context).toBe('Lago · Puerto Varas, Región de Los Lagos')
  })
})

describe('searching', () => {
  it('ignores accents, the ñ and case', () => {
    expect(normalize('  Ñuñoa ')).toBe('nunoa')
    expect(searchPlaces(places, 'nunoa')[0].name).toBe('Ñuñoa')
    expect(searchPlaces(places, 'BIOBIO')[0].name).toBe('Región del Biobío')
  })

  it('finds a region by its bare name, before the units that only contain it', () => {
    expect(searchPlaces(places, 'ñuble')[0].name).toBe('Región de Ñuble')
    const santiago = searchPlaces(places, 'santiago').map((p) => `${p.kind}:${p.name}`)
    expect(santiago.slice(0, 2)).toEqual(['provincia:Santiago', 'comuna:Santiago'])
    expect(santiago).toContain('region:Región Metropolitana de Santiago')
  })

  it('offers the province, the commune and the lake of the same name, each with its context', () => {
    const hits = searchPlaces(places, 'llanquihue').map((p) => p.kind)
    expect(hits.slice(0, 3)).toEqual(['provincia', 'comuna', 'agua'])
    const verdes = searchPlaces(places, 'laguna verde', 20).filter((p) => p.name === 'Laguna Verde')
    expect(verdes.length).toBeGreaterThan(5)
    expect(new Set(verdes.map((p) => p.context)).size).toBe(verdes.length)
  })

  it('waits for two letters and caps the list', () => {
    expect(searchPlaces(places, 'l')).toEqual([])
    expect(searchPlaces(places, 'la').length).toBe(8)
  })
})
