import type { Cell, Row, Sheet } from 'write-excel-file/browser'
import { EARNINGS_PERIODS, SEGMENTS, monthName, type BySegment, type EarningsSummary, type EarningsPeriod } from './earnings'
import type { PlatformStats } from './types'

/** Step 9.2: what the Excel of Estadísticas holds, the same as the screen; numbers stay numbers. */
export interface StatsWorkbookInput {
  stats: PlatformStats
  earnings: EarningsSummary
  period: EarningsPeriod
  generatedAt: Date
}

const PESOS = '"$"#,##0'
const WHOLE = '#,##0'
const SEGMENT_LABEL = { normal: 'Normal', academico: 'Académico' } as const

const head = (...titles: string[]): Row => titles.map((value) => ({ value, fontWeight: 'bold', backgroundColor: '#E8EEF0', wrap: true }))
const pesos = (value: number): Cell => ({ value, type: Number, format: PESOS })
const whole = (value: number): Cell => ({ value, type: Number, format: WHOLE })
const total = (value: BySegment) => value.normal + value.academico
/** The first day of a `YYYY-MM` month, as a date Excel shows as «noviembre 2026». */
const firstDay = (month: string) => {
  const [year, number] = month.split('-').map(Number)
  return new Date(Date.UTC(year, number - 1, 1))
}
/** DD-MM-AAAA HH:MM in Chile, as the app writes dates. */
const stamp = (moment: Date) => {
  const part = Object.fromEntries(
    new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(moment)
      .map((p) => [p.type, p.value]),
  )
  return `${part.day}-${part.month}-${part.year} ${part.hour}:${part.minute}`
}

export function statsWorkbook({ stats, earnings, period, generatedAt }: StatsWorkbookInput): Sheet<never>[] {
  const periodLabel = EARNINGS_PERIODS.find((p) => p.value === period)!.label
  const range = earnings.from === earnings.to ? monthName(earnings.from, true) : `${monthName(earnings.from, true)} a ${monthName(earnings.to, true)}`

  const summary: Row[] = [
    [{ value: 'Estadísticas de GeoClick!', fontWeight: 'bold', fontSize: 14 }],
    ['Generado el', `${stamp(generatedAt)} (hora de Chile)`],
    ['Período de las ganancias', `${periodLabel}: ${range}`],
    ['Las ganancias cuentan solo pagos reales; los pagos de prueba (simulados o del ambiente de pruebas de la pasarela) van aparte.'],
    [],
    head('Plataforma', 'Valor'),
    ['Consultas', whole(stats.queries)],
    ['Cuentas activas', whole(stats.accounts)],
    ['Créditos cobrados', whole(stats.creditsCharged)],
    [],
    head('Ganancias del período', 'Normal', 'Académico', 'Total'),
    ['Ingresos', pesos(earnings.income.normal), pesos(earnings.income.academico), pesos(total(earnings.income))],
    ['Órdenes pagadas', whole(earnings.orders.normal), whole(earnings.orders.academico), whole(total(earnings.orders))],
    ['Créditos vendidos', whole(earnings.creditsSold.normal), whole(earnings.creditsSold.academico), whole(total(earnings.creditsSold))],
    ['Créditos cobrados', whole(earnings.charged.credits.normal), whole(earnings.charged.credits.academico), whole(total(earnings.charged.credits))],
    ['Valor de lo cobrado', pesos(earnings.charged.pesos.normal), pesos(earnings.charged.pesos.academico), pesos(total(earnings.charged.pesos))],
    [],
    head('Pagos de prueba del período', 'Órdenes', 'Monto'),
    ['No cuentan como ingresos', whole(earnings.test.orders), pesos(earnings.test.amountClp)],
  ]

  const kpis: Row[] = [
    head('Indicador', 'Nombre', 'Valor', 'Meta', 'Estado', 'Detalle'),
    ...stats.kpis.map((kpi): Row => [
      kpi.id,
      kpi.label,
      kpi.value,
      kpi.target,
      kpi.met === null ? (kpi.external ? 'Sin medir aquí' : 'Sin datos aún') : kpi.met ? 'Cumple' : 'No cumple',
      kpi.detail,
    ]),
  ]

  const months: Row[] = [
    head('Mes', 'Normal', 'Académico', 'Total'),
    ...earnings.months.map((m): Row => [
      { value: firstDay(m.month), type: Date, format: 'mmmm yyyy', align: 'left' },
      pesos(m.income.normal),
      pesos(m.income.academico),
      pesos(total(m.income)),
    ]),
  ]

  const packages: Row[] = [
    head('Paquete', 'Tipo', 'Órdenes', 'Créditos', 'Ingresos'),
    ...earnings.packages.map((row): Row => [row.name, SEGMENT_LABEL[row.segment], whole(row.orders), whole(row.credits), pesos(row.amountClp)]),
  ]

  const services: Row[] = [
    head('Servicio', 'Consultas', ...SEGMENTS.flatMap(({ label }) => [`Créditos ${label.toLowerCase()}`, `Pesos ${label.toLowerCase()}`]), 'Créditos total', 'Pesos total'),
    ...earnings.services.map((row): Row => [
      row.label,
      whole(row.queries),
      ...SEGMENTS.flatMap(({ value }) => [whole(row.credits[value]), pesos(row.pesos[value])]),
      whole(total(row.credits)),
      pesos(total(row.pesos)),
    ]),
  ]

  return [
    { sheet: 'Resumen', data: summary, columns: [{ width: 28 }, { width: 16 }, { width: 16 }, { width: 16 }] },
    { sheet: 'Indicadores', data: kpis, stickyRowsCount: 1, columns: [{ width: 10 }, { width: 40 }, { width: 28 }, { width: 24 }, { width: 14 }, { width: 70 }] },
    { sheet: 'Ingresos por mes', data: months, stickyRowsCount: 1, columns: [{ width: 18 }, { width: 14 }, { width: 14 }, { width: 14 }] },
    { sheet: 'Paquetes', data: packages, stickyRowsCount: 1, columns: [{ width: 24 }, { width: 12 }, { width: 10 }, { width: 12 }, { width: 14 }] },
    { sheet: 'Por servicio', data: services, stickyRowsCount: 1, columns: [{ width: 28 }, { width: 11 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }] },
  ]
}

/** `geoclick-estadisticas-2026-11-22.xlsx`, dated in Chile. */
export function statsFileName(generatedAt: Date): string {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(generatedAt)
  return `geoclick-estadisticas-${day}.xlsx`
}
