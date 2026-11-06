import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { monthName, type BySegment } from '../../domain/earnings'
import { niceTicks } from '../../domain/legends'
import { formatClp } from '../../utils/format'
import { SERIES_COLOR } from './series'

const HEIGHT = 240
const MARGIN = { top: 12, right: 8, bottom: 34, left: 56 }
const GAP = 2
const compact = new Intl.NumberFormat('es-CL', { notation: 'compact', maximumFractionDigits: 1 })

/** A column segment: 4px rounded at its data end, square at the baseline or where it meets the segment below. */
function segment(x: number, top: number, width: number, height: number, rounded: boolean): string {
  const r = rounded ? Math.min(4, width / 2, height) : 0
  return `M${x},${top + height}V${top + r}Q${x},${top} ${x + r},${top}H${x + width - r}Q${x + width},${top} ${x + width},${top + r}V${top + height}Z`
}

interface IncomeChartProps {
  months: { month: string; income: BySegment }[]
}

/** Step 8.4: income per month, normal under académico, to the dataviz mark rules; every value is also in the table. */
export function IncomeChart({ months }: IncomeChartProps) {
  const [active, setActive] = useState<number | null>(null)
  // Drawn at its real width, so the text keeps its size on every screen.
  const box = useRef<HTMLDivElement>(null)
  const [WIDTH, setWidth] = useState(640)
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const [focusIndex, setFocusIndex] = useState(months.length - 1)
  const refs = useRef<(SVGRectElement | null)[]>([])
  const totals = months.map((m) => m.income.normal + m.income.academico)
  const max = Math.max(...totals, 1)
  const ticks = niceTicks(0, max, 4)
  while (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + (ticks[1] - ticks[0]))
  const yMax = ticks[ticks.length - 1]
  const plotW = WIDTH - MARGIN.left - MARGIN.right
  const plotH = HEIGHT - MARGIN.top - MARGIN.bottom
  const n = months.length
  const band = plotW / n
  const barW = Math.min(24, band * 0.6)
  const x = (i: number) => MARGIN.left + (i + 0.5) * band
  const y = (value: number) => MARGIN.top + (1 - value / yMax) * plotH
  // About 34 px per month label; on narrow screens every second or third month.
  const labelEvery = Math.max(1, Math.ceil(34 / band))

  const describe = (i: number) =>
    `${monthName(months[i].month, true)}: ${formatClp(totals[i])}; normal ${formatClp(months[i].income.normal)}, académico ${formatClp(months[i].income.academico)}`

  function move(event: KeyboardEvent, i: number) {
    const next = event.key === 'ArrowRight' ? i + 1 : event.key === 'ArrowLeft' ? i - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? n - 1 : null
    if (next === null || next < 0 || next >= n) return
    event.preventDefault()
    setFocusIndex(next)
    refs.current[next]?.focus()
  }

  const shown = active ?? null
  return (
    <div ref={box} className="relative">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} width={WIDTH} height={HEIGHT} className="block max-w-full overflow-visible" role="group" aria-label="Ingresos por mes; flechas para recorrer los meses">
        {ticks.map((tick) => (
          <g key={tick} aria-hidden="true">
            <line x1={MARGIN.left} x2={WIDTH - MARGIN.right} y1={y(tick)} y2={y(tick)} stroke={tick === 0 ? 'var(--color-control)' : 'var(--color-rule)'} strokeWidth={1} />
            <text x={MARGIN.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="num fill-muted text-[11px]">
              {tick === 0 ? '$0' : `$${compact.format(tick)}`}
            </text>
          </g>
        ))}

        {months.map((m, i) => {
          const left = x(i) - barW / 2
          const normalTop = y(m.income.normal)
          const hasAcademic = m.income.academico > 0
          const academicBottom = normalTop - (m.income.normal > 0 ? GAP : 0)
          const academicTop = y(m.income.normal + m.income.academico)
          const highlighted = shown === i
          return (
            <g key={m.month} opacity={shown === null || highlighted ? 1 : 0.55} aria-hidden="true">
              {m.income.normal > 0 && (
                <path d={segment(left, normalTop, barW, y(0) - normalTop, !hasAcademic)} fill={SERIES_COLOR.normal} />
              )}
              {hasAcademic && academicBottom - academicTop > 0 && (
                <path d={segment(left, academicTop, barW, academicBottom - academicTop, true)} fill={SERIES_COLOR.academico} />
              )}
            </g>
          )
        })}

        {months.map((m, i) =>
          i % labelEvery === 0 ? (
            <text key={m.month} x={x(i)} y={HEIGHT - 18} textAnchor="middle" className="fill-muted text-[11px]" aria-hidden="true">
              <tspan>{monthName(m.month).split(' ')[0]}</tspan>
              {(i === 0 || m.month.endsWith('-01')) && (
                <tspan x={x(i)} dy="13">
                  {m.month.slice(0, 4)}
                </tspan>
              )}
            </text>
          ) : null,
        )}

        {/* Hit areas: the whole band of each month, one tab stop for the chart, arrows between months. */}
        {months.map((m, i) => (
          <rect
            key={m.month}
            ref={(element) => {
              refs.current[i] = element
            }}
            x={MARGIN.left + i * band}
            y={MARGIN.top}
            width={band}
            height={plotH}
            fill="transparent"
            role="img"
            aria-label={describe(i)}
            tabIndex={i === focusIndex ? 0 : -1}
            className="outline-none focus-visible:stroke-ink focus-visible:[stroke-width:2]"
            onPointerEnter={() => setActive(i)}
            onPointerLeave={() => setActive(null)}
            onFocus={() => {
              setActive(i)
              setFocusIndex(i)
            }}
            onBlur={() => setActive(null)}
            onKeyDown={(event) => move(event, i)}
          />
        ))}
      </svg>

      {shown !== null && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 z-10 w-max -translate-x-1/2 rounded-md border border-line bg-surface px-3 py-2 text-[13px] shadow-sm"
          style={{ left: `${Math.min(85, Math.max(15, (x(shown) / WIDTH) * 100))}%` }}
        >
          <p className="num text-sm font-semibold text-ink">{formatClp(totals[shown])}</p>
          <p className="mb-1 text-muted">{monthName(months[shown].month, true)}</p>
          {(['normal', 'academico'] as const).map((key) => (
            <p key={key} className="flex items-center gap-2 text-muted">
              <span className="inline-block h-0.5 w-3 rounded-full" style={{ background: SERIES_COLOR[key] }} />
              <span className="num font-medium text-ink">{formatClp(months[shown].income[key])}</span>
              {key === 'normal' ? 'Normal' : 'Académico'}
            </p>
          ))}
        </div>
      )}
    </div>
  )
}
