import {
  AREA_LIMIT_KM2,
  BUNDLE_PRICE_DENOMINATOR,
  BUNDLE_PRICE_NUMERATOR,
  DOUBLE_PRICE_ABOVE_KM2,
  MIN_HISTORICAL_YEARS,
  PERIOD_FACTOR_MAX,
  PERIOD_FACTOR_MIN,
  RADAR_PASSES_PER_YEAR,
  REFERENCE_YEARS,
  SERVICES,
  TASKS,
} from './pricing'
import type { IsoDate, QueryGroup, QueryRequest, Quote, QuoteLine, ServiceCode, TaskId, UserType } from './types'

const MS_PER_DAY = 86_400_000
const DAYS_PER_YEAR = 365.25

/** Years covered by an inclusive date range. */
export function periodYears(dateFrom: IsoDate, dateTo: IsoDate): number {
  const days = (Date.parse(dateTo) - Date.parse(dateFrom)) / MS_PER_DAY + 1
  return days / DAYS_PER_YEAR
}

/** `factor_area` of the data model: 1 up to 25 km², 2 above. */
export function areaFactor(areaKm2: number): 1 | 2 {
  return areaKm2 > DOUBLE_PRICE_ABOVE_KM2 ? 2 : 1
}

/**
 * Years over the reference, to two decimals so a day more or less (leap
 * years, inclusive ends) does not tip a price over to the next credit.
 */
export function periodFactor(years: number): number {
  const factor = Math.round((years / REFERENCE_YEARS) * 100) / 100
  return Math.min(PERIOD_FACTOR_MAX, Math.max(PERIOD_FACTOR_MIN, factor))
}

/** Unique tasks the chosen services need; the full report replaces the rest. */
export function tasksFor(services: QueryRequest['services']): TaskId[] {
  const chosen = services.includes('INFORME') ? ['INFORME' as const] : services
  return [...new Set(chosen.flatMap((service) => SERVICES[service].tasks))]
}

export type AreaLimitIssue =
  | { code: 'area_excede_tipo'; limitKm2: number; upgradeTo: UserType }
  | { code: 'area_excede_maximo'; limitKm2: number }

/** Tabla 9: 25 km² for a normal user, 81 km² for an advanced one. */
export function checkAreaLimit(areaKm2: number, userType: UserType): AreaLimitIssue | null {
  const maxKm2 = AREA_LIMIT_KM2.avanzado
  if (areaKm2 > maxKm2) return { code: 'area_excede_maximo', limitKm2: maxKm2 }
  if (areaKm2 > AREA_LIMIT_KM2[userType]) {
    return { code: 'area_excede_tipo', limitKm2: AREA_LIMIT_KM2[userType], upgradeTo: 'avanzado' }
  }
  return null
}

export type RequestIssue =
  | { code: 'sin_servicios' }
  | { code: 'area_invalida' }
  | { code: 'fechas_invalidas' }
  | AreaLimitIssue
  | { code: 'periodo_corto'; minYears: number }
  | { code: 'comparacion_sin_imagenes' }
  | { code: 'comparacion_invalida' }
  /** Set by the API when the catalog has a product of the service switched off (CU-09). */
  | { code: 'servicio_no_disponible'; service: ServiceCode }
  /** Set by the API: the STAC catalog has no scene for the task in that window (CU-17). Nothing is charged. */
  | { code: 'sin_imagenes'; task: TaskId; source: string; dateFrom: IsoDate; dateTo: IsoDate; comparison: boolean }

/**
 * Checks what the client can know before asking the API (CU-11). Whether the
 * polygon lies in continental Chile and whether data exists for the dates
 * (CU-17) are checked elsewhere.
 */
export function validateRequest(request: QueryRequest, userType: UserType): RequestIssue[] {
  const issues: RequestIssue[] = []

  if (request.services.length === 0) issues.push({ code: 'sin_servicios' })
  if (!(request.areaKm2 > 0)) issues.push({ code: 'area_invalida' })

  const from = Date.parse(request.dateFrom)
  const to = Date.parse(request.dateTo)
  if (Number.isNaN(from) || Number.isNaN(to) || to < from) {
    issues.push({ code: 'fechas_invalidas' })
  } else {
    const needsHistory = tasksFor(request.services).some((task) => TASKS[task].scalesWithPeriod)
    // Two decimals, so "the last year" (365 days, 0.999 years) counts as one.
    const years = Math.round(periodYears(request.dateFrom, request.dateTo) * 100) / 100
    if (needsHistory && years < MIN_HISTORICAL_YEARS) {
      issues.push({ code: 'periodo_corto', minYears: MIN_HISTORICAL_YEARS })
    }
  }

  if (request.compare) {
    const compareTasks = tasksFor(request.services)
    if (!compareTasks.includes('opticalRecent')) issues.push({ code: 'comparacion_sin_imagenes' })
    const cFrom = Date.parse(request.compare.dateFrom)
    const cTo = Date.parse(request.compare.dateTo)
    // The comparison looks back: its window must end before the main period does.
    if (Number.isNaN(cFrom) || Number.isNaN(cTo) || cTo < cFrom || request.compare.dateTo >= request.dateTo) {
      issues.push({ code: 'comparacion_invalida' })
    }
  }

  const limitIssue = checkAreaLimit(request.areaKm2, userType)
  if (limitIssue) issues.push(limitIssue)

  return issues
}

/** Rounds up, ignoring floating-point noise such as 25.000000000004. */
function ceilCredits(value: number): number {
  return Math.ceil(value - 1e-9)
}

/**
 * Estimates the effort of a request and prices it in credits. The API runs
 * the same calculation after checking the STAC catalog (CU-17), and its
 * quote, with the real scene count, is the one that gets reserved.
 */
export function quoteRequest(request: QueryRequest): Quote {
  const factor = areaFactor(request.areaKm2)
  const years = periodYears(request.dateFrom, request.dateTo)

  const lines: QuoteLine[] = tasksFor(request.services).map((taskId) => {
    const task = TASKS[taskId]
    const pFactor = task.scalesWithPeriod ? periodFactor(years) : 1
    const effort = task.baseEffort * factor * pFactor
    return {
      task: taskId,
      label: task.label,
      products: task.products,
      group: task.group,
      baseEffort: task.baseEffort,
      areaFactor: factor,
      periodFactor: pFactor,
      effort,
      credits: ceilCredits(effort),
      ...(taskId === 'radarHistory' && { estimatedScenes: Math.round(years * RADAR_PASSES_PER_YEAR) }),
    }
  })

  const subtotal = lines.reduce((sum, line) => sum + line.credits, 0)
  const total = request.services.includes('INFORME')
    ? Math.ceil((subtotal * BUNDLE_PRICE_NUMERATOR) / BUNDLE_PRICE_DENOMINATOR)
    : subtotal
  const groups = [...new Set(lines.map((line) => line.group))] as QueryGroup[]

  return {
    areaKm2: request.areaKm2,
    areaFactor: factor,
    periodYears: years,
    lines,
    subtotalCredits: subtotal,
    bundleDiscountCredits: subtotal - total,
    totalCredits: total,
    groups,
    isEstimate: true,
  }
}

export type BalanceCheck =
  | { ok: true; balanceAfter: number }
  | { ok: false; reason: 'saldo_insuficiente'; missingCredits: number }
  | { ok: false; reason: 'tope_mensual'; remainingThisMonth: number }

/** CU-18: balance and, for organisation members, the monthly cap. */
export function checkBalance(
  totalCredits: number,
  balance: number,
  monthly?: { cap: number; usedThisMonth: number },
): BalanceCheck {
  if (monthly && monthly.usedThisMonth + totalCredits > monthly.cap) {
    return { ok: false, reason: 'tope_mensual', remainingThisMonth: Math.max(0, monthly.cap - monthly.usedThisMonth) }
  }
  if (totalCredits > balance) {
    return { ok: false, reason: 'saldo_insuficiente', missingCredits: totalCredits - balance }
  }
  return { ok: true, balanceAfter: balance - totalCredits }
}
