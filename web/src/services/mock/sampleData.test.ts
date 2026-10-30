import { describe, expect, it } from 'vitest'
import { squareAround, toGeoJsonPolygon, calculateAreaKm2 } from '../../utils/area'
import { buildSampleGrid, climateHistory, coverData, earlierNdvi, floodData, monthlySeries, ndviChange, seasonData, terrainData } from './sampleData'

const vertices = squareAround({ lat: -41.540799, lng: -72.762291 }, 2.5)
const area = toGeoJsonPolygon(vertices)
const grid = buildSampleGrid(area)
const areaKm2 = calculateAreaKm2(vertices)

describe('sample data', () => {
  it('is the same every time for the same area', () => {
    expect(terrainData(buildSampleGrid(area))).toEqual(terrainData(grid))
  })

  it('splits the area into slope classes that add up to it', () => {
    const total = terrainData(grid).slopeClasses.reduce((sum, c) => sum + c.km2, 0)
    expect(total).toBeCloseTo(areaKm2, 0)
  })

  it('splits the area into cover classes that add up to it', () => {
    const total = coverData(grid).classes.reduce((sum, c) => sum + c.km2, 0)
    expect(total).toBeCloseTo(areaKm2, 0)
  })

  it('keeps elevation ordered', () => {
    const { min, median, max } = terrainData(grid).elevationM
    expect(min).toBeLessThanOrEqual(median)
    expect(median).toBeLessThanOrEqual(max)
  })

  it('dates every flood inside the period', () => {
    const data = floodData(grid, '2018-10-31', '2026-10-30', 325)
    for (const event of data.events) {
      expect(event.date >= '2018-10-31' && event.date <= '2026-10-30').toBe(true)
    }
  })

  it('has one dry-season interval per pair of summers in the period', () => {
    expect(seasonData(grid, grid.scars, '2019-01-01', '2026-10-15', 1).seasons.map((s) => s.from)).toEqual([
      2019, 2020, 2021, 2022, 2023, 2024, 2025,
    ])
  })

  it('gives one value per month of the period', () => {
    expect(monthlySeries(grid, '2025-11-01', '2026-10-30', 'precip').months).toHaveLength(12)
  })

  it('rains more in the south than in the north', () => {
    const north = climateHistory(buildSampleGrid(toGeoJsonPolygon(squareAround({ lat: -23.6, lng: -70.4 }, 1))))
    expect(climateHistory(grid).normalAnnualMm).toBeGreaterThan(north.normalAnnualMm * 5)
  })

  it('orders return periods', () => {
    const mm = climateHistory(grid).returnPeriods.map((r) => r.mm)
    expect([...mm].sort((a, b) => a - b)).toEqual(mm)
  })
})

describe('comparison of two scenes', () => {
  const before = earlierNdvi(grid)
  const change = ndviChange(grid, before, '2023-10-20', '2026-10-25')

  it('keeps both scenes on the −1 to 1 scale', () => {
    for (const value of before) expect(Math.abs(value)).toBeLessThanOrEqual(1)
  })

  it('finds vegetation lost where the later scene shows burns or scars', () => {
    expect(change.lossKm2).toBeGreaterThan(0)
    expect(change.after.mean).toBeLessThan(change.before.mean)
  })

  it('never reports more change than the area itself', () => {
    expect(change.lossKm2 + change.gainKm2).toBeLessThanOrEqual(change.areaKm2)
    // Water is left out, so the land compared is at most the whole area.
    expect(change.areaKm2).toBeLessThanOrEqual(areaKm2 + 0.01)
  })
})
