import { describe, expect, it } from 'vitest'
import type { CellObject, Row } from 'write-excel-file/browser'
import { createMockServer, SAMPLE_PASSWORD } from '../services/mock/mockBackend'
import { summarizeEarnings } from './earnings'
import { statsFileName, statsWorkbook } from './statsWorkbook'

const NOW = new Date('2026-11-22T15:30:00Z')

async function workbook() {
  const backend = createMockServer()
  await backend.auth.signIn('admin@example.cl', SAMPLE_PASSWORD)
  const stats = await backend.admin.stats()
  const earnings = summarizeEarnings(await backend.admin.earnings(), 'todo', NOW)
  return { stats, earnings, sheets: statsWorkbook({ stats, earnings, period: 'todo', generatedAt: NOW }) }
}

const value = (cell: Row[number]) => (cell && typeof cell === 'object' && 'value' in cell ? (cell as CellObject).value : cell)
const rowNamed = (rows: Row[], name: string) => rows.find((row) => value(row[0]) === name)!

describe('the Excel of Estadísticas (step 9.2)', () => {
  it('has the summary, the indicators and the three earnings tables, as on screen', async () => {
    const { sheets, stats, earnings } = await workbook()
    expect(sheets.map((s) => s.sheet)).toEqual(['Resumen', 'Indicadores', 'Ingresos por mes', 'Paquetes', 'Por servicio'])
    const [summary, kpis, months, packages, services] = sheets.map((s) => s.data)

    expect(value(summary[1][1])).toBe('22-11-2026 12:30 (hora de Chile)')
    expect(value(rowNamed(summary, 'Consultas')[1])).toBe(stats.queries)
    expect(kpis).toHaveLength(stats.kpis.length + 1)
    expect(kpis[1].map(value).slice(0, 2)).toEqual([stats.kpis[0].id, stats.kpis[0].label])

    // Numbers are numbers, and the tables add up to the summary.
    const income = rowNamed(summary, 'Ingresos')
    expect(value(income[3])).toBe(earnings.income.normal + earnings.income.academico)
    const monthly = months.slice(1).reduce((sum, row) => sum + (value(row[3]) as number), 0)
    expect(monthly).toBe(value(income[3]))
    expect(packages.slice(1).reduce((sum, row) => sum + (value(row[4]) as number), 0)).toBe(value(income[3]))
    const charged = services.slice(1).reduce((sum, row) => sum + (value(row[7]) as number), 0)
    expect(charged).toBeCloseTo(value(rowNamed(summary, 'Valor de lo cobrado')[3]) as number, 6)
    expect(value(months[1][0])).toBeInstanceOf(Date)
    expect(packages.slice(1).map((row) => value(row[1]))).toContain('Académico')
    expect(rowNamed(summary, 'No cuentan como ingresos').slice(1).map(value)).toEqual([earnings.test.orders, earnings.test.amountClp])
  })

  it('is named after the day in Chile', () => {
    expect(statsFileName(new Date('2026-11-23T02:00:00Z'))).toBe('geoclick-estadisticas-2026-11-22.xlsx')
  })
})
