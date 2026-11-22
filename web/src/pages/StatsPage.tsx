import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { DownloadStatsButton } from '../components/stats/DownloadStatsButton'
import { EarningsPanel } from '../components/stats/EarningsPanel'
import { LoadingState } from '../components/ui/LoadingState'
import { EARNINGS_PERIODS, type EarningsPeriod } from '../domain/earnings'
import type { KpiResult, PlatformStats } from '../domain/types'
import { useSession } from '../hooks/useSession'
import { formatCredits, formatInteger } from '../utils/format'

function Verdict({ kpi: { met, external } }: { kpi: KpiResult }) {
  if (met === null) return <span className="text-muted">{external ? 'Sin medir aquí' : 'Sin datos aún'}</span>
  return met ? (
    <span className="rounded-full bg-pill-positive-bg px-2.5 py-0.5 text-xs font-medium text-pill-positive-ink">Cumple</span>
  ) : (
    <span className="rounded-full bg-pill-negative-bg px-2.5 py-0.5 text-xs font-medium text-pill-negative-ink">No cumple</span>
  )
}

/** CU-10, admin only: the KPIs of the ES2 report (Tablas 43–44) from the platform's own records. */
function IndicatorsPanel() {
  const { backend } = useSession()
  const [stats, setStats] = useState<PlatformStats | null>(null)

  useEffect(() => {
    let cancelled = false
    backend.admin.stats().then((result) => !cancelled && setStats(result))
    return () => {
      cancelled = true
    }
  }, [backend])

  if (!stats) return <LoadingState message="Calculando los indicadores…" />

  const measured = stats.kpis.filter((k) => k.met !== null)
  const failing = measured.filter((k) => !k.met)

  return (
    <div className="flex flex-col gap-8">
      <p className="text-sm text-muted">
        {failing.length === 0
          ? `Los ${measured.length} indicadores que mide la plataforma cumplen su meta.`
          : `${failing.length} de ${measured.length} indicadores no cumplen: ${failing.map((k) => k.id).join(', ')}.`}
      </p>

      <dl className="grid gap-6 rounded-lg border border-line p-5 sm:grid-cols-3">
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-muted">Consultas</dt>
          <dd className="num text-2xl text-ink">{formatInteger(stats.queries)}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-muted">Cuentas activas</dt>
          <dd className="num text-2xl text-ink">{formatInteger(stats.accounts)}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-muted">Créditos cobrados</dt>
          <dd className="num whitespace-nowrap text-2xl text-ink">{formatCredits(stats.creditsCharged)}</dd>
        </div>
      </dl>

      <section aria-labelledby="kpi-titulo" className="flex flex-col gap-3">
        <h2 id="kpi-titulo" className="text-base font-medium text-ink">
          Indicadores
        </h2>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th scope="col" className="pb-2 pr-4 font-normal">Indicador</th>
              <th scope="col" className="pb-2 pr-4 text-right font-normal">Valor</th>
              <th scope="col" className="hidden pb-2 pr-4 font-normal md:table-cell">Meta</th>
              <th scope="col" className="pb-2 font-normal">Estado</th>
            </tr>
          </thead>
          <tbody>
            {stats.kpis.map((kpi) => (
              <tr key={kpi.id} className="border-t border-rule align-top">
                <td className="py-2.5 pr-4">
                  <span className="text-ink">
                    <span className="text-muted">{kpi.id}</span> {kpi.label}
                  </span>
                  <span className="block text-[13px] text-muted">{kpi.detail}</span>
                  <span className="block text-[13px] text-muted md:hidden">Meta: {kpi.target}</span>
                </td>
                <td className="num py-2.5 pr-4 text-right text-ink break-words">{kpi.value}</td>
                <td className="hidden py-2.5 pr-4 text-muted md:table-cell">{kpi.target}</td>
                <td className="whitespace-nowrap py-2.5">
                  <Verdict kpi={kpi} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}

const VIEWS = [
  { value: 'indicadores', label: 'Indicadores' },
  { value: 'ganancias', label: 'Ganancias' },
] as const
type View = (typeof VIEWS)[number]['value']

const DEFAULT_PERIOD: EarningsPeriod = '12m'

/**
 * CU-10: the KPIs and, since step 8.4, the earnings. The view and the earnings' period are in the address
 * (`?vista=ganancias&periodo=todo`), so the Excel (step 9.2) takes the period chosen from either tab.
 */
export function StatsPage() {
  const [params, setParams] = useSearchParams()
  const view: View = params.get('vista') === 'ganancias' ? 'ganancias' : 'indicadores'
  const period = EARNINGS_PERIODS.find((p) => p.value === params.get('periodo'))?.value ?? DEFAULT_PERIOD
  const tabs = useRef<(HTMLButtonElement | null)[]>([])

  function show(nextView: View, nextPeriod: EarningsPeriod) {
    setParams(
      { ...(nextView !== 'indicadores' && { vista: nextView }), ...(nextPeriod !== DEFAULT_PERIOD && { periodo: nextPeriod }) },
      { replace: true },
    )
  }
  const select = (next: View) => show(next, period)

  function onKeyDown(event: KeyboardEvent, index: number) {
    const next = event.key === 'ArrowRight' ? (index + 1) % VIEWS.length : event.key === 'ArrowLeft' ? (index + VIEWS.length - 1) % VIEWS.length : null
    if (next === null) return
    event.preventDefault()
    select(VIEWS[next].value)
    tabs.current[next]?.focus()
  }

  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      <title>{view === 'ganancias' ? 'Ganancias · Estadísticas · GeoClick!' : 'Estadísticas · GeoClick!'}</title>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <h1 className="text-[22px] font-semibold text-ink">Estadísticas</h1>
        <DownloadStatsButton period={period} />
      </div>
      <div role="tablist" aria-label="Qué ver" className="flex gap-6 border-b border-line">
        {VIEWS.map((tab, index) => {
          const selected = tab.value === view
          return (
            <button
              key={tab.value}
              ref={(element) => {
                tabs.current[index] = element
              }}
              type="button"
              role="tab"
              id={`pestana-${tab.value}`}
              aria-selected={selected}
              aria-controls={`panel-${tab.value}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(tab.value)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={`-mb-px border-b-2 pb-2 text-sm ${selected ? 'border-ink font-medium text-ink' : 'border-transparent text-muted hover:text-ink'}`}
            >
              {tab.label}
            </button>
          )
        })}
      </div>
      <div role="tabpanel" id={`panel-${view}`} aria-labelledby={`pestana-${view}`}>
        {view === 'ganancias' ? <EarningsPanel period={period} onPeriodChange={(next) => show(view, next)} /> : <IndicatorsPanel />}
      </div>
    </div>
  )
}
