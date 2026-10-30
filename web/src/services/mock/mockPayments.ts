import { CREDIT_PACKAGES, PAYMENT_ORDER_TTL_MINUTES } from '../../domain/pricing'
import type { AccountType, CreditMovement, PaymentGateway, PaymentOrder } from '../../domain/types'
import type { CreditsApi, PaymentsApi, SimulatedGatewayApi, SimulatedOutcome } from '../contracts'

/** Academic plans go through Khipu; the student plan through Flow (ES2 report). */
const GATEWAY_BY_PACKAGE: Partial<Record<string, PaymentGateway>> = {
  'plan-estudiante': 'flow',
  'plan-laboratorio': 'khipu',
  'plan-departamento': 'khipu',
}

export function gatewayFor(packageId: string, accountType: AccountType): PaymentGateway {
  return GATEWAY_BY_PACKAGE[packageId] ?? (accountType === 'organizacion' ? 'khipu' : 'flow')
}

interface MockPaymentsOptions {
  accountType: AccountType
  /** Injected so tests can move time past the order's expiry. */
  now?: () => Date
  /** Simulated network latency in ms. */
  latencyMs?: number
  /** History the account starts with; the balance is always their sum. */
  initialMovements?: CreditMovement[]
}

/**
 * In-memory stand-in for the API's payment and credit endpoints, including
 * the gateway's confirmation. It keeps the rules the real backend must keep:
 * credits load only on confirmation, a repeated confirmation is ignored (real
 * webhooks retry), and an order unpaid after 15 minutes is cancelled.
 */
export function createMockPayments({
  accountType,
  now = () => new Date(),
  latencyMs = 0,
  initialMovements = [],
}: MockPaymentsOptions) {
  const orders = new Map<string, PaymentOrder>()
  const movements: CreditMovement[] = [...initialMovements]
  let sequence = 0

  const wait = () => new Promise<void>((resolve) => setTimeout(resolve, latencyMs))

  function expireIfDue(order: PaymentOrder): PaymentOrder {
    if (order.status === 'pendiente' && now().getTime() > Date.parse(order.expiresAt)) {
      const cancelled = { ...order, status: 'anulada' as const }
      orders.set(order.id, cancelled)
      return cancelled
    }
    return order
  }

  function findOrder(orderId: string): PaymentOrder {
    const order = orders.get(orderId)
    if (!order) throw new Error(`Orden ${orderId} no existe`)
    return expireIfDue(order)
  }

  const payments: PaymentsApi = {
    async listPackages() {
      await wait()
      return CREDIT_PACKAGES
    },

    async createOrder(packageId) {
      await wait()
      const pkg = CREDIT_PACKAGES.find((candidate) => candidate.id === packageId)
      if (!pkg) throw new Error(`Paquete ${packageId} no existe`)
      const createdAt = now()
      const id = `ord-${createdAt.getTime()}-${++sequence}`
      const order: PaymentOrder = {
        id,
        packageId: pkg.id,
        credits: pkg.credits,
        amountClp: pkg.priceClp,
        gateway: gatewayFor(pkg.id, accountType),
        mode: 'simulado',
        status: 'pendiente',
        paymentUrl: `/pago/simulado/${id}`,
        createdAt: createdAt.toISOString(),
        expiresAt: new Date(createdAt.getTime() + PAYMENT_ORDER_TTL_MINUTES * 60_000).toISOString(),
      }
      orders.set(id, order)
      return order
    },

    async getOrder(orderId) {
      await wait()
      return findOrder(orderId)
    },
  }

  const gateway: SimulatedGatewayApi = {
    async resolve(orderId, outcome: SimulatedOutcome) {
      await wait()
      const order = findOrder(orderId)
      if (order.status !== 'pendiente') return order

      const resolved: PaymentOrder = { ...order, status: outcome === 'aprobar' ? 'pagada' : 'rechazada' }
      orders.set(orderId, resolved)
      if (resolved.status === 'pagada') {
        movements.push({
          id: `mov-${movements.length + 1}`,
          type: 'compra',
          credits: resolved.credits,
          packageId: resolved.packageId,
          paymentReference: resolved.id,
          createdAt: now().toISOString(),
        })
      }
      return resolved
    },
  }

  const credits: CreditsApi = {
    async getBalance() {
      await wait()
      return movements.reduce((sum, movement) => sum + movement.credits, 0)
    },
    async listMovements() {
      await wait()
      return [...movements]
    },
  }

  /** For the other mock endpoints that move credits (query reservations). */
  function recordMovement(movement: Omit<CreditMovement, 'id' | 'createdAt'>): CreditMovement {
    const recorded = { ...movement, id: `mov-${movements.length + 1}`, createdAt: now().toISOString() }
    movements.push(recorded)
    return recorded
  }

  return { payments, gateway, credits, recordMovement }
}
