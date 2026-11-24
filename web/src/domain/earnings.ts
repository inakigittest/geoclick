import { CREDIT_PACKAGES, SERVICES } from './pricing'
import type { ChargedQuery, EarningsData, PriceSegment, ServiceCode, TaskId } from './types'

export type EarningsPeriod = 'mes' | '12m' | 'todo'

export const EARNINGS_PERIODS: { value: EarningsPeriod; label: string }[] = [
  { value: 'mes', label: 'Este mes' },
  { value: '12m', label: 'Últimos 12 meses' },
  { value: 'todo', label: 'Desde el inicio' },
]

export const SEGMENTS: { value: PriceSegment; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'academico', label: 'Académico' },
]

export type BySegment = Record<PriceSegment, number>

export interface EarningsSummary {
  /** `YYYY-MM` of the first and last month shown. */
  from: string
  to: string
  income: BySegment
  orders: BySegment
  creditsSold: BySegment
  /** Every month of the period, oldest first, with its income. */
  months: { month: string; income: BySegment }[]
  /** Packages sold in the period, most income first. */
  packages: { packageId: string; name: string; segment: PriceSegment; orders: number; credits: number; amountClp: number }[]
  /** What settled queries kept, by the price their credits were bought at. */
  charged: { queries: number; credits: BySegment; pesos: BySegment }
  /** The same, by the service the person asked for; the full report counts as one service. */
  services: { service: ServiceCode; label: string; queries: number; credits: BySegment; pesos: BySegment }[]
  /** Test payments of the period (`simulado` or `sandbox`): no money came in, so none of the figures above counts them. */
  test: { orders: number; amountClp: number }
}

const zero = (): BySegment => ({ normal: 0, academico: 0 })

/** The package's segment; an unknown package counts as normal. */
export function packageSegment(packageId: string | null): PriceSegment {
  return CREDIT_PACKAGES.find((pkg) => pkg.id === packageId)?.segment ?? 'normal'
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const MONTHS_LONG = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** `oct 2026`, or `octubre 2026` when long. */
export function monthName(month: string, long = false): string {
  const [year, number] = month.split('-').map(Number)
  return `${(long ? MONTHS_LONG : MONTHS)[number - 1]} ${year}`
}

/** `YYYY-MM` of a moment, in Chile. */
export function monthOf(moment: string | Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit' }).format(new Date(moment))
}

function addMonths(month: string, count: number): string {
  const [year, monthNumber] = month.split('-').map(Number)
  const index = year * 12 + monthNumber - 1 + count
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}

/** The tasks of a settled query that delivered nothing: every product of the task `no_disponible`, as the worker settles. */
function failedTasks(charged: ChargedQuery): Set<TaskId> {
  const byTask = new Map<TaskId, boolean>()
  for (const product of charged.query.products) {
    byTask.set(product.task, (byTask.get(product.task) ?? true) && product.status === 'no_disponible')
  }
  return new Set([...byTask].filter(([, failed]) => failed).map(([task]) => task))
}

/**
 * How a query's charge splits among the services asked for. Without the full report there is no discount, so each
 * service kept exactly the credits of its delivered tasks; the full report is one service.
 */
export function serviceWeights(charged: ChargedQuery): Map<ServiceCode, number> {
  const services = charged.query.request.services
  if (services.includes('INFORME')) return new Map([['INFORME', 1]])
  const failed = failedTasks(charged)
  const weights = new Map<ServiceCode, number>()
  for (const service of services) {
    const tasks = SERVICES[service].tasks
    const credits = charged.query.quote.lines
      .filter((line) => tasks.includes(line.task) && !failed.has(line.task))
      .reduce((sum, line) => sum + line.credits, 0)
    if (credits > 0) weights.set(service, credits)
  }
  return weights
}

/** Splits `total` credits by `weights`, whole credits that add up to it (largest remainder). */
function splitCredits(total: number, weights: Map<ServiceCode, number>): Map<ServiceCode, number> {
  const sum = [...weights.values()].reduce((a, b) => a + b, 0)
  const exact = [...weights].map(([service, weight]) => ({ service, value: (total * weight) / sum }))
  const result = new Map(exact.map(({ service, value }) => [service, Math.floor(value)]))
  let left = total - [...result.values()].reduce((a, b) => a + b, 0)
  for (const { service } of [...exact].sort((a, b) => (b.value % 1) - (a.value % 1))) {
    if (left-- <= 0) break
    result.set(service, result.get(service)! + 1)
  }
  return result
}

/**
 * Step 8.4: income by month and segment, packages sold, and what the queries charged at their exact price. Only real
 * payments count; test payments (simulated or a gateway's sandbox) are only counted apart, in `test`.
 */
export function summarizeEarnings(data: EarningsData, period: EarningsPeriod, now = new Date()): EarningsSummary {
  const to = monthOf(now)
  const earliest = [...data.orders.map((order) => order.paidAt), ...data.queries.map((item) => item.query.createdAt)]
    .map(monthOf)
    .reduce((min, month) => (month < min ? month : min), to)
  const from = period === 'mes' ? to : period === '12m' ? addMonths(to, -11) : earliest
  const inPeriod = (moment: string) => {
    const month = monthOf(moment)
    return month >= from && month <= to
  }

  const months = new Map<string, BySegment>()
  for (let month = from; month <= to; month = addMonths(month, 1)) months.set(month, zero())

  const income = zero()
  const orders = zero()
  const creditsSold = zero()
  const packages = new Map<string, EarningsSummary['packages'][number]>()
  const test = { orders: 0, amountClp: 0 }
  for (const order of data.orders.filter((item) => inPeriod(item.paidAt))) {
    if (order.mode !== 'produccion') {
      test.orders += 1
      test.amountClp += order.amountClp
      continue
    }
    const segment = packageSegment(order.packageId)
    income[segment] += order.amountClp
    orders[segment] += 1
    creditsSold[segment] += order.credits
    months.get(monthOf(order.paidAt))![segment] += order.amountClp
    const pkg = CREDIT_PACKAGES.find((item) => item.id === order.packageId)
    const row = packages.get(order.packageId) ?? { packageId: order.packageId, name: pkg?.name ?? order.packageId, segment, orders: 0, credits: 0, amountClp: 0 }
    row.orders += 1
    row.credits += order.credits
    row.amountClp += order.amountClp
    packages.set(order.packageId, row)
  }

  const charged = { queries: 0, credits: zero(), pesos: zero() }
  const services = new Map<ServiceCode, EarningsSummary['services'][number]>()
  // Only settled queries: until then the credits are reserved, not charged.
  for (const item of data.queries.filter((entry) => entry.query.chargedCredits !== null && inPeriod(entry.query.createdAt))) {
    const credits = zero()
    const pesos = zero()
    for (const charge of item.charges.filter((entry) => entry.real)) {
      credits[packageSegment(charge.packageId)] += charge.credits
      pesos[packageSegment(charge.packageId)] += charge.pesos
    }
    if (credits.normal + credits.academico <= 0) continue
    charged.queries += 1
    const weights = serviceWeights(item)
    const weightSum = [...weights.values()].reduce((a, b) => a + b, 0)
    for (const { value: segment } of SEGMENTS) {
      charged.credits[segment] += credits[segment]
      charged.pesos[segment] += pesos[segment]
      const split = splitCredits(credits[segment], weights)
      for (const [service, weight] of weights) {
        const row = services.get(service) ?? { service, label: SERVICES[service].label, queries: 0, credits: zero(), pesos: zero() }
        row.credits[segment] += split.get(service)!
        row.pesos[segment] += (pesos[segment] * weight) / weightSum
        services.set(service, row)
      }
    }
    for (const service of weights.keys()) services.get(service)!.queries += 1
  }

  const order = Object.keys(SERVICES) as ServiceCode[]
  return {
    from,
    to,
    income,
    orders,
    creditsSold,
    months: [...months].map(([month, amounts]) => ({ month, income: amounts })),
    packages: [...packages.values()].sort((a, b) => b.amountClp - a.amountClp),
    charged,
    services: [...services.values()].sort((a, b) => order.indexOf(a.service) - order.indexOf(b.service)),
    test,
  }
}
