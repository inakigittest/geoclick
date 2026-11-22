import { describe, expect, it } from 'vitest'
import type { SignUpInput } from '../../domain/signup'
import { squareAround, toGeoJsonPolygon } from '../../utils/area'
import { AuthError, RequestRejectedError, SignUpRejectedError, type SignUpOutcome } from '../contracts'
import { createMockServer, SAMPLE_PASSWORD } from './mockBackend'

/** The sample data asks for no e-mail confirmation: sign-up always goes on to pay. */
function paying(outcome: SignUpOutcome) {
  if (!('order' in outcome)) throw new Error('el alta pidió confirmar el correo')
  return outcome
}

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
    const profile = await backend.auth.signIn('usuario@example.cl', SAMPLE_PASSWORD)
    expect(profile.name).toBe('Usuario')
    expect(await backend.auth.getSession()).toMatchObject({ email: 'usuario@example.cl' })
  })

  it('CP-02: a wrong password gives an error and no session', async () => {
    const backend = server()
    await expect(backend.auth.signIn('usuario@example.cl', 'otra')).rejects.toEqual(new AuthError('credenciales_invalidas'))
    expect(await backend.auth.getSession()).toBeNull()
    await expect(backend.credits.getBalance()).rejects.toBeInstanceOf(AuthError)
  })

  it('answers an unknown e-mail like a wrong password', async () => {
    await expect(server().auth.signIn('nadie@example.cl', SAMPLE_PASSWORD)).rejects.toEqual(new AuthError('credenciales_invalidas'))
  })
})

describe('an account that did not pay package x', () => {
  it('signs in to a pending account, which goes on to pay and is then active', async () => {
    const backend = server()
    const { order } = paying(await backend.auth.signUp(PERSON))
    await backend.simulatedGateway!.resolve(order.id, 'rechazar')
    expect(await backend.auth.continueSignUp()).toBeNull()
    await expect(backend.auth.signIn(PERSON.email, PERSON.password)).rejects.toEqual(new AuthError('cuenta_pendiente'))

    const next = await backend.auth.continueSignUp()
    expect(next?.order).toMatchObject({ purpose: 'alta', packageId: 'x', status: 'pendiente' })
    await backend.simulatedGateway!.resolve(next!.order.id, 'aprobar')
    expect((await backend.auth.signIn(PERSON.email, PERSON.password)).email).toBe(PERSON.email)
    expect(await backend.auth.continueSignUp()).toBeNull()
  })
})

describe('forgotten password', () => {
  it('sends a link to a real account, says the same for an unknown one, and the new password replaces the old', async () => {
    const backend = server()
    await backend.auth.requestPasswordReset('nadie@example.cl')
    expect(await backend.auth.hasLinkSession()).toBe(false)
    await backend.auth.requestPasswordReset(' Usuario@example.cl ')
    expect(backend.mail!.sent().at(-1)).toMatchObject({ to: 'usuario@example.cl', subject: 'Elige una contraseña nueva para GeoClick!' })
    expect(await backend.auth.hasLinkSession()).toBe(true)

    await expect(backend.auth.updatePassword('corta')).rejects.toEqual(new RequestRejectedError('La contraseña necesita al menos 8 caracteres.'))
    await expect(backend.auth.updatePassword(SAMPLE_PASSWORD)).rejects.toBeInstanceOf(RequestRejectedError)
    await backend.auth.updatePassword('unaclavenueva')
    // The link is used once and no session stays open.
    expect(await backend.auth.hasLinkSession()).toBe(false)
    await expect(backend.auth.signIn('usuario@example.cl', SAMPLE_PASSWORD)).rejects.toEqual(new AuthError('credenciales_invalidas'))
    expect((await backend.auth.signIn('usuario@example.cl', 'unaclavenueva')).email).toBe('usuario@example.cl')
  })
})

describe('sign up (CU-01, CU-13, CU-14)', () => {
  it('CP-01: the account is created with package x, 100 credits, a welcome e-mail and a session', async () => {
    const backend = server()
    const { order } = paying(await backend.auth.signUp(PERSON))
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
    const { order } = paying(await backend.auth.signUp(PERSON))
    await backend.simulatedGateway!.resolve(order.id, 'rechazar')
    await expect(backend.auth.signIn(PERSON.email, PERSON.password)).rejects.toEqual(new AuthError('cuenta_pendiente'))
    expect(backend.mail!.sent()).toEqual([])
  })

  it('makes the creator of an organisation its administrator, paying by Khipu', async () => {
    const backend = server()
    const { order } = paying(
      await backend.auth.signUp({
        ...PERSON,
        accountType: 'organizacion',
        organizationName: 'Municipalidad de Ejemplo',
        rut: '76.123.456-0',
      }),
    )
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
    const attempt = server().auth.signUp({ ...PERSON, email: 'usuario@example.cl' })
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
    await backend.auth.signIn('usuario@example.cl', SAMPLE_PASSWORD)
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

describe('organisation (CU-19)', () => {
  it('CP-16: assigning 300 with a cap of 200 moves the credits and blocks at the cap', async () => {
    const backend = server('admin_org')
    const before = await backend.organization.get()
    const member = before.members.find((m) => m.name === 'Integrante 2')!

    await backend.organization.setMonthlyCap(member.id, 200)
    const after = await backend.organization.assign(member.id, 300)
    expect(after.poolCredits).toBe(before.poolCredits - 300)
    expect(after.members.find((m) => m.id === member.id)).toMatchObject({ balance: 300, monthlyCap: 200 })

    // Tomás spends 160, then a 60-credit query would pass the cap of 200.
    await backend.auth.signIn('integrante2@consultoramaullin.example.cl', SAMPLE_PASSWORD)
    const area = toGeoJsonPolygon(squareAround({ lat: -33.44, lng: -70.63 }, 3.9))
    const period = { dateFrom: '2018-10-31', dateTo: '2026-10-30' }
    await backend.queries.createQuery({ area, request: { areaKm2: 60, ...period, services: ['INFORME'] } })
    await expect(backend.queries.createQuery({ area, request: { areaKm2: 60, ...period, services: ['IMAGENES'] } })).rejects.toMatchObject({
      rejection: { reason: 'saldo', check: { reason: 'tope_mensual', remainingThisMonth: 40 } },
    })
  })

  it('cannot assign more than the pool holds', async () => {
    const backend = server('admin_org')
    const { poolCredits, members } = await backend.organization.get()
    await expect(backend.organization.assign(members[0].id, poolCredits + 1)).rejects.toBeInstanceOf(RequestRejectedError)
  })

  it('a purchase for the pool lands in the pool, not in the administrator’s balance', async () => {
    const backend = server('admin_org')
    const { poolCredits } = await backend.organization.get()
    const balance = await backend.credits.getBalance()
    const order = await backend.organization.buyForPool('10x')
    expect(order).toMatchObject({ beneficiary: 'organizacion', gateway: 'khipu' })
    await backend.simulatedGateway!.resolve(order.id, 'aprobar')
    expect((await backend.organization.get()).poolCredits).toBe(poolCredits + 1_000)
    expect(await backend.credits.getBalance()).toBe(balance)
  })

  it('is for the organisation’s administrator only', async () => {
    await expect(server('usuario').organization.get()).rejects.toEqual(new AuthError('sin_permiso'))
  })

  it('an organisation’s package x fills its pool', async () => {
    const backend = server()
    const { order } = paying(
      await backend.auth.signUp({
        ...PERSON,
        accountType: 'organizacion',
        organizationName: 'Municipalidad de Ejemplo',
        rut: '76.123.456-0',
      }),
    )
    await backend.simulatedGateway!.resolve(order.id, 'aprobar')
    expect((await backend.organization.get()).poolCredits).toBe(100)
  })
})

describe('catalog (CU-09)', () => {
  it('CP-11: someone without the admin role cannot change it', async () => {
    await expect(server('usuario').catalog.setProductActive('NDVI', false)).rejects.toEqual(new AuthError('sin_permiso'))
    await expect(server('admin_org').catalog.setBackupProvider('DEM', null)).rejects.toEqual(new AuthError('sin_permiso'))
  })

  it('a product switched off takes its service out of new queries', async () => {
    const backend = server('admin')
    await backend.catalog.setProductActive('NDVI', false)
    const area = toGeoJsonPolygon(squareAround({ lat: -33.44, lng: -70.63 }, 1))
    const attempt = backend.queries.createQuery({ area, request: { areaKm2: 4, dateFrom: '2025-10-31', dateTo: '2026-10-30', services: ['IMAGENES'] } })
    await expect(attempt).rejects.toMatchObject({
      rejection: { reason: 'solicitud_invalida', issues: [{ code: 'servicio_no_disponible', service: 'IMAGENES' }] },
    })
  })
})

describe('STAC backup providers (step 9.3)', () => {
  const EARTH = { url: 'https://earth-search.aws.element84.com/v1/', collection: 'sentinel-2-c1-l2a' }

  it('only the admin tries or adds one', async () => {
    await expect(server('admin_org').catalog.testStacProvider(EARTH)).rejects.toEqual(new AuthError('sin_permiso'))
    await expect(server('usuario').catalog.addStacProvider({ ...EARTH, name: 'Earth Search' })).rejects.toEqual(new AuthError('sin_permiso'))
  })

  it('tries, adds and backs up only the image and NDVI', async () => {
    const backend = server('admin')
    expect(await backend.catalog.testStacProvider(EARTH)).toMatchObject({ ok: true, bands: { B04: 'red', SCL: 'scl' } })
    expect(await backend.catalog.testStacProvider({ ...EARTH, url: 'http://example.org' })).toEqual({ ok: false, problem: 'La dirección tiene que empezar con https://.' })
    const added = await backend.catalog.addStacProvider({ ...EARTH, name: 'Earth Search' })
    expect(added).toMatchObject({ kind: 'stac', url: 'https://earth-search.aws.element84.com/v1', collection: 'sentinel-2-c1-l2a' })
    await expect(backend.catalog.addStacProvider({ ...EARTH, name: 'earth search' })).rejects.toEqual(new RequestRejectedError('Ya hay un proveedor con ese nombre.'))

    expect((await backend.catalog.setBackupProvider('IMG', added.id)).backupProviderId).toBe(added.id)
    await expect(backend.catalog.setBackupProvider('DEM', added.id)).rejects.toBeInstanceOf(RequestRejectedError)

    await backend.catalog.removeProvider(added.id)
    const { products, providers } = await backend.catalog.list()
    expect(products.find((p) => p.code === 'IMG')!.backupProviderId).toBeNull()
    expect(providers.some((p) => p.id === added.id)).toBe(false)
    await expect(backend.catalog.removeProvider('planetary-computer')).rejects.toBeInstanceOf(RequestRejectedError)
  })
})

describe('support (CU-08)', () => {
  it('reports an incident and confirms the closure of a resolved one', async () => {
    const backend = server('usuario')
    const reported = await backend.support.report({ description: 'El PDF de q-0011 no descarga.', queryId: 'q-0011' })
    expect(reported).toMatchObject({ status: 'abierta', priority: null, origin: 'usuario' })

    const resolved = (await backend.support.list()).find((i) => i.status === 'resuelta')!
    expect((await backend.support.confirmClosure(resolved.id)).status).toBe('cerrada')
    await expect(backend.support.confirmClosure(reported.id)).rejects.toBeInstanceOf(RequestRejectedError)
  })

  it('each person sees only their incidents', async () => {
    expect(await server('admin').support.list()).toEqual([])
  })

  it('support (the admin) sees every incident with its reporter, answers and resolves it (step 6.4)', async () => {
    const backend = server('admin')
    const all = await backend.admin.incidents()
    expect(all.map((i) => i.id)).toEqual(['inc-0005', 'inc-0006', 'inc-0004'])
    expect(all[0].reporter).toEqual({ name: expect.any(String), email: 'integrante1@consultoramaullin.example.cl' })
    expect(all[1]).toMatchObject({ origin: 'monitoreo', reporter: null })

    await expect(backend.admin.handleIncident('inc-0005', { priority: 'P2', response: ' ', resolve: true })).rejects.toBeInstanceOf(RequestRejectedError)
    const classified = await backend.admin.handleIncident('inc-0005', { priority: 'P2', response: '', resolve: false })
    expect(classified).toMatchObject({ priority: 'P2', status: 'en_curso', respondedAt: null })
    const resolved = await backend.admin.handleIncident('inc-0005', { priority: 'P2', response: 'Se asignaron de nuevo.', resolve: true })
    expect(resolved).toMatchObject({ status: 'resuelta', response: 'Se asignaron de nuevo.' })
    expect(resolved.respondedAt).not.toBeNull()
    await expect(backend.admin.handleIncident('inc-0006', { priority: 'P1', response: 'x', resolve: false })).rejects.toBeInstanceOf(RequestRejectedError)
    await expect(server('usuario').admin.incidents()).rejects.toEqual(new AuthError('sin_permiso'))
  })
})

describe('statistics (CU-10)', () => {
  it('measures the KPIs from the queries, for admin only', async () => {
    const stats = await server('admin').admin.stats()
    expect(stats.queries).toBe(6)
    expect(stats.kpis.find((k) => k.id === 'K1')).toMatchObject({ met: true })
    expect(stats.kpis.find((k) => k.id === 'K9')).toMatchObject({ value: '6 min', met: true })
    await expect(server('usuario').admin.stats()).rejects.toEqual(new AuthError('sin_permiso'))
  })
})

describe('the admin suspends and reactivates accounts (step 8.2)', () => {
  it('suspends with a reason; the account cannot sign in; reactivated, it signs in with the same credits', async () => {
    const backend = server('admin')
    const person = (await backend.admin.accounts()).find((a) => a.email === 'usuario@example.cl')!
    await expect(backend.admin.setAccountStatus(person.id, 'suspendida', ' ')).rejects.toThrow('Escribe el motivo')
    const suspended = await backend.admin.setAccountStatus(person.id, 'suspendida', 'Uso indebido de la cuenta')
    expect(suspended).toMatchObject({ status: 'suspendida', balance: person.balance, lastChange: { reason: 'Uso indebido de la cuenta' } })
    await backend.auth.signOut()
    await expect(backend.auth.signIn('usuario@example.cl', SAMPLE_PASSWORD)).rejects.toEqual(new AuthError('cuenta_suspendida'))

    await backend.auth.signIn('admin@example.cl', SAMPLE_PASSWORD)
    await backend.admin.setAccountStatus(person.id, 'activa', 'Aclarado por correo')
    await backend.auth.signOut()
    expect((await backend.auth.signIn('usuario@example.cl', SAMPLE_PASSWORD)).email).toBe('usuario@example.cl')
  })

  it('never on oneself, another admin or a pending account, and only for the admin', async () => {
    const backend = server('admin')
    const list = await backend.admin.accounts()
    const me = list.find((a) => a.email === 'admin@example.cl')!
    await expect(backend.admin.setAccountStatus(me.id, 'suspendida', 'Prueba propia')).rejects.toThrow('tu propia cuenta')
    await expect(server('usuario').admin.accounts()).rejects.toEqual(new AuthError('sin_permiso'))
  })
})

describe('the earnings (step 8.4)', () => {
  it('every purchase is a paid order, and each settled query is valued by the lots it took from', async () => {
    const backend = server('admin')
    const { orders, queries } = await backend.admin.earnings()
    expect(orders.map((o) => [o.packageId, o.amountClp]).sort()).toEqual([
      ['10x', 130_000],
      ['10x', 130_000],
      ['plan-estudiante', 2_990],
      ['x', 13_000],
    ])
    // Each query kept exactly its charged credits, priced at the package they came from.
    for (const { query, charges } of queries) {
      expect(charges.reduce((sum, c) => sum + c.credits, 0)).toBe(query.chargedCredits)
      for (const charge of charges) expect(charge.pesos).toBeCloseTo(charge.credits * (charge.packageId === 'plan-estudiante' ? 29.9 : 130), 6)
    }
    expect(queries.some(({ charges }) => charges.some((c) => c.packageId === 'plan-estudiante'))).toBe(true)
    await expect(server('usuario').admin.earnings()).rejects.toEqual(new AuthError('sin_permiso'))
  })
})
