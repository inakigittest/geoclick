import { describe, expect, it } from 'vitest'
import { quoteRequest } from './effort'
import { computeKpis, percentile } from './kpis'
import type { Incident, ProductStatus, Query, ServiceCode } from './types'

const NOW = new Date('2026-10-31T12:00:00Z')

function query(services: ServiceCode[], seconds: number, status: Query['status'] = 'completada', areaKm2 = 10, products: ProductStatus[] = ['listo']): Query {
  const request = { areaKm2, dateFrom: '2018-10-31', dateTo: '2026-10-30', services }
  const createdAt = '2026-10-31T10:00:00Z'
  return {
    id: `q-${Math.random()}`,
    request,
    area: { type: 'Polygon', coordinates: [] },
    status,
    quote: quoteRequest(request),
    reservedCredits: 0,
    chargedCredits: 0,
    products: products.map((s) => ({ product: 'DEM', task: 'terrain', status: s })),
    createdAt,
    finishedAt: new Date(Date.parse(createdAt) + seconds * 1000).toISOString(),
  }
}

const incident = (hoursToAnswer: number | null): Incident => ({
  id: 'i',
  queryId: null,
  origin: 'usuario',
  priority: 'P3',
  status: 'resuelta',
  description: 'x',
  response: null,
  createdAt: '2026-10-30T10:00:00Z',
  respondedAt: hoursToAnswer === null ? null : new Date(Date.parse('2026-10-30T10:00:00Z') + hoursToAnswer * 3_600_000).toISOString(),
  closedAt: null,
})

const kpi = (results: ReturnType<typeof computeKpis>, id: string) => results.find((k) => k.id === id)!

describe('percentile', () => {
  it('uses the nearest rank', () => {
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95)).toBe(10)
    expect(percentile([3, 1, 2], 50)).toBe(2)
    expect(percentile([], 95)).toBeNull()
  })
})

describe('computeKpis', () => {
  it('K1 meets its target when quick queries answer within 15 s', () => {
    const results = computeKpis([query(['TERRENO'], 9), query(['IMAGENES'], 12)], [], NOW)
    expect(kpi(results, 'K1')).toMatchObject({ value: '12 s hasta 25 km²', met: true })
  })

  it('K1 fails when a quick query takes longer than its target', () => {
    expect(kpi(computeKpis([query(['TERRENO'], 40, 'completada', 60)], [], NOW), 'K1').met).toBe(false)
  })

  it('K9 measures only queries with historical work', () => {
    const results = computeKpis([query(['TERRENO'], 9), query(['EVENTOS'], 360)], [], NOW)
    expect(kpi(results, 'K9')).toMatchObject({ value: '6 min', met: true })
  })

  it('K3 counts partial deliveries as incomplete', () => {
    const results = computeKpis([query(['TERRENO'], 9), query(['TERRENO'], 9, 'parcial')], [], NOW)
    expect(kpi(results, 'K3')).toMatchObject({ value: '50 %', met: false })
  })

  it('K4 is the share of delivered products served from the cache', () => {
    const results = computeKpis([query(['TERRENO'], 1, 'completada', 10, ['desde_cache', 'listo', 'listo', 'listo'])], [], NOW)
    expect(kpi(results, 'K4')).toMatchObject({ value: '25 %', met: true })
  })

  it('K7 counts incidents answered within 24 hours', () => {
    expect(kpi(computeKpis([], [incident(3), incident(30)], NOW), 'K7')).toMatchObject({ value: '50 %', met: false })
  })

  it('K7 does not count an unanswered incident still inside its 24 hours', () => {
    const fresh: Incident = { ...incident(null), createdAt: new Date(NOW.getTime() - 3_600_000).toISOString() }
    const overdue: Incident = { ...incident(null), createdAt: new Date(NOW.getTime() - 30 * 3_600_000).toISOString() }
    expect(kpi(computeKpis([], [fresh], NOW), 'K7')).toMatchObject({ value: '—', met: null, detail: expect.stringContaining('1 otra aún en plazo') })
    expect(kpi(computeKpis([], [incident(3), fresh, overdue], NOW), 'K7')).toMatchObject({ value: '50 %', met: false })
  })

  it('leaves measures from outside the platform undecided', () => {
    const results = computeKpis([], [], NOW)
    expect(['K2', 'K5', 'K6'].map((id) => kpi(results, id).met)).toEqual([null, null, null])
    // Outside the platform (UptimeRobot, the beta), not merely without data yet.
    expect(results.filter((k) => k.external).map((k) => k.id)).toEqual(['K2', 'K5', 'K6'])
    expect(kpi(results, 'K1')).toMatchObject({ value: '—', met: null })
  })
})
