import { describe, expect, it } from 'vitest'
import type { PaymentOrder } from '../../domain/types'
import { createLedger, createMockGateway, gatewayFor } from './mockPayments'

function setup() {
  let clock = new Date('2026-10-30T12:00:00Z')
  const paid: PaymentOrder[] = []
  const gateway = createMockGateway({ now: () => clock, onPaid: (order) => paid.push(order) })
  const order = (packageId = 'x') => gateway.createOrder({ packageId, accountType: 'persona', ownerId: 'perfil-1', purpose: 'recarga' })
  const advanceMinutes = (minutes: number) => {
    clock = new Date(clock.getTime() + minutes * 60_000)
  }
  return { gateway, paid, order, advanceMinutes }
}

describe('mock gateway', () => {
  it('opens a pending order for the package with its payment page', () => {
    const { order } = setup()
    const created = order()
    expect(created).toMatchObject({ status: 'pendiente', amountClp: 13_000, credits: 100, mode: 'simulado', gateway: 'flow' })
    expect(created.paymentUrl).toBe(`/pago/simulado/${created.id}`)
  })

  it('confirms a payment once, as real webhooks retry', () => {
    const { gateway, paid, order } = setup()
    const created = order('10x')
    gateway.resolve(created.id, 'aprobar')
    gateway.resolve(created.id, 'aprobar')
    expect(gateway.getOrder(created.id).status).toBe('pagada')
    expect(paid).toHaveLength(1)
  })

  it('confirms nothing when the payment is rejected', () => {
    const { gateway, paid, order } = setup()
    expect(gateway.resolve(order().id, 'rechazar').status).toBe('rechazada')
    expect(paid).toHaveLength(0)
  })

  it('cancels an order left unpaid for 15 minutes', () => {
    const { gateway, paid, order, advanceMinutes } = setup()
    const created = order()
    advanceMinutes(16)
    expect(gateway.getOrder(created.id).status).toBe('anulada')
    expect(gateway.resolve(created.id, 'aprobar').status).toBe('anulada')
    expect(paid).toHaveLength(0)
  })
})

describe('ledger', () => {
  it('keeps the balance as the sum of its movements', () => {
    const ledger = createLedger()
    ledger.record({ type: 'compra', credits: 100 })
    ledger.record({ type: 'consumo', credits: -30 })
    expect(ledger.balance()).toBe(70)
    expect(ledger.list()).toHaveLength(2)
  })
})

describe('gatewayFor', () => {
  it('uses Flow for people and the student plan, Khipu for organisations and academic plans', () => {
    expect(gatewayFor('x', 'persona')).toBe('flow')
    expect(gatewayFor('x', 'organizacion')).toBe('khipu')
    expect(gatewayFor('plan-estudiante', 'organizacion')).toBe('flow')
    expect(gatewayFor('plan-laboratorio', 'persona')).toBe('khipu')
  })
})
