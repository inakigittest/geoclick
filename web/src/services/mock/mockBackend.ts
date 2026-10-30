import { spentInMonth } from '../../domain/credits'
import { checkBalance, quoteRequest, validateRequest } from '../../domain/effort'
import { CREDIT_PACKAGES, SIGNUP_PACKAGE_ID } from '../../domain/pricing'
import { normalizeRut } from '../../domain/rut'
import { validateSignUp } from '../../domain/signup'
import type { CreditMovement, ProductResult, Profile, Query, QueryRequest, Role, ServiceCode, TaskId } from '../../domain/types'
import { calculateAreaKm2, squareAround, toGeoJsonPolygon } from '../../utils/area'
import {
  AuthError,
  QueryRejectedError,
  SignUpRejectedError,
  type AuthApi,
  type CreditsApi,
  type EventsApi,
  type PaymentsApi,
  type QueriesApi,
  type SimulatedGatewayApi,
  type StorageApi,
} from '../contracts'
import { createLedger, createMockGateway, type Ledger } from './mockPayments'
import { createMockProcessing, type ProcessingTiming } from './mockProcessing'

export interface SampleAccount {
  role: Role
  name: string
  email: string
  description: string
}

export interface SentEmail {
  to: string
  subject: string
  sentAt: string
}

export interface Backend {
  auth: AuthApi
  credits: CreditsApi
  payments: PaymentsApi
  queries: QueriesApi
  events: EventsApi
  storage: StorageApi
  /** Present only while payments are simulated. */
  simulatedGateway?: SimulatedGatewayApi
  /** Mock data only: the sample accounts and the password they share. */
  samples?: { accounts: SampleAccount[]; password: string }
  /** Mock data only: what the platform would have e-mailed. */
  mail?: { sent(): SentEmail[] }
}

/** The notebook test period (ES2 report, section 8). */
const PICHIQUILLAIPE_PERIOD = { dateFrom: '2019-01-01', dateTo: '2026-10-15' }
const PICHIQUILLAIPE = { lat: -41.540799, lng: -72.762291 }

/** Shared by the sample accounts, and shown on the sign-in page while data is mock. */
export const SAMPLE_PASSWORD = 'geoclick2026'

type StoredProfile = Omit<Profile, 'creditsThisMonth'>

/** A query a sample account made before; its area, price and movement all derive from it. */
interface PastQuery {
  id: string
  center: { lat: number; lng: number }
  halfSideKm: number
  services: ServiceCode[]
  period: { dateFrom: string; dateTo: string }
  createdAt: string
}

interface SampleAccountSeed {
  description: string
  profile: StoredProfile
  /** Purchases and assignments; consumption comes from the history. */
  credits: CreditMovement[]
  history: PastQuery[]
}

/** One sample account per role, so every screen can be reviewed without a backend. */
const SAMPLE_ACCOUNTS: Record<Role, SampleAccountSeed> = {
  usuario: {
    description: 'Persona, usuario normal',
    profile: {
      id: 'perfil-camila',
      name: 'Camila Fuentes',
      email: 'camila.fuentes@example.cl',
      accountType: 'persona',
      userType: 'normal',
      role: 'usuario',
    },
    credits: [{ id: 'mov-c1', type: 'compra', credits: 100, packageId: 'x', paymentReference: 'ord-sim-0001', createdAt: '2026-09-21T15:02:00-03:00' }],
    history: [
      {
        id: 'q-0007',
        center: { lat: -35.4264, lng: -71.6554 },
        halfSideKm: 1.55,
        services: ['IMAGENES'],
        period: { dateFrom: '2026-09-01', dateTo: '2026-09-30' },
        createdAt: '2026-10-02T10:41:00-03:00',
      },
      {
        id: 'q-0011',
        center: { lat: -40.5739, lng: -73.1335 },
        halfSideKm: 1.75,
        services: ['TERRENO'],
        period: { dateFrom: '2026-10-01', dateTo: '2026-10-13' },
        createdAt: '2026-10-14T17:20:00-03:00',
      },
    ],
  },
  admin_org: {
    description: 'Administrador de una organización',
    profile: {
      id: 'perfil-rodrigo',
      name: 'Rodrigo Vera',
      email: 'rvera@consultoramaullin.example.cl',
      accountType: 'organizacion',
      userType: 'avanzado',
      role: 'admin_org',
      organizationName: 'Consultora Maullín SpA',
      monthlyCap: 200,
    },
    credits: [{ id: 'mov-r1', type: 'asignacion', credits: 300, createdAt: '2026-10-01T09:00:00-03:00' }],
    history: [
      {
        id: 'q-0009',
        center: PICHIQUILLAIPE,
        halfSideKm: 4.47,
        services: ['INFORME'],
        period: PICHIQUILLAIPE_PERIOD,
        createdAt: '2026-10-08T11:15:00-03:00',
      },
    ],
  },
  admin: {
    description: 'Administrador de GeoClick!',
    profile: {
      id: 'perfil-inaki',
      name: 'Iñaki Azúa',
      email: 'inaki.azua@example.cl',
      accountType: 'persona',
      userType: 'avanzado',
      role: 'admin',
    },
    credits: [{ id: 'mov-i1', type: 'compra', credits: 1_000, packageId: '10x', paymentReference: 'ord-sim-0002', createdAt: '2026-09-15T12:00:00-03:00' }],
    history: [
      {
        id: 'q-0003',
        center: PICHIQUILLAIPE,
        halfSideKm: 2.49,
        services: ['EVENTOS'],
        period: PICHIQUILLAIPE_PERIOD,
        createdAt: '2026-10-20T16:30:00-03:00',
      },
    ],
  },
}

/** A past query as the API would return it, finished and charged, with its `consumo` movement. */
function pastQuery(past: PastQuery, products: (tasks: TaskId[]) => ProductResult[]): { query: Query; movement: CreditMovement } {
  const vertices = squareAround(past.center, past.halfSideKm)
  const request: QueryRequest = { areaKm2: calculateAreaKm2(vertices), ...past.period, services: past.services }
  const quote = quoteRequest(request)
  return {
    query: {
      id: past.id,
      request,
      area: toGeoJsonPolygon(vertices),
      status: 'completada',
      quote,
      reservedCredits: quote.totalCredits,
      chargedCredits: quote.totalCredits,
      products: products(quote.lines.map((line) => line.task)).map((product) => ({ ...product, status: 'listo' as const })),
      createdAt: past.createdAt,
      finishedAt: new Date(Date.parse(past.createdAt) + 6 * 60_000).toISOString(),
    },
    movement: { id: `mov-${past.id}`, type: 'consumo', credits: -quote.totalCredits, queryId: past.id, createdAt: past.createdAt },
  }
}

interface Account {
  profile: StoredProfile
  password: string
  /** Pending until the gateway confirms package x (P1). */
  status: 'pendiente_pago' | 'activa'
  rut?: string
  ledger: Ledger
}

/** Remembers which sample account is signed in across reloads; new accounts live until the page reloads. */
const SESSION_KEY = 'geoclick:sesion-ejemplo'

function readStoredSession(): string | null {
  try {
    return sessionStorage.getItem(SESSION_KEY)
  } catch {
    return null
  }
}

function storeSession(email: string | null) {
  try {
    if (email) sessionStorage.setItem(SESSION_KEY, email)
    else sessionStorage.removeItem(SESSION_KEY)
  } catch {
    // Without storage the session simply ends on reload.
  }
}

interface MockServerOptions {
  latencyMs?: number
  timing?: Partial<ProcessingTiming>
  /** Start signed in as this sample account instead of reading the stored session. */
  signedInAs?: Role | null
}

/**
 * The whole backend in memory: accounts and the session (Auth), credits,
 * the payment gateway, queries with their processing (queue, workers,
 * Realtime) and files (Storage). Each account sees only its own queries and
 * movements, as RLS will enforce (CP-13).
 */
export function createMockServer({ latencyMs = 300, timing, signedInAs }: MockServerOptions = {}): Backend {
  const wait = () => new Promise<void>((resolve) => setTimeout(resolve, latencyMs))
  const accounts = new Map<string, Account>()

  const outbox: SentEmail[] = []
  const queryOwners = new Map<string, string>()
  const processing = createMockProcessing({ timing })
  for (const seed of Object.values(SAMPLE_ACCOUNTS)) {
    const past = seed.history.map((item) => pastQuery(item, processing.initialProducts))
    const movements = [...seed.credits, ...past.map((item) => item.movement)].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
    const ledger = createLedger(movements)
    accounts.set(seed.profile.email, { profile: seed.profile, password: SAMPLE_PASSWORD, status: 'activa', ledger })
    for (const { query } of past) {
      queryOwners.set(query.id, seed.profile.id)
      processing.restore(query, { ledger })
    }
  }
  let querySequence = 20
  let accountSequence = 0

  const initialEmail = signedInAs === undefined ? readStoredSession() : signedInAs && SAMPLE_ACCOUNTS[signedInAs].profile.email
  let session: Account | null = (initialEmail && accounts.get(initialEmail)) || null

  function openSession(account: Account | null) {
    session = account
    // Only sample accounts survive a reload, so only they are remembered.
    const isSample = account && Object.values(SAMPLE_ACCOUNTS).some((s) => s.profile.email === account.profile.email)
    storeSession(isSample ? account.profile.email : null)
  }

  function requireSession(): Account {
    if (!session) throw new AuthError('sin_sesion')
    return session
  }

  function profileOf(account: Account): Profile {
    return { ...account.profile, creditsThisMonth: spentInMonth(account.ledger.list(), new Date()) }
  }

  const gateway = createMockGateway({
    // The gateway's confirmation (webhook): credits and the `compra` movement together.
    onPaid(order, ownerId) {
      const account = [...accounts.values()].find((candidate) => candidate.profile.id === ownerId)!
      account.ledger.record({ type: 'compra', credits: order.credits, packageId: order.packageId, paymentReference: order.id })
      if (order.purpose === 'alta' && account.status === 'pendiente_pago') {
        // P1 step 4: activate the account, welcome e-mail, open the session.
        account.status = 'activa'
        outbox.push({ to: account.profile.email, subject: 'Bienvenida a GeoClick!', sentAt: new Date().toISOString() })
        openSession(account)
      }
    },
  })

  const auth: AuthApi = {
    async getSession() {
      await wait()
      return session ? profileOf(session) : null
    },

    async signIn(email, password) {
      await wait()
      const account = accounts.get(email.trim().toLowerCase())
      // The same answer for an unknown e-mail and a wrong password (CP-02).
      if (!account || account.password !== password) throw new AuthError('credenciales_invalidas')
      if (account.status !== 'activa') throw new AuthError('cuenta_pendiente')
      openSession(account)
      return profileOf(account)
    },

    async signUp(input) {
      await wait()
      const issues = validateSignUp(input)
      const email = input.email.trim().toLowerCase()
      const existing = accounts.get(email)
      if (existing?.status === 'activa') issues.push({ field: 'email', message: 'Ya hay una cuenta con este correo. Ingresa con él.' })
      const rut = input.rut ? normalizeRut(input.rut) : null
      if (rut && [...accounts.values()].some((account) => account.rut === rut && account.status === 'activa')) {
        issues.push({ field: 'rut', message: 'Ya hay una organización con este RUT.' })
      }
      if (issues.length > 0) throw new SignUpRejectedError(issues)

      // A visitor who abandoned a payment starts over with a fresh pending account.
      const account: Account = {
        profile: {
          id: `perfil-nuevo-${++accountSequence}`,
          name: input.name.trim(),
          email,
          accountType: input.accountType,
          userType: input.userType,
          // Whoever creates an organisation's account administers it (CU-19).
          role: input.accountType === 'organizacion' ? 'admin_org' : 'usuario',
          ...(input.accountType === 'organizacion' && { organizationName: input.organizationName!.trim() }),
        },
        password: input.password,
        status: 'pendiente_pago',
        rut: rut ?? undefined,
        ledger: createLedger(),
      }
      accounts.set(email, account)
      openSession(null)
      const order = gateway.createOrder({
        packageId: SIGNUP_PACKAGE_ID,
        accountType: input.accountType,
        ownerId: account.profile.id,
        purpose: 'alta',
      })
      return { order }
    },

    async signOut() {
      await wait()
      openSession(null)
    },

    async getProfile() {
      await wait()
      return profileOf(requireSession())
    },

    async setUserType(userType) {
      await wait()
      const account = requireSession()
      account.profile = { ...account.profile, userType }
      return profileOf(account)
    },
  }

  const credits: CreditsApi = {
    async getBalance() {
      await wait()
      return requireSession().ledger.balance()
    },
    async listMovements() {
      await wait()
      return requireSession().ledger.list()
    },
  }

  const payments: PaymentsApi = {
    async listPackages() {
      await wait()
      return CREDIT_PACKAGES
    },
    async createOrder(packageId) {
      await wait()
      const account = requireSession()
      return gateway.createOrder({ packageId, accountType: account.profile.accountType, ownerId: account.profile.id, purpose: 'recarga' })
    },
    async getOrder(orderId) {
      await wait()
      return gateway.getOrder(orderId)
    },
  }

  const simulatedGateway: SimulatedGatewayApi = {
    async resolve(orderId, outcome) {
      await wait()
      return gateway.resolve(orderId, outcome)
    },
  }

  /** Only the owner sees a query (RLS, CP-13). */
  function ownQuery(id: string): Query | null {
    const account = requireSession()
    return queryOwners.get(id) === account.profile.id ? processing.getQuery(id) : null
  }

  /**
   * POST /consultas without availability (CU-17): the mock assumes the catalog
   * has data and finds out while processing. It reserves the credits as a
   * `consumo` movement; settling refunds what was not delivered.
   */
  const queries: QueriesApi = {
    async createQuery({ area, request }) {
      const account = requireSession()
      const profile = profileOf(account)
      // Loaded on demand so the Chile boundary stays out of the main bundle.
      const { validateArea, chileLand } = await import('../../domain/areaValidation')
      const areaCheck = validateArea(area, profile.userType)
      const issues = [...areaCheck.issues, ...validateRequest({ ...request, areaKm2: areaCheck.areaKm2 }, profile.userType)]
      if (issues.length > 0) throw new QueryRejectedError({ reason: 'solicitud_invalida', issues })

      const quote = quoteRequest({ ...request, areaKm2: areaCheck.areaKm2 })
      const monthly = profile.monthlyCap ? { cap: profile.monthlyCap, usedThisMonth: profile.creditsThisMonth } : undefined
      const balance = checkBalance(quote.totalCredits, account.ledger.balance(), monthly)
      if (!balance.ok) throw new QueryRejectedError({ reason: 'saldo', check: balance })

      const id = `q-${String(++querySequence).padStart(4, '0')}`
      account.ledger.record({ type: 'consumo', credits: -quote.totalCredits, queryId: id })
      const query: Query = {
        id,
        request: { ...request, areaKm2: areaCheck.areaKm2 },
        area,
        status: 'pendiente',
        quote,
        reservedCredits: quote.totalCredits,
        chargedCredits: null,
        products: processing.initialProducts(quote.lines.map((line) => line.task)),
        createdAt: new Date().toISOString(),
        finishedAt: null,
      }
      queryOwners.set(id, account.profile.id)
      processing.start(query, { ledger: account.ledger, land: chileLand })
      await wait()
      return query
    },
    async getQuery(id) {
      await wait()
      if (!ownQuery(id)) return null
      // A past query gets its layers the first time it is opened.
      const { chileLand } = await import('../../domain/areaValidation')
      processing.materialize(id, chileLand)
      return ownQuery(id)
    },
    async listQueries() {
      await wait()
      const account = requireSession()
      return processing
        .list()
        .filter((query) => queryOwners.get(query.id) === account.profile.id)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    },
  }

  const events: EventsApi = {
    subscribeToQuery(id, onChange) {
      if (!ownQuery(id)) return () => {}
      return processing.events.subscribeToQuery(id, onChange)
    },
  }

  const storage: StorageApi = {
    async getReportUrl(queryId) {
      if (!ownQuery(queryId)) throw new Error(`Consulta ${queryId} no existe`)
      return processing.storage.getReportUrl(queryId)
    },
    async getTableUrl(queryId, product) {
      if (!ownQuery(queryId)) return null
      return processing.storage.getTableUrl(queryId, product)
    },
  }

  return {
    auth,
    credits,
    payments,
    queries,
    events,
    storage,
    simulatedGateway,
    samples: {
      password: SAMPLE_PASSWORD,
      accounts: Object.values(SAMPLE_ACCOUNTS).map(({ profile, description }) => ({
        role: profile.role,
        name: profile.name,
        email: profile.email,
        description,
      })),
    },
    mail: { sent: () => [...outbox] },
  }
}
