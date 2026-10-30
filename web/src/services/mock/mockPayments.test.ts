import { describe, expect, it } from 'vitest'
import { createMockPayments, gatewayFor } from './mockPayments'

function setup(accountType: 'persona' | 'organizacion' = 'persona') {
  let clock = new Date('2026-10-30T12:00:00Z')
  const api = createMockPayments({ accountType, now: () => clock })
  const advanceMinutes = (minutes: number) => {
    clock = new Date(clock.getTime() + minutes * 60_000)
  }
  return { ...api, advanceMinutes }
}

describe('mock payments', () => {
  it('loads the 100 signup credits only after the gateway confirms', async () => {
    const { payments, gateway, credits } = setup()
    const order = await payments.createOrder('x')

    expect(order).toMatchObject({ status: 'pendiente', amountClp: 13_000, credits: 100, mode: 'simulado' })
    expect(order.paymentUrl).toBe(`/pago/simulado/${order.id}`)
    expect(await credits.getBalance()).toBe(0)

    await gateway.resolve(order.id, 'aprobar')

    expect((await payments.getOrder(order.id)).status).toBe('pagada')
    expect(await credits.getBalance()).toBe(100)
    expect(await credits.listMovements()).toEqual([
      expect.objectContaining({ type: 'compra', credits: 100, packageId: 'x', paymentReference: order.id }),
    ])
  })

  it('ignores a repeated confirmation, as real webhooks retry', async () => {
    const { payments, gateway, credits } = setup()
    const order = await payments.createOrder('10x')
    await gateway.resolve(order.id, 'aprobar')
    await gateway.resolve(order.id, 'aprobar')
    expect(await credits.getBalance()).toBe(1_000)
  })

  it('loads nothing when the payment is rejected', async () => {
    const { payments, gateway, credits } = setup()
    const order = await payments.createOrder('x')
    expect((await gateway.resolve(order.id, 'rechazar')).status).toBe('rechazada')
    expect(await credits.getBalance()).toBe(0)
  })

  it('cancels an order left unpaid for 15 minutes', async () => {
    const { payments, gateway, credits, advanceMinutes } = setup()
    const order = await payments.createOrder('x')
    advanceMinutes(16)
    expect((await payments.getOrder(order.id)).status).toBe('anulada')
    expect((await gateway.resolve(order.id, 'aprobar')).status).toBe('anulada')
    expect(await credits.getBalance()).toBe(0)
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
