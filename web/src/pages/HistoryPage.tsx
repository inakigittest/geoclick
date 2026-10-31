import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { QueryStatusPill } from '../components/shared/QueryStatusPill'
import { LinkButton } from '../components/ui/Button'
import { LoadingState } from '../components/ui/LoadingState'
import { SERVICES } from '../domain/pricing'
import type { Query } from '../domain/types'
import { useSession } from '../hooks/useSession'
import { formatDate } from '../utils/dates'
import { formatCredits, formatInteger, formatKm2, formatQueryId } from '../utils/format'

const timeFormat = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Santiago' })

function servicesLabel(query: Query): string {
  return query.request.services.map((service) => SERVICES[service].label).join(', ')
}

/** What a query cost: charged once settled, reserved while it runs. */
function creditsOf(query: Query): { value: number; settled: boolean } {
  return query.chargedCredits !== null
    ? { value: query.chargedCredits, settled: true }
    : { value: query.reservedCredits, settled: false }
}

/** CU-07: every query of the account, newest first, each one a click from its results. */
export function HistoryPage() {
  const { backend } = useSession()
  const [queries, setQueries] = useState<Query[] | null>(null)

  useEffect(() => {
    let cancelled = false
    backend.queries.listQueries().then((list) => !cancelled && setQueries(list))
    return () => {
      cancelled = true
    }
  }, [backend])

  if (!queries) return <LoadingState message="Cargando el historial…" />

  const charged = queries.reduce((sum, query) => sum + (query.chargedCredits ?? 0), 0)
  const link = 'font-medium text-ink underline decoration-control underline-offset-4 hover:decoration-ink'

  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      <title>Historial · GeoClick!</title>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-[22px] font-semibold text-ink">Historial</h1>
          <p className="num text-sm text-muted">
            {queries.length === 1 ? '1 consulta' : `${formatInteger(queries.length)} consultas`} · {formatCredits(charged)} cobrados
          </p>
        </div>
        <LinkButton to="/consultar">Nueva consulta</LinkButton>
      </div>

      {queries.length === 0 ? (
        <p className="rounded-md border border-dashed border-control px-4 py-5 text-sm text-ink">
          Aún no haces consultas. Dibuja un área en Nueva consulta y aparecerá aquí con sus resultados.
        </p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th scope="col" className="pb-2 pr-4 font-normal">Consulta</th>
              <th scope="col" className="hidden pb-2 pr-4 font-normal md:table-cell">Fecha</th>
              <th scope="col" className="hidden pb-2 pr-4 text-right font-normal sm:table-cell">Área</th>
              <th scope="col" className="hidden pb-2 pr-4 font-normal lg:table-cell">Servicios</th>
              <th scope="col" className="hidden pb-2 pr-4 font-normal xl:table-cell">Período</th>
              <th scope="col" className="pb-2 pr-4 font-normal">Estado</th>
              <th scope="col" className="pb-2 text-right font-normal">Créditos</th>
            </tr>
          </thead>
          <tbody>
            {queries.map((query) => {
              const credits = creditsOf(query)
              const created = new Date(query.createdAt)
              return (
                <tr key={query.id} className="border-t border-rule align-top">
                  <td className="py-3 pr-4">
                    <Link to={`/consultas/${query.id}`} className={link}>
                      {formatQueryId(query.id)}
                    </Link>
                    {/* Below md the hidden columns travel here as a second line. */}
                    <p className="num mt-0.5 text-[13px] text-muted md:hidden">
                      {formatDate(query.createdAt)} · {formatKm2(query.request.areaKm2)}
                    </p>
                    <p className="mt-0.5 text-[13px] text-muted lg:hidden">{servicesLabel(query)}</p>
                  </td>
                  <td className="num hidden py-3 pr-4 text-ink md:table-cell">
                    {formatDate(query.createdAt)} <span className="text-muted">{timeFormat.format(created)}</span>
                  </td>
                  <td className="num hidden py-3 pr-4 text-right text-ink sm:table-cell">{formatKm2(query.request.areaKm2)}</td>
                  <td className="hidden py-3 pr-4 text-ink lg:table-cell">{servicesLabel(query)}</td>
                  <td className="num hidden py-3 pr-4 text-muted xl:table-cell">
                    {formatDate(query.request.dateFrom)} al {formatDate(query.request.dateTo)}
                  </td>
                  <td className="py-3 pr-4">
                    <QueryStatusPill status={query.status} />
                  </td>
                  <td className="num py-3 text-right text-ink">
                    {formatInteger(credits.value)}
                    {!credits.settled && <span className="block text-[13px] text-muted">reservados</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}
