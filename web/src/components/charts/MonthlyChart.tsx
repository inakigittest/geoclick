import { niceTicks } from '../../domain/legends'
import type { MonthlySeries } from '../../domain/types'

const WIDTH = 640
const HEIGHT = 200
const MARGIN = { top: 10, right: 8, bottom: 24, left: 44 }
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const valueFormat = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 })

/** Round ticks whose top sits at or above the maximum, so no mark touches the plot's edge. */
function yTicks(min: number, max: number): number[] {
  const ticks = niceTicks(min, max, 4)
  const step = ticks[1] - ticks[0]
  while (ticks[0] > min) ticks.unshift(Math.round((ticks[0] - step) * 1e6) / 1e6)
  while (ticks[ticks.length - 1] < max) ticks.push(Math.round((ticks[ticks.length - 1] + step) * 1e6) / 1e6)
  return ticks
}

interface MonthlyChartProps {
  series: MonthlySeries
  kind: 'bars' | 'line'
  label: string
  /** CSS colour; one hue per chart. */
  color: string
}

/** A monthly series drawn to the app-screen chart rules (app-screens.md §6). */
export function MonthlyChart({ series, kind, label, color }: MonthlyChartProps) {
  const values = series.months.map((m) => m.value)
  const min = kind === 'bars' ? 0 : Math.floor(Math.min(...values))
  const max = Math.max(...values)
  const ticks = yTicks(min, max)
  const yMin = ticks[0]
  const yMax = ticks[ticks.length - 1]
  const plotW = WIDTH - MARGIN.left - MARGIN.right
  const plotH = HEIGHT - MARGIN.top - MARGIN.bottom
  const n = series.months.length
  const x = (i: number) => MARGIN.left + ((i + 0.5) / n) * plotW
  const y = (v: number) => MARGIN.top + (1 - (v - yMin) / (yMax - yMin || 1)) * plotH

  // One label per year on long series (every other year past 8), one per quarter on short ones.
  const yearly = n > 24
  const everyYears = n > 96 ? 2 : 1
  const xLabels = series.months
    .map((m, i) => ({ i, year: Number(m.month.slice(0, 4)), month: Number(m.month.slice(5, 7)) }))
    .filter(({ year, month, i }) => (yearly ? month === 1 && year % everyYears === 0 : i % 3 === 0))

  const peak = series.months[values.indexOf(max)]
  const summary = `${label}, de ${series.months[0].month} a ${series.months[n - 1].month}; máximo ${valueFormat.format(max)} ${series.unit} en ${peak.month}.`

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-auto w-full" role="img" aria-label={summary}>
      {ticks.map((tick) => (
        <g key={tick}>
          <line
            x1={MARGIN.left}
            x2={WIDTH - MARGIN.right}
            y1={y(tick)}
            y2={y(tick)}
            stroke={tick === yMin ? 'var(--color-control)' : 'var(--color-rule)'}
            strokeWidth={1}
          />
          <text x={MARGIN.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="num fill-muted text-[11px]">
            {valueFormat.format(tick)}
          </text>
        </g>
      ))}

      {kind === 'bars' &&
        series.months.map((m, i) => {
          const barW = Math.max(1, (plotW / n) * 0.7)
          return <rect key={m.month} x={x(i) - barW / 2} y={y(m.value)} width={barW} height={y(yMin) - y(m.value)} fill={color} />
        })}

      {kind === 'line' && (
        <polyline
          points={series.months.map((m, i) => `${x(i)},${y(m.value)}`).join(' ')}
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeLinejoin="round"
        />
      )}

      {xLabels.map(({ i, year, month }) => (
        <text key={i} x={x(i)} y={HEIGHT - 6} textAnchor="middle" className="num fill-muted text-[11px]">
          {yearly ? year : `${MONTHS[month - 1]} ${year}`}
        </text>
      ))}
    </svg>
  )
}
