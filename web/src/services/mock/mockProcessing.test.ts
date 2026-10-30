import { describe, expect, it } from 'vitest'
import type { Query } from '../../domain/types'
import { squareAround, toGeoJsonPolygon } from '../../utils/area'
import { createMockServer } from './mockBackend'

const FAST = { start: 1, quick: 2, historical: 4, cached: 1 }
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const PERIOD = { dateFrom: '2018-10-31', dateTo: '2026-10-30' }

async function runQuery(backend: ReturnType<typeof createMockServer>, lat: number, lng: number, services: Query['request']['services']) {
  const area = toGeoJsonPolygon(squareAround({ lat, lng }, 1))
  const created = await backend.queries.createQuery({ area, request: { areaKm2: 4, ...PERIOD, services } })
  const updates: Query['status'][] = []
  backend.events.subscribeToQuery(created.id, (query) => updates.push(query.status))
  await wait(60)
  return { query: (await backend.queries.getQuery(created.id))!, updates }
}

describe('mock processing', () => {
  it('pushes every state change and finishes completed', async () => {
    const backend = createMockServer({ latencyMs: 0, timing: FAST, signedInAs: 'admin' })
    const { query, updates } = await runQuery(backend, -33.44, -70.63, ['CLIMA'])
    expect(updates[0]).toBe('procesando')
    expect(updates.at(-1)).toBe('completada')
    expect(query.products.map((p) => [p.product, p.status])).toEqual([
      ['TEMP', 'listo'],
      ['PRECIP', 'listo'],
      ['CLIMA_HIST', 'listo'],
    ])
    expect(query.chargedCredits).toBe(10)
  })

  it('settles a partial delivery and gives back what failed', async () => {
    const backend = createMockServer({ latencyMs: 0, timing: FAST, signedInAs: 'admin' })
    const before = await backend.credits.getBalance()
    // Cochrane, Aysén: south of 46° S the mock finds no clear optical scene.
    const { query } = await runQuery(backend, -47.25, -72.57, ['IMAGENES', 'CLIMA'])

    expect(query.status).toBe('parcial')
    expect(query.products.find((p) => p.product === 'IMG')).toMatchObject({ status: 'no_disponible', message: expect.stringMatching(/No se cobró/) })
    expect(query.chargedCredits).toBe(10)
    expect(await backend.credits.getBalance()).toBe(before - 10)
    expect((await backend.credits.listMovements()).at(-1)).toMatchObject({ type: 'devolucion', credits: 30, queryId: query.id })
  })

  it('serves the same area again from the cache', async () => {
    const backend = createMockServer({ latencyMs: 0, timing: FAST, signedInAs: 'admin' })
    await runQuery(backend, -33.44, -70.63, ['CLIMA'])
    const { query } = await runQuery(backend, -33.44, -70.63, ['CLIMA'])
    expect(query.products.every((p) => p.status === 'desde_cache')).toBe(true)
    // Same price from the cache (ES2 report, section 2).
    expect(query.chargedCredits).toBe(10)
  })
})
