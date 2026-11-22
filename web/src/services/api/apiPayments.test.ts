import { afterEach, describe, expect, it, vi } from 'vitest'
import { RequestRejectedError } from '../contracts'
import { createBackendOn } from './apiBackend'

const ORDER = '1b4e28ba-2fa1-11d2-883f-0016d3cca427'

/** An orden_pago row as PostgREST returns it. */
const row = (changes: Record<string, unknown> = {}) => ({
  id: ORDER,
  proposito: 'recarga',
  beneficiario: 'cuenta',
  creditos: 100,
  monto_clp: 13000,
  pasarela: 'flow',
  modo: 'sandbox',
  estado: 'pendiente',
  url_pago: null,
  creada_en: '2026-11-22T12:00:00Z',
  expira_en: '2026-11-22T12:15:00Z',
  paquete: { codigo: 'x' },
  ...changes,
})

/** Supabase with crear_orden and the order's read; the read gives the URL the API stored, if it stored one. */
function fakeSupabase(created: ReturnType<typeof row>, stored: () => string | null) {
  const query = {
    select: () => query,
    eq: () => query,
    single: async () => ({ data: { ...created, url_pago: stored() }, error: null }),
  }
  return {
    auth: { getSession: async () => ({ data: { session: { access_token: 'jwt', user: { id: 'u' } } } }) },
    rpc: vi.fn(async () => ({ data: created, error: null })),
    from: () => query,
  }
}

const answer = (status: number, json: unknown) => new Response(JSON.stringify(json), { status, headers: { 'Content-Type': 'application/json' } })

afterEach(() => vi.unstubAllGlobals())

describe('paying with a real gateway (step 10.3)', () => {
  it('an order in Flow sandbox gets its page from the API before the browser goes there', async () => {
    let stored: string | null = null
    const fetchMock = vi.fn(async () => {
      stored = 'https://sandbox.flow.cl/app/web/pay.php?token=T1'
      return answer(200, { url: stored })
    })
    vi.stubGlobal('fetch', fetchMock)
    const backend = createBackendOn(fakeSupabase(row(), () => stored) as never)
    const order = await backend.payments.createOrder('x')
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect([url, init.method]).toEqual([`/api/pagos/${ORDER}/iniciar`, 'POST'])
    expect(order).toMatchObject({ mode: 'sandbox', paymentUrl: 'https://sandbox.flow.cl/app/web/pay.php?token=T1' })
  })

  it('a simulated order asks the API nothing', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const backend = createBackendOn(fakeSupabase(row({ modo: 'simulado', url_pago: `/pago/simulado/${ORDER}` }), () => `/pago/simulado/${ORDER}`) as never)
    expect((await backend.payments.createOrder('x')).paymentUrl).toBe(`/pago/simulado/${ORDER}`)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('Flow down reaches the screen in the API’s words', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer(502, { detail: { codigo: 'pasarela_no_disponible', mensaje: 'No se pudo conectar con Flow. Intenta de nuevo en unos minutos; no se cobró nada.' } })))
    const backend = createBackendOn(fakeSupabase(row(), () => null) as never)
    await expect(backend.payments.createOrder('x')).rejects.toEqual(new RequestRejectedError('No se pudo conectar con Flow. Intenta de nuevo en unos minutos; no se cobró nada.'))
  })
})
