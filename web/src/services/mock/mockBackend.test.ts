import { describe, expect, it } from 'vitest'
import type { SignUpInput } from '../../domain/signup'
import { squareAround, toGeoJsonPolygon } from '../../utils/area'
import { AuthError, SignUpRejectedError } from '../contracts'
import { createMockServer, SAMPLE_PASSWORD } from './mockBackend'

const server = (signedInAs: 'usuario' | 'admin_org' | 'admin' | null = null) => createMockServer({ latencyMs: 0, signedInAs })

const PERSON: SignUpInput = {
  accountType: 'persona',
  userType: 'normal',
  name: 'Valentina Soto',
  email: 'valentina.soto@example.cl',
  password: 'unaclavelarga',
}

describe('sample accounts', () => {
  it.each([
    ['usuario', 50],
    ['admin_org', 141],
    ['admin', 950],
  ] as const)('the %s balance is the sum of its movements', async (role, expected) => {
    const backend = server(role)
    const movements = await backend.credits.listMovements()
    expect(await backend.credits.getBalance()).toBe(expected)
    expect(movements.reduce((sum, movement) => sum + movement.credits, 0)).toBe(expected)
  })

  it('prices consumption with the quote function', async () => {
    const movements = await server('admin_org').credits.listMovements()
    // Full report on 81 km² over the 7.79-year notebook period (factor 0.97): 159, not 80 × 2.
    expect(movements.find((movement) => movement.type === 'consumo')?.credits).toBe(-159)
  })

  it('gives organisation members a monthly cap', async () => {
    expect(await server('admin_org').auth.getProfile()).toMatchObject({ role: 'admin_org', monthlyCap: 200 })
  })
})

describe('sign in (CU-02)', () => {
  it('opens a session with the right password', async () => {
    const backend = server()
    expect(await backend.auth.getSession()).toBeNull()
    const profile = await backend.auth.signIn('camila.fuentes@example.cl', SAMPLE_PASSWORD)
    expect(profile.name).toBe('Camila Fuentes')
    expect(await backend.auth.getSession()).toMatchObject({ email: 'camila.fuentes@example.cl' })
  })

  it('CP-02: a wrong password gives an error and no session', async () => {
    const backend = server()
    await expect(backend.auth.signIn('camila.fuentes@example.cl', 'otra')).rejects.toEqual(new AuthError('credenciales_invalidas'))
    expect(await backend.auth.getSession()).toBeNull()
    await expect(backend.credits.getBalance()).rejects.toBeInstanceOf(AuthError)
  })

  it('answers an unknown e-mail like a wrong password', async () => {
    await expect(server().auth.signIn('nadie@example.cl', SAMPLE_PASSWORD)).rejects.toEqual(new AuthError('credenciales_invalidas'))
  })
})

describe('sign up (CU-01, CU-13, CU-14)', () => {
  it('CP-01: the account is created with package x, 100 credits, a welcome e-mail and a session', async () => {
    const backend = server()
    const { order } = await backend.auth.signUp(PERSON)
    expect(order).toMatchObject({ purpose: 'alta', packageId: 'x', amountClp: 13_000, gateway: 'flow', status: 'pendiente' })
    expect(await backend.auth.getSession()).toBeNull()

    await backend.simulatedGateway!.resolve(order.id, 'aprobar')

    expect(await backend.auth.getSession()).toMatchObject({ email: PERSON.email, role: 'usuario', userType: 'normal' })
    expect(await backend.credits.getBalance()).toBe(100)
    expect(await backend.credits.listMovements()).toEqual([
      expect.objectContaining({ type: 'compra', credits: 100, packageId: 'x', paymentReference: order.id }),
    ])
    expect(backend.mail!.sent()).toEqual([expect.objectContaining({ to: PERSON.email, subject: 'Bienvenida a GeoClick!' })])
  })

  it('leaves the account inactive when the payment is rejected', async () => {
    const backend = server()
    const { order } = await backend.auth.signUp(PERSON)
    await backend.simulatedGateway!.resolve(order.id, 'rechazar')
    await expect(backend.auth.signIn(PERSON.email, PERSON.password)).rejects.toEqual(new AuthError('cuenta_pendiente'))
    expect(backend.mail!.sent()).toEqual([])
  })

  it('makes the creator of an organisation its administrator, paying by Khipu', async () => {
    const backend = server()
    const { order } = await backend.auth.signUp({
      ...PERSON,
      accountType: 'organizacion',
      organizationName: 'Municipalidad de Ejemplo',
      rut: '76.123.456-0',
    })
    expect(order.gateway).toBe('khipu')
    await backend.simulatedGateway!.resolve(order.id, 'aprobar')
    expect(await backend.auth.getSession()).toMatchObject({ role: 'admin_org', organizationName: 'Municipalidad de Ejemplo' })
  })

  it('CU-14: rejects an organisation with an invalid RUT', async () => {
    const attempt = server().auth.signUp({ ...PERSON, accountType: 'organizacion', organizationName: 'Ejemplo', rut: '76.123.456-1' })
    await expect(attempt).rejects.toBeInstanceOf(SignUpRejectedError)
    await expect(attempt).rejects.toMatchObject({ issues: [expect.objectContaining({ field: 'rut' })] })
  })

  it('rejects an e-mail that already has an account', async () => {
    const attempt = server().auth.signUp({ ...PERSON, email: 'camila.fuentes@example.cl' })
    await expect(attempt).rejects.toMatchObject({ issues: [expect.objectContaining({ field: 'email' })] })
  })
})

describe('row-level security', () => {
  it('CP-13: an account cannot read another account’s query', async () => {
    const backend = server('admin')
    const area = toGeoJsonPolygon(squareAround({ lat: -33.44, lng: -70.63 }, 1))
    const query = await backend.queries.createQuery({
      area,
      request: { areaKm2: 4, dateFrom: '2025-10-31', dateTo: '2026-10-30', services: ['CLIMA'] },
    })
    await backend.auth.signIn('camila.fuentes@example.cl', SAMPLE_PASSWORD)
    expect(await backend.queries.getQuery(query.id)).toBeNull()
    expect((await backend.queries.listQueries()).map((q) => q.id)).toEqual(['q-0011', 'q-0007'])
  })
})

describe('history (CU-07)', () => {
  it('lists each sample query with the credits its movement took', async () => {
    const backend = server('usuario')
    const queries = await backend.queries.listQueries()
    const movements = await backend.credits.listMovements()
    for (const query of queries) {
      expect(query.status).toBe('completada')
      expect(movements.find((m) => m.queryId === query.id)?.credits).toBe(-query.chargedCredits!)
    }
  })
})

describe('user type (CU-12)', () => {
  it('lets a normal user become advanced', async () => {
    const backend = server('usuario')
    expect(await backend.auth.setUserType('avanzado')).toMatchObject({ userType: 'avanzado' })
    expect(await backend.auth.getProfile()).toMatchObject({ userType: 'avanzado' })
  })
})
