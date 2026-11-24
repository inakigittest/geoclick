import { describe, expect, it } from 'vitest'
import { quoteRequest } from './effort'
import { packageSegment, summarizeEarnings } from './earnings'
import { valueQueries, type OwnedMovement } from './lots'
import type { ChargedQuery, CreditMovement, ProductResult, Query, ServiceCode, TaskId } from './types'

const move = (owner: string, movement: Omit<CreditMovement, 'id'>, id = `${owner}-${movement.createdAt}`): OwnedMovement => ({
  owner,
  movement: { id, ...movement },
})

describe('valueQueries (the lots of step 8.3, in TypeScript)', () => {
  it('charges the oldest purchase first and gives refunds back to the last lot taken', () => {
    const values = valueQueries([
      move('p', { type: 'compra', credits: 100, packageId: 'x', createdAt: '2026-10-01T10:00:00Z' }),
      move('p', { type: 'compra', credits: 100, packageId: 'plan-estudiante', createdAt: '2026-10-02T10:00:00Z' }),
      move('p', { type: 'consumo', credits: -80, queryId: 'a', createdAt: '2026-10-03T10:00:00Z' }),
      move('p', { type: 'consumo', credits: -80, queryId: 'b', createdAt: '2026-10-04T10:00:00Z' }),
      move('p', { type: 'devolucion', credits: 70, queryId: 'b', createdAt: '2026-10-04T10:05:00Z' }),
    ])
    expect(values.get('a')).toEqual([{ packageId: 'x', real: true, credits: 80, pesos: 10_400 }])
    // b took 20 of package x and 60 of Plan Estudiante; the 70 back go to Plan Estudiante first, then 10 to package x.
    expect(values.get('b')).toEqual([{ packageId: 'x', real: true, credits: 10, pesos: 1_300 }])
  })

  it('hands the pool lots to the member, who spends them by their purchase date', () => {
    const values = valueQueries([
      move('org:o', { type: 'compra', credits: 100, packageId: 'x', createdAt: '2026-10-01T10:00:00Z' }),
      move('org:o', { type: 'compra', credits: 5_000, packageId: 'plan-departamento', createdAt: '2026-10-02T10:00:00Z' }),
      move('m', { type: 'compra', credits: 100, packageId: 'x', createdAt: '2026-10-03T10:00:00Z' }),
      // Same moment: the member's side is listed first on purpose; the pool's side still goes first.
      move('m', { type: 'asignacion', credits: 150, createdAt: '2026-10-04T10:00:00Z' }),
      move('org:o', { type: 'asignacion', credits: -150, profileId: 'm', createdAt: '2026-10-04T10:00:00Z' }),
      move('m', { type: 'consumo', credits: -200, queryId: 'q', createdAt: '2026-10-05T10:00:00Z' }),
    ])
    expect(values.get('q')).toEqual([
      { packageId: 'x', real: true, credits: 150, pesos: 19_500 },
      { packageId: 'plan-departamento', real: true, credits: 50, pesos: 1_500 },
    ])
  })

  it('marks the lots bought with a test payment', () => {
    const values = valueQueries(
      [
        move('p', { type: 'compra', credits: 100, packageId: 'x', paymentReference: 'real', createdAt: '2026-10-01T10:00:00Z' }),
        move('p', { type: 'compra', credits: 100, packageId: 'x', paymentReference: 'prueba', createdAt: '2026-10-02T10:00:00Z' }),
        move('p', { type: 'consumo', credits: -150, queryId: 'a', createdAt: '2026-10-03T10:00:00Z' }),
      ],
      undefined,
      (purchase) => purchase.paymentReference === 'real',
    )
    expect(values.get('a')).toEqual([
      { packageId: 'x', real: true, credits: 100, pesos: 13_000 },
      { packageId: 'x', real: false, credits: 50, pesos: 6_500 },
    ])
  })

  it('refuses a charge the lots cannot cover', () => {
    expect(() => valueQueries([move('p', { type: 'consumo', credits: -10, queryId: 'a', createdAt: '2026-10-03T10:00:00Z' })])).toThrow(/no alcanzan/)
  })
})

function charged(services: ServiceCode[], charges: ChargedQuery['charges'], options: { failed?: TaskId[]; createdAt?: string } = {}): ChargedQuery {
  const quote = quoteRequest({ areaKm2: 3, dateFrom: '2018-10-16', dateTo: '2026-10-15', services })
  const products: ProductResult[] = quote.lines.flatMap((line) =>
    line.products.map((product) => ({ product, task: line.task, status: options.failed?.includes(line.task) ? 'no_disponible' : 'listo' })),
  )
  const query = {
    id: `q-${services.join('-')}-${options.createdAt ?? ''}`,
    request: { services },
    quote,
    products,
    chargedCredits: charges.reduce((sum, charge) => sum + charge.credits, 0),
    createdAt: options.createdAt ?? '2026-10-20T12:00:00-03:00',
  } as unknown as Query
  return { query, charges }
}

describe('summarizeEarnings (step 8.4)', () => {
  const now = new Date('2026-11-06T12:00:00-03:00')
  const data = {
    orders: [
      { id: 'o1', paidAt: '2026-09-21T15:02:00-03:00', packageId: 'x', credits: 100, amountClp: 13_000, mode: 'produccion' as const },
      { id: 'o2', paidAt: '2026-10-05T11:20:00-03:00', packageId: 'plan-estudiante', credits: 100, amountClp: 2_990, mode: 'produccion' as const },
      { id: 'o3', paidAt: '2026-11-02T09:00:00-03:00', packageId: '10x', credits: 1_000, amountClp: 130_000, mode: 'produccion' as const },
      { id: 'o4', paidAt: '2025-03-10T09:00:00-03:00', packageId: 'x', credits: 100, amountClp: 13_000, mode: 'produccion' as const },
    ],
    queries: [
      // Clima histórico failed: settle() gave its 5 back and kept 25.
      charged(['TERRENO', 'CLIMA'], [{ packageId: 'plan-estudiante', real: true, credits: 25, pesos: 747.5 }], { failed: ['climateHistory'] }),
      charged(['INFORME'], [
        { packageId: 'x', real: true, credits: 20, pesos: 2_600 },
        { packageId: 'plan-estudiante', real: true, credits: 60, pesos: 1_794 },
      ]),
    ],
  }

  it('tells normal from academic by the package', () => {
    expect(packageSegment('100x')).toBe('normal')
    expect(packageSegment('plan-laboratorio')).toBe('academico')
    expect(packageSegment(null)).toBe('normal')
  })

  it('adds the income of the period by month and segment, with every month present', () => {
    const summary = summarizeEarnings(data, '12m', now)
    expect([summary.from, summary.to]).toEqual(['2025-12', '2026-11'])
    expect(summary.months).toHaveLength(12)
    expect(summary.income).toEqual({ normal: 143_000, academico: 2_990 })
    expect(summary.orders).toEqual({ normal: 2, academico: 1 })
    expect(summary.months.find((m) => m.month === '2026-10')!.income).toEqual({ normal: 0, academico: 2_990 })
    expect(summary.packages.map((p) => [p.name, p.amountClp])).toEqual([
      ['Paquete 10x', 130_000],
      ['Paquete x', 13_000],
      ['Plan Estudiante', 2_990],
    ])
    expect(summarizeEarnings(data, 'mes', now).income).toEqual({ normal: 130_000, academico: 0 })
    const all = summarizeEarnings(data, 'todo', now)
    expect(all.from).toBe('2025-03')
    expect(all.income.normal).toBe(156_000)
  })

  it('splits what queries kept by service, at the price of their lots', () => {
    const { charged: total, services } = summarizeEarnings(data, '12m', now)
    expect(total).toEqual({ queries: 2, credits: { normal: 20, academico: 85 }, pesos: { normal: 2_600, academico: 2_541.5 } })
    // Terreno kept its 20 credits and Clima only its delivered series, 5: exactly what settle() charged.
    const terreno = services.find((s) => s.service === 'TERRENO')!
    const clima = services.find((s) => s.service === 'CLIMA')!
    expect(terreno.credits.academico).toBe(20)
    expect(clima.credits.academico).toBe(5)
    expect(terreno.pesos.academico).toBeCloseTo(598, 6)
    expect(clima.pesos.academico).toBeCloseTo(149.5, 6)
    expect(services.find((s) => s.service === 'INFORME')).toMatchObject({ queries: 1, credits: { normal: 20, academico: 60 }, pesos: { normal: 2_600, academico: 1_794 } })
    expect(services.map((s) => s.service)).toEqual(['CLIMA', 'TERRENO', 'INFORME'])
  })

  it('counts test payments apart, out of every other figure', () => {
    const withTests = {
      orders: [
        ...data.orders,
        { id: 't1', paidAt: '2026-11-03T09:00:00-03:00', packageId: 'x', credits: 100, amountClp: 13_000, mode: 'sandbox' as const },
        { id: 't2', paidAt: '2026-11-04T09:00:00-03:00', packageId: 'plan-laboratorio', credits: 1_000, amountClp: 30_000, mode: 'simulado' as const },
      ],
      queries: [charged(['IMAGENES'], [{ packageId: 'x', real: false, credits: 30, pesos: 3_900 }], { createdAt: '2026-11-05T12:00:00-03:00' })],
    }
    const summary = summarizeEarnings(withTests, 'mes', now)
    expect(summary.test).toEqual({ orders: 2, amountClp: 43_000 })
    expect(summary.income).toEqual({ normal: 130_000, academico: 0 })
    expect(summary.orders).toEqual({ normal: 1, academico: 0 })
    expect(summary.packages.map((p) => p.packageId)).toEqual(['10x'])
    expect(summary.charged).toEqual({ queries: 0, credits: { normal: 0, academico: 0 }, pesos: { normal: 0, academico: 0 } })
    expect(summary.services).toEqual([])
    expect(summarizeEarnings(data, 'mes', now).test).toEqual({ orders: 0, amountClp: 0 })
  })

  it('leaves out queries not settled yet', () => {
    const pending = charged(['IMAGENES'], [{ packageId: 'x', real: true, credits: 30, pesos: 3_900 }])
    pending.query.chargedCredits = null
    expect(summarizeEarnings({ orders: [], queries: [pending] }, '12m', now).charged.queries).toBe(0)
  })
})
