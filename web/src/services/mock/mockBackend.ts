import { quoteRequest } from '../../domain/effort'
import { REFERENCE_PERIOD } from '../../domain/pricing'
import type { CreditMovement, Profile, QueryRequest, Role } from '../../domain/types'
import type { AuthApi, CreditsApi, PaymentsApi, SimulatedGatewayApi } from '../contracts'
import { createMockPayments } from './mockPayments'

export interface Backend {
  auth: AuthApi
  credits: CreditsApi
  payments: PaymentsApi
  /** Present only while payments are simulated. */
  simulatedGateway?: SimulatedGatewayApi
}

/** A consumption movement priced by the same function the app uses, never typed by hand. */
function consumption(id: string, queryId: string, request: QueryRequest, createdAt: string): CreditMovement {
  return { id, type: 'consumo', credits: -quoteRequest(request).totalCredits, queryId, createdAt }
}

const PICHIQUILLAIPE = { ...REFERENCE_PERIOD }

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

function creditsSpentThisMonth(movements: CreditMovement[], now: Date): number {
  return movements
    .filter((movement) => {
      const date = new Date(movement.createdAt)
      return movement.type === 'consumo' && date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth()
    })
    .reduce((sum, movement) => sum - movement.credits, 0)
}

export function createMockBackend(role: Role, latencyMs = 300): Backend {
  const account = SAMPLE_ACCOUNTS[role]
  const { payments, gateway, credits } = createMockPayments({
    accountType: account.profile.accountType,
    latencyMs,
    initialMovements: account.movements,
  })

  const auth: AuthApi = {
    async getProfile() {
      const movements = await credits.listMovements()
      return { ...account.profile, creditsThisMonth: creditsSpentThisMonth(movements, new Date()) }
    },
  }

  return { auth, credits, payments, simulatedGateway: gateway }
}
