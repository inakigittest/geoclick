import { useEffect, useMemo, useState } from 'react'
import { EARNINGS_PERIODS, monthName, SEGMENTS, summarizeEarnings, type BySegment, type EarningsPeriod, type EarningsSummary } from '../../domain/earnings'
import type { EarningsData } from '../../domain/types'
import { useSession } from '../../hooks/useSession'
import { formatClp, formatCredits, formatInteger } from '../../utils/format'
import { IncomeChart } from '../charts/IncomeChart'
import { SERIES_COLOR } from '../charts/series'
import { LoadingState } from '../ui/LoadingState'

const SEGMENT_LABEL = { normal: 'Normal', academico: 'Académico' } as const

/** The test payments of the period, said apart: they are not income. */
function testPaymentsText({ orders, amountClp }: EarningsSummary['test']): string {
  if (!orders) return 'Solo cuentan los pagos reales; no hubo pagos de prueba en este período.'
  const which = orders === 1 ? 'el pago de prueba del período' : `los ${formatInteger(orders)} pagos de prueba del período`
  return `Solo cuentan los pagos reales: ${which} (simulados o del ambiente de pruebas de la pasarela), por ${formatClp(amountClp)}, ${orders === 1 ? 'queda' : 'quedan'} fuera, igual que lo cobrado con sus créditos.`
}
const sum = (value: BySegment) => value.normal + value.academico

function Key({ segment }: { segment: keyof BySegment }) {
  return <span aria-hidden="true" className="inline-block size-2.5 shrink-0 rounded-[3px]" style={{ background: SERIES_COLOR[segment] }} />
}

/** The split of a figure, one line per segment, keyed by the chart's colours. */
function Split({ value, format }: { value: BySegment; format: (n: number) => string }) {
  return (
    <span className="flex flex-col gap-0.5 text-[13px] text-muted">
      {SEGMENTS.map(({ value: key, label }) => (
        <span key={key} className="flex items-center gap-1.5">
          <Key segment={key} />
          {label} <span className="num text-ink">{format(value[key])}</span>
        </span>
      ))}
    </span>
  )
}

/** CU-10, step 8.4, admin only: income by segment and month, packages sold and what each service charged at its exact price. */
export function EarningsPanel({ period, onPeriodChange }: { period: EarningsPeriod; onPeriodChange: (period: EarningsPeriod) => void }) {
  const { backend } = useSession()
  const [data, setData] = useState<EarningsData | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    backend.admin
      .earnings()
      .then((result) => !cancelled && setData(result))
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [backend])

  const summary = useMemo(() => (data ? summarizeEarnings(data, period) : null), [data, period])

  if (failed) {
    return (
      <p role="alert" className="text-sm text-negative">
        No se pudieron cargar las ganancias. Recarga la página para intentar de nuevo.
      </p>
    )
  }
  if (!summary) return <LoadingState message="Sumando las ganancias…" />

  const range = summary.from === summary.to ? monthName(summary.from, true) : `${monthName(summary.from, true)} a ${monthName(summary.to, true)}`
  const hasIncome = sum(summary.income) > 0

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="radiogroup" aria-label="Período" className="flex flex-wrap gap-2">
          {EARNINGS_PERIODS.map((option) => {
            const checked = option.value === period
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={checked}
                onClick={() => onPeriodChange(option.value)}
                className={`h-9 rounded-md border px-3 text-sm ${checked ? 'border-ink bg-ink text-surface' : 'border-control bg-surface text-ink hover:border-ink'}`}
              >
                {option.label}
              </button>
            )
          })}
        </div>
        <p className="text-[13px] text-muted">{range}</p>
      </div>

      <p className="text-[13px] text-muted">
        {testPaymentsText(summary.test)}
      </p>

      <dl className="grid gap-6 rounded-lg border border-line p-5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-1.5">
          <dt className="text-sm text-muted">Ingresos</dt>
          <dd className="flex flex-col gap-1.5">
            <span className="text-2xl text-ink">{formatClp(sum(summary.income))}</span>
            <Split value={summary.income} format={formatClp} />
          </dd>
        </div>
        <div className="flex flex-col gap-1.5">
          <dt className="text-sm text-muted">Órdenes pagadas</dt>
          <dd className="flex flex-col gap-1.5">
            <span className="text-2xl text-ink">{formatInteger(sum(summary.orders))}</span>
            <Split value={summary.orders} format={formatInteger} />
          </dd>
        </div>
        <div className="flex flex-col gap-1.5">
          <dt className="text-sm text-muted">Créditos cobrados</dt>
          <dd className="flex flex-col gap-1.5">
            <span className="whitespace-nowrap text-2xl text-ink">{formatCredits(sum(summary.charged.credits))}</span>
            <Split value={summary.charged.credits} format={formatInteger} />
          </dd>
        </div>
        <div className="flex flex-col gap-1.5">
          <dt className="text-sm text-muted">Valor de lo cobrado</dt>
          <dd className="flex flex-col gap-1.5">
            <span className="text-2xl text-ink">{formatClp(sum(summary.charged.pesos))}</span>
            <Split value={summary.charged.pesos} format={formatClp} />
          </dd>
        </div>
      </dl>

      <section aria-labelledby="ingresos-mes" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="ingresos-mes" className="text-base font-medium text-ink">
            Ingresos por mes
          </h2>
          <ul aria-label="Leyenda" className="flex gap-4 text-[13px] text-muted">
            {SEGMENTS.map(({ value, label }) => (
              <li key={value} className="flex items-center gap-1.5">
                <Key segment={value} />
                {label}
              </li>
            ))}
          </ul>
        </div>
        {hasIncome ? (
          <>
            <IncomeChart months={summary.months} />
            <details className="text-sm">
              <summary className="cursor-pointer text-[13px] text-muted hover:text-ink">Ver los ingresos por mes en una tabla</summary>
              <table className="mt-2 w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th scope="col" className="pb-2 pr-4 font-normal">Mes</th>
                    <th scope="col" className="pb-2 pr-4 text-right font-normal">Normal</th>
                    <th scope="col" className="pb-2 pr-4 text-right font-normal">Académico</th>
                    <th scope="col" className="pb-2 text-right font-normal">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.months.map((m) => (
                    <tr key={m.month} className="border-t border-rule">
                      <th scope="row" className="py-1.5 pr-4 text-left font-normal text-ink">{monthName(m.month, true)}</th>
                      <td className="num py-1.5 pr-4 text-right text-ink">{formatClp(m.income.normal)}</td>
                      <td className="num py-1.5 pr-4 text-right text-ink">{formatClp(m.income.academico)}</td>
                      <td className="num py-1.5 text-right text-ink">{formatClp(sum(m.income))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </>
        ) : (
          <p className="text-sm text-muted">Sin pagos reales en este período.</p>
        )}
      </section>

      <section aria-labelledby="paquetes-vendidos" className="flex flex-col gap-3">
        <h2 id="paquetes-vendidos" className="text-base font-medium text-ink">
          Paquetes y planes vendidos
        </h2>
        {summary.packages.length ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th scope="col" className="pb-2 pr-4 font-normal">Paquete</th>
                <th scope="col" className="hidden pb-2 pr-4 font-normal sm:table-cell">Tipo</th>
                <th scope="col" className="pb-2 pr-4 text-right font-normal">Órdenes</th>
                <th scope="col" className="hidden pb-2 pr-4 text-right font-normal sm:table-cell">Créditos</th>
                <th scope="col" className="pb-2 text-right font-normal">Ingresos</th>
              </tr>
            </thead>
            <tbody>
              {summary.packages.map((row) => (
                <tr key={row.packageId} className="border-t border-rule">
                  <th scope="row" className="py-2.5 pr-4 text-left font-normal text-ink">
                    {row.name}
                    <span className="flex items-center gap-1.5 text-[13px] text-muted sm:hidden">
                      <Key segment={row.segment} />
                      {SEGMENT_LABEL[row.segment]}
                    </span>
                  </th>
                  <td className="hidden py-2.5 pr-4 text-muted sm:table-cell">
                    <span className="flex items-center gap-1.5">
                      <Key segment={row.segment} />
                      {SEGMENT_LABEL[row.segment]}
                    </span>
                  </td>
                  <td className="num py-2.5 pr-4 text-right text-ink">{formatInteger(row.orders)}</td>
                  <td className="num hidden py-2.5 pr-4 text-right text-ink sm:table-cell">{formatInteger(row.credits)}</td>
                  <td className="num py-2.5 text-right text-ink">{formatClp(row.amountClp)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-muted">Sin paquetes vendidos en este período.</p>
        )}
      </section>

      <section aria-labelledby="cobrado-servicio" className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="cobrado-servicio" className="text-base font-medium text-ink">
            Cobrado por servicio
          </h2>
          <p className="text-[13px] text-muted">
            Cada crédito vale lo que costó en el paquete del que salió, el más antiguo primero. Si una consulta pidió varios servicios,
            cada uno cuenta los créditos de lo que entregó; el Informe completo cuenta como un servicio.
          </p>
        </div>
        {summary.services.length ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th scope="col" className="pb-2 pr-4 font-normal">Servicio</th>
                <th scope="col" className="hidden pb-2 pr-4 text-right font-normal md:table-cell">Consultas</th>
                <th scope="col" className="hidden pb-2 pr-4 text-right font-normal md:table-cell">Normal</th>
                <th scope="col" className="hidden pb-2 pr-4 text-right font-normal md:table-cell">Académico</th>
                <th scope="col" className="pb-2 text-right font-normal">Total</th>
              </tr>
            </thead>
            <tbody>
              {summary.services.map((row) => (
                <tr key={row.service} className="border-t border-rule align-top">
                  <th scope="row" className="py-2.5 pr-4 text-left font-normal text-ink">
                    {row.label}
                    <span className="block text-[13px] text-muted md:hidden">
                      {formatInteger(row.queries)} {row.queries === 1 ? 'consulta' : 'consultas'}
                    </span>
                    <span className="mt-1 md:hidden">
                      <Split value={row.pesos} format={formatClp} />
                    </span>
                  </th>
                  <td className="num hidden py-2.5 pr-4 text-right text-ink md:table-cell">{formatInteger(row.queries)}</td>
                  {SEGMENTS.map(({ value }) => (
                    <td key={value} className="num hidden py-2.5 pr-4 text-right md:table-cell">
                      {row.credits[value] ? (
                        <>
                          <span className="block text-ink">{formatClp(row.pesos[value])}</span>
                          <span className="block text-[13px] text-muted">{formatCredits(row.credits[value])}</span>
                        </>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                  ))}
                  <td className="num py-2.5 text-right">
                    <span className="block text-ink">{formatClp(sum(row.pesos))}</span>
                    <span className="block text-[13px] text-muted">{formatCredits(sum(row.credits))}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-muted">Sin consultas cobradas en este período.</p>
        )}
      </section>
    </div>
  )
}
