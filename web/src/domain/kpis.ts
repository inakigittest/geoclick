import { tasksFor } from './effort'
import { DOUBLE_PRICE_ABOVE_KM2, TASKS } from './pricing'
import type { Incident, KpiResult, Query } from './types'

/** Nearest-rank percentile; null for an empty list. */
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)]
}

const secondsFormat = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 })
const percentFormat = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 })

function seconds(ms: number): string {
  return ms < 120_000 ? `${secondsFormat.format(ms / 1000)} s` : `${secondsFormat.format(ms / 60_000)} min`
}

/** "1 consulta", "3 consultas". */
function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

function share(part: number, whole: number): string {
  return `${percentFormat.format((part / whole) * 100)} %`
}

function responseMs(query: Query): number {
  return Date.parse(query.finishedAt!) - Date.parse(query.createdAt)
}

function isHistorical(query: Query): boolean {
  return tasksFor(query.request.services).some((task) => TASKS[task].group === 'historica')
}

const OPEN_METEO_DAILY_LIMIT = 10_000
const OPEN_METEO_ALERT_SHARE = 0.8
const FIRST_RESPONSE_MS = 24 * 3_600_000

/**
 * The KPIs of Tablas 43–44 that the platform's own records can measure,
 * computed from `consulta`, `consulta_producto` and `incidencia`. K2, K5 and
 * K6 come from UptimeRobot and the beta, so they are listed as such.
 */
export function computeKpis(queries: Query[], incidents: Incident[], now: Date): KpiResult[] {
  const finished = queries.filter((q) => q.finishedAt !== null)
  const quick = finished.filter((q) => !isHistorical(q))
  const quickSmall = quick.filter((q) => q.request.areaKm2 <= DOUBLE_PRICE_ABOVE_KM2).map(responseMs)
  const quickLarge = quick.filter((q) => q.request.areaKm2 > DOUBLE_PRICE_ABOVE_KM2).map(responseMs)
  const historical = finished.filter(isHistorical).map(responseMs)
  const p95Small = percentile(quickSmall, 95)
  const p95Large = percentile(quickLarge, 95)
  const p95Historical = percentile(historical, 95)

  const complete = finished.filter((q) => q.status === 'completada').length
  const delivered = finished.flatMap((q) => q.products).filter((p) => p.status === 'listo' || p.status === 'desde_cache')
  const cached = delivered.filter((p) => p.status === 'desde_cache').length

  // An incident still inside its 24 hours without an answer is not late yet: it counts once answered or overdue.
  const fromUsers = incidents.filter(
    (i) =>
      (i.origin === 'usuario' || i.origin === 'monitoreo') &&
      (i.respondedAt !== null || now.getTime() - Date.parse(i.createdAt) > FIRST_RESPONSE_MS),
  )
  const waiting = incidents.length - fromUsers.length
  const answeredInTime = fromUsers.filter(
    (i) => i.respondedAt !== null && Date.parse(i.respondedAt) - Date.parse(i.createdAt) <= FIRST_RESPONSE_MS,
  ).length

  // Each query with climate makes one Open-Meteo call for its series and at least one for the history (the
  // cell lookup; the 45 years only when the cell is new, step 5.5).
  const today = now.toISOString().slice(0, 10)
  const openMeteoCalls = queries
    .filter((q) => q.createdAt.slice(0, 10) === today)
    .reduce((sum, q) => sum + tasksFor(q.request.services).filter((t) => t === 'climateSeries' || t === 'climateHistory').length, 0)

  const quickMet =
    p95Small === null && p95Large === null ? null : (p95Small ?? 0) <= 15_000 && (p95Large ?? 0) <= 30_000

  return [
    {
      id: 'K1',
      label: 'Consulta rápida',
      value: [p95Small !== null && `${seconds(p95Small)} hasta 25 km²`, p95Large !== null && `${seconds(p95Large)} hasta 81 km²`]
        .filter(Boolean)
        .join(' · ') || '—',
      target: 'p95 ≤ 15 s (25 km²) y ≤ 30 s (81 km²)',
      met: quickMet,
      detail: `${count(quick.length, 'consulta rápida terminada', 'consultas rápidas terminadas')}`,
    },
    {
      id: 'K2',
      label: 'Disponibilidad',
      value: '—',
      target: '≥ 99 % mensual',
      met: null,
      detail: 'Se mide con UptimeRobot sobre /api/health',
      external: true,
    },
    {
      id: 'K3',
      label: 'Consultas completas',
      value: finished.length ? share(complete, finished.length) : '—',
      target: '≥ 95 %',
      met: finished.length ? complete / finished.length >= 0.95 : null,
      detail: `${complete} de ${finished.length} terminadas sin productos faltantes`,
    },
    {
      id: 'K4',
      label: 'Aciertos de caché',
      value: delivered.length ? share(cached, delivered.length) : '—',
      target: '≥ 20 %',
      met: delivered.length ? cached / delivered.length >= 0.2 : null,
      detail: `${cached} de ${delivered.length} productos entregados desde la caché`,
    },
    {
      id: 'K5',
      label: 'Primera consulta de un usuario nuevo',
      value: '—',
      target: '≤ 2 min y ≤ 4 pasos',
      met: null,
      detail: 'Se mide en la beta (semana 14)',
      external: true,
    },
    {
      id: 'K6',
      label: 'Usabilidad',
      value: '—',
      target: 'SUS ≥ 68',
      met: null,
      detail: 'Cuestionario SUS en la beta',
      external: true,
    },
    {
      id: 'K7',
      label: 'Primera respuesta a incidencias',
      value: fromUsers.length ? share(answeredInTime, fromUsers.length) : '—',
      target: '≥ 90 % en 24 h hábiles',
      met: fromUsers.length ? answeredInTime / fromUsers.length >= 0.9 : null,
      detail:
        `${answeredInTime} de ${fromUsers.length} respondidas en 24 h (corridas, sin descontar días no hábiles)` +
        (waiting ? `; ${count(waiting, 'otra aún en plazo', 'otras aún en plazo')}` : ''),
    },
    {
      id: 'K8',
      label: 'Cuota de Open-Meteo hoy',
      value: `${openMeteoCalls} de ${OPEN_METEO_DAILY_LIMIT.toLocaleString('es-CL')}`,
      target: '≤ 80 % del límite diario',
      met: openMeteoCalls <= OPEN_METEO_DAILY_LIMIT * OPEN_METEO_ALERT_SHARE,
      detail: 'Llamadas estimadas: una por serie de clima y una por clima histórico (la celda en caché evita bajar los 45 años)',
    },
    {
      id: 'K9',
      label: 'Análisis histórico',
      value: p95Historical === null ? '—' : seconds(p95Historical),
      target: 'p95 ≤ 10 min',
      met: p95Historical === null ? null : p95Historical <= 10 * 60_000,
      detail: `${count(historical.length, 'consulta con análisis histórico terminada', 'consultas con análisis histórico terminadas')}`,
    },
  ]
}
