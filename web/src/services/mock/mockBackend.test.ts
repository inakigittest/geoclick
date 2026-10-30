import { describe, expect, it } from 'vitest'
import { createMockBackend } from './mockBackend'

describe('sample accounts', () => {
  it.each([
    ['usuario', 50],
    ['admin_org', 141],
    ['admin', 950],
  ] as const)('the %s balance is the sum of its movements', async (role, expected) => {
    const backend = createMockBackend(role, 0)
    const movements = await backend.credits.listMovements()
    expect(await backend.credits.getBalance()).toBe(expected)
    expect(movements.reduce((sum, movement) => sum + movement.credits, 0)).toBe(expected)
  })

  it('prices consumption with the quote function', async () => {
    const movements = await createMockBackend('admin_org', 0).credits.listMovements()
    // Full report on 81 km² over the 7.79-year notebook period (factor 0.97): 159, not 80 × 2.
    expect(movements.find((movement) => movement.type === 'consumo')?.credits).toBe(-159)
  })

  it('gives organisation members a monthly cap', async () => {
    const profile = await createMockBackend('admin_org', 0).auth.getProfile()
    expect(profile).toMatchObject({ role: 'admin_org', monthlyCap: 200, organizationName: 'Consultora Maullín SpA' })
  })
})
