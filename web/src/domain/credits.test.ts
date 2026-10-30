import { describe, expect, it } from 'vitest'
import { spentInMonth, withRunningBalance } from './credits'
import type { CreditMovement } from './types'

const movements: CreditMovement[] = [
  { id: 'c', type: 'consumo', credits: -40, queryId: 'q-2', createdAt: '2026-10-14T10:00:00Z' },
  { id: 'a', type: 'compra', credits: 100, packageId: 'x', createdAt: '2026-09-21T10:00:00Z' },
  { id: 'd', type: 'devolucion', credits: 30, queryId: 'q-2', createdAt: '2026-10-14T10:06:00Z' },
  { id: 'b', type: 'consumo', credits: -20, queryId: 'q-1', createdAt: '2026-10-02T10:00:00Z' },
]

describe('withRunningBalance', () => {
  it('lists newest first with the balance each movement left', () => {
    expect(withRunningBalance(movements).map((m) => [m.id, m.balanceAfter])).toEqual([
      ['d', 70],
      ['c', 40],
      ['b', 80],
      ['a', 100],
    ])
  })

  it('ends on the account balance', () => {
    const balance = movements.reduce((sum, m) => sum + m.credits, 0)
    expect(withRunningBalance(movements)[0].balanceAfter).toBe(balance)
  })
})

describe('spentInMonth', () => {
  it('counts consumption net of refunds in that month only', () => {
    expect(spentInMonth(movements, new Date('2026-10-30T12:00:00Z'))).toBe(30)
    expect(spentInMonth(movements, new Date('2026-09-30T12:00:00Z'))).toBe(0)
  })
})
