import { checkBalance, quoteRequest, validateRequest } from '../../domain/effort'
import type { CreditMovement, Profile, Query, QueryRequest, Role } from '../../domain/types'
import {
  QueryRejectedError,
  type AuthApi,
  type CreditsApi,
  type EventsApi,
  type PaymentsApi,
  type QueriesApi,
  type SimulatedGatewayApi,
  type StorageApi,
} from '../contracts'
import { createMockPayments } from './mockPayments'
import { createMockProcessing, type ProcessingTiming } from './mockProcessing'

export interface Backend {
  auth: AuthApi
  credits: CreditsApi
  payments: PaymentsApi
  queries: QueriesApi
  events: EventsApi
  storage: StorageApi
  /** Present only while payments are simulated. */
  simulatedGateway?: SimulatedGatewayApi
}

/** A consumption movement priced by the same function the app uses, never typed by hand. */
function consumption(id: string, queryId: string, request: QueryRequest, createdAt: string): CreditMovement {
  return { id, type: 'consumo', credits: -quoteRequest(request).totalCredits, queryId, createdAt }
}

/** The notebook test period (ES2 report, section 8). */
const PICHIQUILLAIPE = { dateFrom: '2019-01-01', dateTo: '2026-10-15' }

/** One sample account per role, so every screen can be reviewed without a backend. */
const SAMPLE_ACCOUNTS: Record<Role, { profile: Omit<Profile, 'creditsThisMonth'>; movements: CreditMovement[] }> = {
  usuario: {
    profile: {
      id: 'perfil-camila',
      name: 'Camila Fuentes',
      email: 'camila.fuentes@example.cl',
      accountType: 'persona',
      userType: 'normal',
      role: 'usuario',
    },
    movements: [
      { id: 'mov-c1', type: 'compra', credits: 100, packageId: 'x', paymentReference: 'ord-sim-0001', createdAt: '2026-09-21T15:02:00-03:00' },
      consumption('mov-c2', 'q-0007', { areaKm2: 9.6, dateFrom: '2026-09-01', dateTo: '2026-09-30', services: ['IMAGENES'] }, '2026-10-02T10:41:00-03:00'),
      consumption('mov-c3', 'q-0011', { areaKm2: 12.3, dateFrom: '2026-10-01', dateTo: '2026-10-13', services: ['TERRENO'] }, '2026-10-14T17:20:00-03:00'),
    ],
  },
  admin_org: {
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
    movements: [
      { id: 'mov-r1', type: 'asignacion', credits: 300, createdAt: '2026-10-01T09:00:00-03:00' },
      consumption('mov-r2', 'q-0009', { areaKm2: 81, ...PICHIQUILLAIPE, services: ['INFORME'] }, '2026-10-08T11:15:00-03:00'),
    ],
  },
  admin: {
    profile: {
      id: 'perfil-inaki',
      name: 'Iñaki Azúa',
      email: 'inaki.azua@example.cl',
      accountType: 'persona',
      userType: 'avanzado',
      role: 'admin',
    },
    movements: [
      { id: 'mov-i1', type: 'compra', credits: 1_000, packageId: '10x', paymentReference: 'ord-sim-0002', createdAt: '2026-09-15T12:00:00-03:00' },
      consumption('mov-i2', 'q-0003', { areaKm2: 25, ...PICHIQUILLAIPE, services: ['EVENTOS'] }, '2026-10-20T16:30:00-03:00'),
    ],
  },
}

/** Net of refunds: what was finally spent this month counts against the cap. */
function creditsSpentThisMonth(movements: CreditMovement[], now: Date): number {
  return movements
    .filter((movement) => {
      const date = new Date(movement.createdAt)
      const spending = movement.type === 'consumo' || movement.type === 'devolucion'
      return spending && date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth()
    })
    .reduce((sum, movement) => sum - movement.credits, 0)
}

export function createMockBackend(role: Role, latencyMs = 300, timing?: Partial<ProcessingTiming>): Backend {
  const account = SAMPLE_ACCOUNTS[role]
  const { payments, gateway, credits, recordMovement } = createMockPayments({
    accountType: account.profile.accountType,
    latencyMs,
    initialMovements: account.movements,
  })
  const processing = createMockProcessing({ recordMovement, timing })
  let querySequence = 20

  const auth: AuthApi = {
    async getProfile() {
      const movements = await credits.listMovements()
      return { ...account.profile, creditsThisMonth: creditsSpentThisMonth(movements, new Date()) }
    },
  }

  /**
   * POST /consultas without availability (CU-17): the mock assumes the catalog
   * has data and finds out while processing. It reserves the credits as a
   * `consumo` movement; settling refunds what was not delivered.
   */
  const queriesApi: QueriesApi = {
    async createQuery({ area, request }) {
      const profile = await auth.getProfile()
      // Loaded on demand so the Chile boundary stays out of the main bundle.
      const { validateArea, chileLand } = await import('../../domain/areaValidation')
      const areaCheck = validateArea(area, profile.userType)
      const issues = [...areaCheck.issues, ...validateRequest({ ...request, areaKm2: areaCheck.areaKm2 }, profile.userType)]
      if (issues.length > 0) {
        throw new QueryRejectedError({ reason: 'solicitud_invalida', issues })
      }

      const quote = quoteRequest({ ...request, areaKm2: areaCheck.areaKm2 })
      const monthly = profile.monthlyCap ? { cap: profile.monthlyCap, usedThisMonth: profile.creditsThisMonth } : undefined
      const balance = checkBalance(quote.totalCredits, await credits.getBalance(), monthly)
      if (!balance.ok) throw new QueryRejectedError({ reason: 'saldo', check: balance })

      const id = `q-${String(++querySequence).padStart(4, '0')}`
      recordMovement({ type: 'consumo', credits: -quote.totalCredits, queryId: id })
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
      processing.start(query, chileLand)
      return query
    },
    async getQuery(id) {
      return processing.getQuery(id)
    },
    async listQueries() {
      return processing.list()
    },
  }

  return {
    auth,
    credits,
    payments,
    queries: queriesApi,
    events: processing.events,
    storage: processing.storage,
    simulatedGateway: gateway,
  }
}
