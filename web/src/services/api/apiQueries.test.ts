import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { queryRejectionMessage } from '../../components/query/issueMessages'
import { tableFor } from '../../domain/tables'
import type { Quote } from '../../domain/types'
import { AuthError, QueryRejectedError, RequestRejectedError } from '../contracts'
import { apiFailure, createBackendOn, toQuery, type QueryRow } from './apiBackend'

const ID = '75926671-0b08-4c0b-906f-636906f52bbb'
const AREA = { type: 'Polygon' as const, coordinates: [[[-70.64, -33.43], [-70.62, -33.43], [-70.62, -33.4466], [-70.64, -33.4466], [-70.64, -33.43]]] }

const QUOTE = {
  areaKm2: 3.42,
  areaFactor: 1,
  subtotalCredits: 50,
  totalCredits: 50,
  lines: [
    { task: 'opticalRecent', products: ['IMG', 'NDVI'], group: 'rapida', credits: 30 },
    { task: 'terrain', products: ['DEM', 'COB'], group: 'rapida', credits: 20 },
  ],
} as unknown as Quote

function row(changes: Partial<QueryRow> = {}): QueryRow {
  return {
    id: ID,
    area: AREA,
    area_km2: 3.42,
    fecha_desde: '2025-10-16',
    fecha_hasta: '2026-10-15',
    comparar_desde: null,
    comparar_hasta: null,
    servicios: ['IMAGENES', 'TERRENO'],
    estado: 'pendiente',
    cotizacion: QUOTE,
    creditos_reservados: 50,
    creditos_cobrados: null,
    creada_en: '2026-10-31T12:00:00+00:00',
    terminada_en: null,
    // The database's own order, not the quote's.
    consulta_producto: [
      { estado: 'pendiente', mensaje_error: null, producto: { codigo: 'DEM', tarea_codigo: 'terrain' } },
      { estado: 'pendiente', mensaje_error: null, producto: { codigo: 'COB', tarea_codigo: 'terrain' } },
      { estado: 'no_disponible', mensaje_error: 'Sin imágenes despejadas', producto: { codigo: 'IMG', tarea_codigo: 'opticalRecent' } },
      { estado: 'pendiente', mensaje_error: null, producto: { codigo: 'NDVI', tarea_codigo: 'opticalRecent' } },
    ],
    ...changes,
  }
}

describe('a consulta row as a Query', () => {
  it('keeps the quote and lists the products in its order', () => {
    const query = toQuery(row())
    expect(query).toMatchObject({ id: ID, status: 'pendiente', reservedCredits: 50, chargedCredits: null, quote: QUOTE, area: AREA })
    expect(query.request).toEqual({ areaKm2: 3.42, dateFrom: '2025-10-16', dateTo: '2026-10-15', services: ['IMAGENES', 'TERRENO'] })
    expect(query.products.map((p) => [p.product, p.status])).toEqual([
      ['IMG', 'no_disponible'],
      ['NDVI', 'pendiente'],
      ['DEM', 'pendiente'],
      ['COB', 'pendiente'],
    ])
    expect(query.products[0].message).toBe('Sin imágenes despejadas')
  })

  it('carries the comparison window', () => {
    expect(toQuery(row({ comparar_desde: '2023-09-01', comparar_hasta: '2023-10-31' })).request.compare).toEqual({ dateFrom: '2023-09-01', dateTo: '2023-10-31' })
  })
})

describe('API errors', () => {
  const body = (detail: object) => ({ detail })

  it('a problem with the request becomes the rejection the screen explains', () => {
    const error = apiFailure(422, body({ codigo: 'solicitud_invalida', mensaje: '…', issues: [{ code: 'fuera_de_chile', outsideKm2: 3.4 }] }))
    expect(error).toBeInstanceOf(QueryRejectedError)
    expect((error as QueryRejectedError).rejection).toEqual({ reason: 'solicitud_invalida', issues: [{ code: 'fuera_de_chile', outsideKm2: 3.4 }] })
  })

  it('balance and monthly cap carry what is missing', () => {
    const balance = apiFailure(402, body({ codigo: 'saldo_insuficiente', mensaje: '…', missingCredits: 30 })) as QueryRejectedError
    expect(balance.rejection).toEqual({ reason: 'saldo', check: { ok: false, reason: 'saldo_insuficiente', missingCredits: 30 } })
    const cap = apiFailure(402, body({ codigo: 'tope_mensual', mensaje: '…', remainingThisMonth: 10 })) as QueryRejectedError
    expect(cap.rejection).toEqual({ reason: 'saldo', check: { ok: false, reason: 'tope_mensual', remainingThisMonth: 10 } })
  })

  it('session and account problems are AuthErrors', () => {
    expect(apiFailure(401, body({ codigo: 'sesion_vencida', mensaje: '…' }))).toEqual(new AuthError('sin_sesion'))
    expect(apiFailure(403, body({ codigo: 'cuenta_inactiva', mensaje: '…' }))).toEqual(new AuthError('cuenta_pendiente'))
  })

  it('anything else shows the API\'s own sentence, or a plain error', () => {
    const down = apiFailure(503, body({ codigo: 'catalogo_no_disponible', mensaje: 'No se pudo revisar el catálogo de imágenes.' }))
    expect(down).toBeInstanceOf(RequestRejectedError)
    expect(down.message).toBe('No se pudo revisar el catálogo de imágenes.')
    // A body FastAPI itself rejected: a list, not our detail.
    expect(apiFailure(422, { detail: [{ loc: ['body'], msg: 'Field required' }] })).not.toBeInstanceOf(QueryRejectedError)
    expect(apiFailure(500, null)).toBeInstanceOf(Error)
  })
})

describe('the rejection in words', () => {
  it('names the source, the window and the task when there are no scenes (CU-17)', () => {
    const text = queryRejectionMessage({
      reason: 'solicitud_invalida',
      issues: [{ code: 'sin_imagenes', task: 'opticalRecent', source: 'Sentinel-2 L2A', dateFrom: '2026-10-12', dateTo: '2026-10-13', comparison: false }],
    })
    expect(text).toBe('No hay escenas de Sentinel-2 L2A entre 12-10-2026 y 13-10-2026 para «Imagen Sentinel-2 y NDVI». Amplía las fechas; no se cobró.')
  })

  it('says when it is the comparison window', () => {
    const text = queryRejectionMessage({
      reason: 'solicitud_invalida',
      issues: [{ code: 'sin_imagenes', task: 'opticalRecent', source: 'Sentinel-2 L2A', dateFrom: '2023-09-01', dateTo: '2023-10-31', comparison: true }],
    })
    expect(text).toContain('en el período de comparación, entre 01-09-2023 y 31-10-2023')
  })

  it('uses the same sentences as the form for the area (CP-04, CP-05) and the balance', () => {
    expect(queryRejectionMessage({ reason: 'solicitud_invalida', issues: [{ code: 'area_excede_tipo', limitKm2: 25, upgradeTo: 'avanzado' }] })).toMatch(
      /^Supera el máximo de una cuenta normal \(25 km²\)/,
    )
    expect(queryRejectionMessage({ reason: 'solicitud_invalida', issues: [{ code: 'fuera_de_chile', outsideKm2: 3.42 }] })).toMatch(/fuera de Chile continental/)
    expect(queryRejectionMessage({ reason: 'saldo', check: { ok: false, reason: 'saldo_insuficiente', missingCredits: 30 } })).toBe(
      'Te faltan 30 créditos para esta consulta.',
    )
  })
})

// --- the backend's queries, with fetch and Supabase replaced --------------------------

type Handler = (...args: unknown[]) => void

function fakeSupabase(token: string | null) {
  const handlers: Handler[] = []
  const channel = {
    on: (_type: string, _filter: object, handler: Handler) => {
      handlers.push(handler)
      return channel
    },
    subscribe: () => channel,
  }
  const client = {
    auth: { getSession: async () => ({ data: { session: token ? { access_token: token, user: { id: 'u' } } : null } }) },
    channel: vi.fn(() => channel),
    removeChannel: vi.fn(async () => 'ok'),
  }
  return { client: client as unknown as SupabaseClient, handlers, raw: client }
}

function answer(status: number, json: unknown) {
  return new Response(JSON.stringify(json), { status, headers: { 'Content-Type': 'application/json' } })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('queries through the API', () => {
  it('createQuery posts the area and request with the session token', async () => {
    const fetchMock = vi.fn(async () => answer(201, toQuery(row())))
    vi.stubGlobal('fetch', fetchMock)
    const backend = createBackendOn(fakeSupabase('jwt-de-prueba').client as never)
    const request = { areaKm2: 3.4, dateFrom: '2025-10-16', dateTo: '2026-10-15', services: ['IMAGENES' as const, 'TERRENO' as const] }
    const query = await backend.queries.createQuery({ area: AREA, request })
    expect(query.id).toBe(ID)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/consultas')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jwt-de-prueba')
    expect(JSON.parse(init.body as string)).toEqual({ area: AREA, request })
  })

  it('a rejection from the API reaches the screen as QueryRejectedError', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer(402, { detail: { codigo: 'saldo_insuficiente', mensaje: '…', missingCredits: 30 } })))
    const backend = createBackendOn(fakeSupabase('jwt').client as never)
    await expect(backend.queries.createQuery({ area: AREA, request: { areaKm2: 3, dateFrom: '2025-10-16', dateTo: '2026-10-15', services: ['INFORME'] } })).rejects.toBeInstanceOf(
      QueryRejectedError,
    )
  })

  it('without a session nothing is sent', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const backend = createBackendOn(fakeSupabase(null).client as never)
    await expect(backend.queries.getQuery(ID)).rejects.toEqual(new AuthError('sin_sesion'))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('getQuery: 404 (someone else\'s, CP-13) and a non-id are null', async () => {
    const fetchMock = vi.fn(async () => answer(404, { detail: { codigo: 'consulta_no_existe', mensaje: '…' } }))
    vi.stubGlobal('fetch', fetchMock)
    const backend = createBackendOn(fakeSupabase('jwt').client as never)
    expect(await backend.queries.getQuery(ID)).toBeNull()
    expect(await backend.queries.getQuery('q-0001')).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('Realtime: a change to the query or a product reloads it; unsubscribing closes the channel', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer(200, toQuery(row({ estado: 'procesando' })))))
    const supabase = fakeSupabase('jwt')
    const backend = createBackendOn(supabase.client as never)
    const seen: string[] = []
    const stop = backend.events.subscribeToQuery(ID, (query) => seen.push(query.status))
    expect(supabase.raw.channel).toHaveBeenCalledWith(`consulta:${ID}`)
    expect(supabase.handlers).toHaveLength(2)
    supabase.handlers[1]()
    await vi.waitFor(() => expect(seen).toEqual(['procesando']))
    stop()
    expect(supabase.raw.removeChannel).toHaveBeenCalledTimes(1)
  })
})

describe('downloading a product table through the API', () => {
  it('builds the CSV from the figures the API delivered, like the mock', async () => {
    const delivered = toQuery(row({ estado: 'completada' }))
    delivered.products = delivered.products.map((p) =>
      p.product === 'DEM'
        ? { ...p, status: 'listo', data: { kind: 'terreno', elevationM: { min: 563.1, median: 580.5, max: 627.5 }, slopeMedianDeg: 2.8, slopeClasses: [{ label: '0–5°', km2: 2.667 }] } }
        : p,
    )
    vi.stubGlobal('fetch', vi.fn(async () => answer(200, delivered)))
    const backend = createBackendOn(fakeSupabase('jwt').client as never)
    const file = await backend.storage.getTableUrl(ID, 'DEM')
    expect(file?.fileName).toBe('terreno_resumen.csv')
    expect(tableFor(delivered.products.find((p) => p.product === 'DEM')!)?.rows).toContainEqual(['elevacion_maxima', 627.5, 'm'])
    // A product without figures (the image) has no table.
    expect(await backend.storage.getTableUrl(ID, 'IMG')).toBeNull()
  })
})
