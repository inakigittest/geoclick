import { CREDIT_PACKAGES, PAYMENT_ORDER_TTL_MINUTES } from '../../domain/pricing'
import type { AccountType, CreditMovement, PaymentGateway, PaymentOrder } from '../../domain/types'
import type { SimulatedOutcome } from '../contracts'

/** Academic plans go through Khipu; the student plan through Flow (ES2 report). */
const GATEWAY_BY_PACKAGE: Partial<Record<string, PaymentGateway>> = {
  'plan-estudiante': 'flow',
  'plan-laboratorio': 'khipu',
  'plan-departamento': 'khipu',
}

export function gatewayFor(packageId: string, accountType: AccountType): PaymentGateway {
  return GATEWAY_BY_PACKAGE[packageId] ?? (accountType === 'organizacion' ? 'khipu' : 'flow')
}

/** `movimiento_credito` rows of one account; the balance is always their sum. */
export interface Ledger {
  list(): CreditMovement[]
  balance(): number
  record(movement: Omit<CreditMovement, 'id' | 'createdAt'>): CreditMovement
}

export function createLedger(initial: CreditMovement[] = [], now: () => Date = () => new Date()): Ledger {
  const movements = [...initial]
  return {
    list: () => [...movements],
    balance: () => movements.reduce((sum, movement) => sum + movement.credits, 0),
    record(movement) {
      const recorded = { ...movement, id: `mov-${movements.length + 1}-${now().getTime()}`, createdAt: now().toISOString() }
      movements.push(recorded)
      return recorded
    },
  }
}

interface NewOrder {
  packageId: string
  accountType: AccountType
  /** The account, or the organisation (`org:<id>`) whose pool receives the credits. */
  ownerId: string
  purpose: PaymentOrder['purpose']
}

interface GatewayOptions {
  /** Called once when an order is confirmed paid: the webhook's work. */
  onPaid: (order: PaymentOrder, ownerId: string) => void
  /** Injected so tests can move time past the order's expiry. */
  now?: () => Date
}

/**
 * The gateway as the API sees it, simulated. It keeps the rules the real
 * backend must keep: credits load only on confirmation, a repeated
 * confirmation is ignored (real webhooks retry), and an order unpaid after
 * 15 minutes is cancelled.
 */
export function createMockGateway({ onPaid, now = () => new Date() }: GatewayOptions) {
  const orders = new Map<string, { order: PaymentOrder; ownerId: string }>()
  let sequence = 0

  function current(orderId: string) {
    const entry = orders.get(orderId)
    if (!entry) throw new Error(`Orden ${orderId} no existe`)
    if (entry.order.status === 'pendiente' && now().getTime() > Date.parse(entry.order.expiresAt)) {
      entry.order = { ...entry.order, status: 'anulada' }
    }
    return entry
  }

  return {
    createOrder({ packageId, accountType, ownerId, purpose }: NewOrder): PaymentOrder {
      const pkg = CREDIT_PACKAGES.find((candidate) => candidate.id === packageId)
      if (!pkg) throw new Error(`Paquete ${packageId} no existe`)
      const createdAt = now()
      const id = `ord-${createdAt.getTime()}-${++sequence}`
      const order: PaymentOrder = {
        id,
        purpose,
        beneficiary: ownerId.startsWith('org:') ? 'organizacion' : 'cuenta',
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
      orders.set(id, { order, ownerId })
      return order
    },

    getOrder(orderId: string): PaymentOrder {
      return current(orderId).order
    },

    resolve(orderId: string, outcome: SimulatedOutcome): PaymentOrder {
      const entry = current(orderId)
      if (entry.order.status !== 'pendiente') return entry.order
      entry.order = { ...entry.order, status: outcome === 'aprobar' ? 'pagada' : 'rechazada' }
      if (entry.order.status === 'pagada') onPaid(entry.order, entry.ownerId)
      return entry.order
    },
  }
}
