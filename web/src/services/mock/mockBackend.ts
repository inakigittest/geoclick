import { unavailableServices } from '../../domain/catalog'
import { spentInMonth } from '../../domain/credits'
import { checkBalance, quoteRequest, validateRequest } from '../../domain/effort'
import { computeKpis } from '../../domain/kpis'
import { valueQueries } from '../../domain/lots'
import { CREDIT_PACKAGES, SIGNUP_PACKAGE_ID } from '../../domain/pricing'
import { normalizeRut } from '../../domain/rut'
import { passwordIssue, validateSignUp } from '../../domain/signup'
import type { AccountStatus, AccountSummary, CreditMovement, Incident, Member, OrganizationView, ProductResult, Profile, Query, QueryRequest, Role, ServiceCode, TaskId, TriagedIncident } from '../../domain/types'
import { calculateAreaKm2, squareAround, toGeoJsonPolygon } from '../../utils/area'
import {
  AuthError,
  type Backend,
  QueryRejectedError,
  RequestRejectedError,
  SignUpRejectedError,
  type AdminApi,
  type AuthApi,
  type CreditsApi,
  type EventsApi,
  type OrganizationApi,
  type PaymentsApi,
  type QueriesApi,
  type SentEmail,
  type SimulatedGatewayApi,
  type StorageApi,
} from '../contracts'
import { createLedger, createMockGateway, type Ledger } from './mockPayments'
import { createMockCatalog } from './mockCatalog'
import { createMockProcessing, type ProcessingTiming } from './mockProcessing'
import { createMockSupport } from './mockSupport'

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
  organizationId?: string
  /** Purchases and assignments; consumption comes from the history. */
  credits: CreditMovement[]
  history: PastQuery[]
}

/** One sample account per role, so every screen can be reviewed without a backend. */
const SAMPLE_ACCOUNTS: Record<Role, SampleAccountSeed> = {
  usuario: {
    description: 'Persona, usuario normal',
    profile: {
      id: 'perfil-usuario',
      name: 'Usuario',
      email: 'usuario@example.cl',
      accountType: 'persona',
      userType: 'normal',
      role: 'usuario',
    },
    credits: [{ id: 'mov-c1', type: 'compra', credits: 100, packageId: 'x', paymentReference: 'ord-0001', createdAt: '2026-09-21T15:02:00-03:00' }],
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
      id: 'perfil-admin-org',
      name: 'Admin. de organización',
      email: 'admin.org@consultoramaullin.example.cl',
      accountType: 'organizacion',
      userType: 'avanzado',
      role: 'admin_org',
      organizationName: 'Consultora Maullín SpA',
      monthlyCap: 200,
    },
    organizationId: 'org-maullin',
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
      id: 'perfil-admin',
      name: 'Admin. de GeoClick!',
      email: 'admin@example.cl',
      accountType: 'persona',
      userType: 'avanzado',
      role: 'admin',
    },
    credits: [{ id: 'mov-i1', type: 'compra', credits: 1_000, packageId: '10x', paymentReference: 'ord-0002', createdAt: '2026-09-15T12:00:00-03:00' }],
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

const MAULLIN = { id: 'org-maullin', name: 'Consultora Maullín SpA', rut: '76.354.912-7' }

/** The rest of the sample organisation: the people its admin assigns credits to. They sign in with the sample password. */
const ORGANIZATION_MEMBERS: SampleAccountSeed[] = [
  {
    description: 'Integrante de una organización, usuario normal',
    profile: {
      id: 'perfil-integrante-1',
      name: 'Integrante 1',
      email: 'integrante1@consultoramaullin.example.cl',
      accountType: 'organizacion',
      userType: 'normal',
      role: 'usuario',
      organizationName: MAULLIN.name,
      monthlyCap: 100,
    },
    organizationId: MAULLIN.id,
    credits: [{ id: 'mov-d1', type: 'asignacion', credits: 150, createdAt: '2026-10-01T09:05:00-03:00' }],
    history: [
      {
        id: 'q-0013',
        center: { lat: -39.8142, lng: -73.2459 },
        halfSideKm: 1.2,
        services: ['CLIMA'],
        period: { dateFrom: '2025-10-14', dateTo: '2026-10-13' },
        createdAt: '2026-10-15T09:10:00-03:00',
      },
    ],
  },
  {
    description: 'Integrante de una organización, usuario avanzado',
    profile: {
      id: 'perfil-integrante-2',
      name: 'Integrante 2',
      email: 'integrante2@consultoramaullin.example.cl',
      accountType: 'organizacion',
      userType: 'avanzado',
      role: 'usuario',
      organizationName: MAULLIN.name,
    },
    organizationId: MAULLIN.id,
    credits: [],
    history: [],
  },
]

/** Someone on an academic plan, so the earnings show both prices (step 8.4). Not offered on the sign-in screen. */
const ACADEMIC_ACCOUNTS: SampleAccountSeed[] = [
  {
    description: 'Estudiante con el Plan Estudiante',
    profile: {
      id: 'perfil-estudiante',
      name: 'Estudiante',
      email: 'estudiante@example.cl',
      accountType: 'persona',
      userType: 'normal',
      role: 'usuario',
    },
    credits: [{ id: 'mov-e1', type: 'compra', credits: 100, packageId: 'plan-estudiante', paymentReference: 'ord-0004', createdAt: '2026-10-05T11:20:00-03:00' }],
    history: [
      {
        id: 'q-0015',
        center: { lat: -36.83, lng: -73.03 },
        halfSideKm: 1.0,
        services: ['TERRENO', 'CLIMA'],
        period: { dateFrom: '2025-10-01', dateTo: '2026-09-30' },
        createdAt: '2026-10-21T15:05:00-03:00',
      },
    ],
  },
]

/** The pool: a 10x package bought for the organisation, then assigned to two people. */
const MAULLIN_POOL: CreditMovement[] = [
  { id: 'mov-o1', type: 'compra', credits: 1_000, packageId: '10x', paymentReference: 'ord-0003', createdAt: '2026-09-30T16:00:00-03:00' },
  { id: 'mov-o2', type: 'asignacion', credits: -300, profileId: 'perfil-admin-org', createdAt: '2026-10-01T09:00:00-03:00' },
  { id: 'mov-o3', type: 'asignacion', credits: -150, profileId: 'perfil-integrante-1', createdAt: '2026-10-01T09:05:00-03:00' },
]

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
      // Quick products answer in seconds; historical ones take minutes (K1, K9).
      finishedAt: new Date(Date.parse(past.createdAt) + (quote.groups.includes('historica') ? 6 * 60_000 : 12_000)).toISOString(),
    },
    movement: { id: `mov-${past.id}`, type: 'consumo', credits: -quote.totalCredits, queryId: past.id, createdAt: past.createdAt },
  }
}

interface Account {
  profile: StoredProfile
  password: string
  /** Pending until the gateway confirms package x (P1); the admin suspends and reactivates (step 8.2). */
  status: AccountStatus
  organizationId?: string
  ledger: Ledger
  /** When it was created, and its last suspension or reactivation. */
  createdAt?: string
  lastChange?: { reason: string; at: string }
}

/** `organizacion`: its pool is a ledger of its own. */
interface Organization {
  id: string
  name: string
  rut: string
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
  // The account whose reset link was "sent" (the sample data has no e-mail to follow).
  let resetFor: Account | null = null
  // An account that signed in before paying package x.
  let pendingSignIn: Account | null = null

  /** The order of package x that activates an account; an organisation's fills its pool. */
  function signUpOrder(account: Account) {
    return gateway.createOrder({
      packageId: SIGNUP_PACKAGE_ID,
      accountType: account.profile.accountType,
      ownerId: account.organizationId ? `org:${account.organizationId}` : account.profile.id,
      purpose: 'alta',
    })
  }
  const queryOwners = new Map<string, string>()
  const processing = createMockProcessing({ timing })
  const organizations = new Map<string, Organization>([[MAULLIN.id, { ...MAULLIN, ledger: createLedger(MAULLIN_POOL) }]])
  for (const seed of [...Object.values(SAMPLE_ACCOUNTS), ...ORGANIZATION_MEMBERS, ...ACADEMIC_ACCOUNTS]) {
    const past = seed.history.map((item) => pastQuery(item, processing.initialProducts))
    const movements = [...seed.credits, ...past.map((item) => item.movement)].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
    const ledger = createLedger(movements)
    accounts.set(seed.profile.email, { profile: seed.profile, password: SAMPLE_PASSWORD, status: 'activa', organizationId: seed.organizationId, ledger })
    for (const { query } of past) {
      queryOwners.set(query.id, seed.profile.id)
      processing.restore(query, { ledger })
    }
  }
  let querySequence = 20
  let accountSequence = 0
  let organizationSequence = 0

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

  /** The interface hides what a role cannot do; this is the barrier behind it (RLS, CP-11). */
  function requireRole(role: Role): Account {
    const account = requireSession()
    if (account.profile.role !== role) throw new AuthError('sin_permiso')
    return account
  }

  const catalog = createMockCatalog({ wait, requireAdmin: () => requireRole('admin') })
  const support = createMockSupport({ wait, currentProfileId: () => requireSession().profile.id })

  function profileOf(account: Account): Profile {
    return { ...account.profile, creditsThisMonth: spentInMonth(account.ledger.list(), new Date()) }
  }

  // Orders paid in this session go through the simulated gateway: test payments, apart in the earnings. The sample
  // purchases stand for a history of real payments.
  const testPayments = new Set<string>()
  const gateway = createMockGateway({
    // The gateway's confirmation (webhook): credits and the `compra` movement together.
    onPaid(order, ownerId) {
      testPayments.add(order.id)
      const purchase = { type: 'compra' as const, credits: order.credits, packageId: order.packageId, paymentReference: order.id }
      let account: Account | undefined
      if (ownerId.startsWith('org:')) {
        // An organisation's purchase goes to its pool (CU-19); its sign-up activates its administrator.
        const organizationId = ownerId.slice(4)
        organizations.get(organizationId)!.ledger.record(purchase)
        account = [...accounts.values()].find((candidate) => candidate.organizationId === organizationId && candidate.status === 'pendiente_pago')
      } else {
        account = [...accounts.values()].find((candidate) => candidate.profile.id === ownerId)!
        account.ledger.record(purchase)
      }
      if (account && order.purpose === 'alta' && account.status === 'pendiente_pago') {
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
      if (account.status === 'suspendida') throw new AuthError('cuenta_suspendida')
      if (account.status !== 'activa') {
        // As with Supabase, the sign-in page can take it to pay package x (continueSignUp).
        pendingSignIn = account
        throw new AuthError('cuenta_pendiente')
      }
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
      const activeOrganizations = new Set([...accounts.values()].filter((a) => a.status === 'activa').map((a) => a.organizationId))
      if (rut && [...organizations.values()].some((org) => org.rut === rut && activeOrganizations.has(org.id))) {
        issues.push({ field: 'rut', message: 'Ya hay una organización con este RUT.' })
      }
      if (issues.length > 0) throw new SignUpRejectedError(issues)

      // An organisation is created with its administrator; its pool starts empty.
      let organization: Organization | undefined
      if (input.accountType === 'organizacion') {
        organization = { id: `org-nueva-${++organizationSequence}`, name: input.organizationName!.trim(), rut: rut!, ledger: createLedger() }
        organizations.set(organization.id, organization)
      }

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
        organizationId: organization?.id,
        ledger: createLedger(),
      }
      accounts.set(email, account)
      openSession(null)
      return { order: signUpOrder(account) }
    },

    async signOut() {
      await wait()
      openSession(null)
    },

    async getProfile() {
      await wait()
      return profileOf(requireSession())
    },

    async requestPasswordReset(email) {
      await wait()
      const account = accounts.get(email.trim().toLowerCase())
      // As with Supabase: the same answer for an unknown address; only a real account gets the e-mail.
      if (!account) return
      resetFor = account
      outbox.push({ to: account.profile.email, subject: 'Elige una contraseña nueva para GeoClick!', sentAt: new Date().toISOString() })
    },

    async hasLinkSession() {
      await wait()
      // The sample data has no real link: asking for one (or being signed in) opens the page.
      return resetFor !== null || session !== null
    },

    async continueSignUp() {
      await wait()
      if (!pendingSignIn || pendingSignIn.status === 'activa') return null
      return { order: signUpOrder(pendingSignIn) }
    },

    async resendConfirmation() {
      // The sample data asks for no confirmation.
      await wait()
    },

    async updatePassword(password) {
      await wait()
      const issue = passwordIssue(password)
      if (issue) throw new RequestRejectedError(issue)
      const account = resetFor ?? session
      if (!account) throw new AuthError('sin_sesion')
      if (account.password === password) throw new RequestRejectedError('La contraseña nueva tiene que ser distinta de la anterior.')
      account.password = password
      resetFor = null
      openSession(null)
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
    async modes() {
      await wait()
      return { flow: 'simulado', khipu: 'simulado' }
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
      const closed = unavailableServices(catalog.products()).filter((service) => request.services.includes(service))
      const issues = [
        ...areaCheck.issues,
        ...validateRequest({ ...request, areaKm2: areaCheck.areaKm2 }, profile.userType),
        ...closed.map((service) => ({ code: 'servicio_no_disponible' as const, service })),
      ]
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

  function organizationOf(account: Account): Organization {
    return organizations.get(account.organizationId!)!
  }

  function viewOf(organization: Organization): OrganizationView {
    const members: Member[] = [...accounts.values()]
      .filter((account) => account.organizationId === organization.id && account.status === 'activa')
      .map((account) => ({
        id: account.profile.id,
        name: account.profile.name,
        email: account.profile.email,
        userType: account.profile.userType,
        role: account.profile.role,
        monthlyCap: account.profile.monthlyCap ?? null,
        creditsThisMonth: spentInMonth(account.ledger.list(), new Date()),
        balance: account.ledger.balance(),
      }))
    return {
      id: organization.id,
      name: organization.name,
      rut: organization.rut,
      poolCredits: organization.ledger.balance(),
      members,
      movements: organization.ledger.list(),
    }
  }

  function memberOf(organization: Organization, memberId: string): Account {
    const member = [...accounts.values()].find((a) => a.profile.id === memberId && a.organizationId === organization.id)
    if (!member) throw new RequestRejectedError('Esa persona no es parte de tu organización.')
    return member
  }

  const organization: OrganizationApi = {
    async get() {
      await wait()
      return viewOf(organizationOf(requireRole('admin_org')))
    },
    async assign(memberId, amount) {
      await wait()
      const org = organizationOf(requireRole('admin_org'))
      const member = memberOf(org, memberId)
      if (!Number.isInteger(amount) || amount <= 0) throw new RequestRejectedError('Asigna un número entero de créditos, mayor que cero.')
      if (amount > org.ledger.balance()) throw new RequestRejectedError(`La bolsa tiene ${org.ledger.balance()} créditos; no alcanza para asignar ${amount}.`)
      // Pool and member move together, as one SQL function will do (contexto §5).
      org.ledger.record({ type: 'asignacion', credits: -amount, profileId: memberId })
      member.ledger.record({ type: 'asignacion', credits: amount })
      return viewOf(org)
    },
    async setMonthlyCap(memberId, cap) {
      await wait()
      const org = organizationOf(requireRole('admin_org'))
      const member = memberOf(org, memberId)
      if (cap !== null && (!Number.isInteger(cap) || cap < 0)) throw new RequestRejectedError('El tope es un número entero de créditos.')
      member.profile = { ...member.profile, monthlyCap: cap ?? undefined }
      return viewOf(org)
    },
    async buyForPool(packageId) {
      await wait()
      const org = organizationOf(requireRole('admin_org'))
      return gateway.createOrder({ packageId, accountType: 'organizacion', ownerId: `org:${org.id}`, purpose: 'recarga' })
    },
  }

  /** Who reported an incident, as support sees it. */
  function triaged({ ownerId, incident }: { ownerId: string | null; incident: Incident }): TriagedIncident {
    const owner = ownerId ? [...accounts.values()].find((account) => account.profile.id === ownerId) : undefined
    return { ...incident, reporter: owner ? { name: owner.profile.name, email: owner.profile.email } : null }
  }

  function accountSummary(account: Account): AccountSummary {
    const movements = account.ledger.list()
    const consumption = movements.filter((m) => m.type === 'consumo')
    return {
      id: account.profile.id,
      name: account.profile.name,
      email: account.profile.email,
      accountType: account.profile.accountType,
      userType: account.profile.userType,
      role: account.profile.role,
      status: account.status,
      balance: account.ledger.balance(),
      organization: account.organizationId ? (organizations.get(account.organizationId)?.name ?? null) : null,
      createdAt: account.createdAt ?? movements[0]?.createdAt ?? new Date().toISOString(),
      queries: consumption.length,
      lastQueryAt: consumption.at(-1)?.createdAt ?? null,
      lastChange: account.lastChange ?? null,
    }
  }

  const admin: AdminApi = {
    async accounts() {
      await wait()
      requireRole('admin')
      return [...accounts.values()].map(accountSummary).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    },
    async setAccountStatus(id, status, reason) {
      await wait()
      const me = requireRole('admin')
      // The same rules as cambiar_estado_cuenta (supabase/migrations/…003200_cuentas_admin.sql).
      const account = [...accounts.values()].find((a) => a.profile.id === id)
      if (!account) throw new RequestRejectedError('No encontramos esa cuenta.')
      if (account.profile.id === me.profile.id) throw new RequestRejectedError('No puedes cambiar el estado de tu propia cuenta.')
      if (account.profile.role === 'admin') throw new RequestRejectedError('Una cuenta de administrador no se suspende desde aquí.')
      if (account.status === 'pendiente_pago') throw new RequestRejectedError('La cuenta aún no paga el paquete x: se activa al pagarlo.')
      if (account.status === status) throw new RequestRejectedError(status === 'suspendida' ? 'La cuenta ya está suspendida.' : 'La cuenta ya está activa.')
      if (reason.trim().length < 5) throw new RequestRejectedError('Escribe el motivo del cambio (al menos 5 caracteres).')
      account.status = status
      account.lastChange = { reason: reason.trim(), at: new Date().toISOString() }
      return accountSummary(account)
    },
    async incidents() {
      await wait()
      requireRole('admin')
      return support.withOwners().map(triaged)
    },
    async handleIncident(id, input) {
      await wait()
      requireRole('admin')
      return triaged(support.handle(id, input))
    },
    async earnings() {
      await wait()
      requireRole('admin')
      // Every purchase is a paid order at its package's price; the lots value what each query kept (step 8.3).
      const ledgers = [
        ...[...accounts.values()].map((account) => ({ owner: account.profile.id, movements: account.ledger.list() })),
        ...[...organizations.values()].map((org) => ({ owner: `org:${org.id}`, movements: org.ledger.list() })),
      ]
      const entries = ledgers.flatMap(({ owner, movements }) => movements.map((movement) => ({ owner, movement })))
      const isTest = (reference?: string) => reference !== undefined && testPayments.has(reference)
      const values = valueQueries(entries, undefined, (purchase) => !isTest(purchase.paymentReference))
      return {
        orders: entries
          .filter(({ movement }) => movement.type === 'compra' && movement.packageId)
          .map(({ movement }) => ({
            id: movement.paymentReference ?? movement.id,
            paidAt: movement.createdAt,
            packageId: movement.packageId!,
            credits: movement.credits,
            amountClp: CREDIT_PACKAGES.find((pkg) => pkg.id === movement.packageId)?.priceClp ?? 0,
            mode: isTest(movement.paymentReference) ? ('simulado' as const) : ('produccion' as const),
          })),
        queries: processing
          .list()
          .filter((query) => query.chargedCredits !== null)
          .map((query) => ({ query, charges: values.get(query.id) ?? [] })),
      }
    },
    async stats() {
      await wait()
      requireRole('admin')
      const all = processing.list()
      return {
        queries: all.length,
        accounts: [...accounts.values()].filter((account) => account.status === 'activa').length,
        creditsCharged: all.reduce((sum, query) => sum + (query.chargedCredits ?? 0), 0),
        kpis: computeKpis(all, support.all(), new Date()),
      }
    },
  }

  return {
    auth,
    credits,
    payments,
    queries,
    events,
    storage,
    organization,
    catalog: catalog.api,
    support: support.api,
    admin,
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
