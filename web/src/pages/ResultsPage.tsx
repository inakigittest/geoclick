import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { LinkButton } from '../components/ui/Button'
import { LoadingState } from '../components/ui/LoadingState'
import { SERVICES } from '../domain/pricing'
import type { Query, QueryStatus } from '../domain/types'
import { useSession } from '../hooks/useSession'
import { formatDate } from '../utils/dates'
import { formatCredits, formatKm2 } from '../utils/format'

const STATUS: Record<QueryStatus, { label: string; className: string }> = {
  pendiente: { label: 'Pendiente', className: 'bg-pill-warning-bg text-pill-warning-ink' },
  procesando: { label: 'Procesando', className: 'bg-pill-warning-bg text-pill-warning-ink' },
  completada: { label: 'Completada', className: 'bg-pill-positive-bg text-pill-positive-ink' },
  parcial: { label: 'Parcial', className: 'bg-pill-warning-bg text-pill-warning-ink' },
  fallida: { label: 'Fallida', className: 'bg-pill-negative-bg text-pill-negative-ink' },
}

const timeFormat = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/**
 * A query and its state. Step 1.3 shows it as accepted; layers, legends,
 * live status and downloads arrive in step 1.4.
 */
export function ResultsPage() {
  const { queryId = '' } = useParams()
  const { backend } = useSession()
  const [loaded, setLoaded] = useState<{ id: string; query: Query | null } | null>(null)

  useEffect(() => {
    let cancelled = false
    backend.queries.getQuery(queryId).then((query) => {
      if (!cancelled) setLoaded({ id: queryId, query })
    })
    return () => {
      cancelled = true
    }
  }, [backend, queryId])

  if (loaded?.id !== queryId) return <LoadingState message="Cargando la consulta…" />

  const query = loaded.query
  if (!query) {
    return (
      <div className="flex flex-col items-start gap-3 p-6 lg:p-8">
        <title>Consulta no encontrada · GeoClick!</title>
        <h1 className="text-[22px] font-semibold text-ink">Consulta no encontrada</h1>
        <p className="text-sm text-muted">No hay una consulta {queryId} en tu cuenta.</p>
        <LinkButton to="/consultar">Nueva consulta</LinkButton>
      </div>
    )
  }

  const status = STATUS[query.status]
  const services = query.request.services.includes('INFORME') ? (['INFORME'] as const) : query.request.services

  return (
    <div className="flex flex-col gap-8 p-6 lg:p-8">
      <title>{`Consulta ${query.id} · GeoClick!`}</title>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[22px] font-semibold text-ink">Consulta {query.id}</h1>
          <span className={`flex-none rounded-full px-2.5 py-0.5 text-xs font-medium ${status.className}`}>
            {status.label}
          </span>
        </div>
        <p className="num text-sm text-muted">
          {formatKm2(query.request.areaKm2)} · del {formatDate(query.request.dateFrom)} al {formatDate(query.request.dateTo)} ·
          creada el {formatDate(query.createdAt)} a las {timeFormat.format(new Date(query.createdAt))}
        </p>
      </div>

      <dl className="grid max-w-3xl gap-6 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <dt className="text-sm text-muted">Servicios</dt>
          <dd>
            <ul className="flex flex-col gap-1 text-sm text-ink">
              {services.map((service) => (
                <li key={service}>{SERVICES[service].label}</li>
              ))}
            </ul>
          </dd>
        </div>
        <div className="flex flex-col gap-2">
          <dt className="text-sm text-muted">Créditos reservados</dt>
          <dd className="flex flex-col gap-1">
            <span className="num text-2xl font-medium text-ink">{formatCredits(query.reservedCredits)}</span>
            <span className="text-sm text-muted">Se cobra solo lo que se entrega; lo demás se devuelve.</span>
          </dd>
        </div>
      </dl>

      <section aria-labelledby="resultados-titulo" className="max-w-3xl rounded-lg border border-dashed border-control p-5">
        <h2 id="resultados-titulo" className="text-base font-medium text-ink">
          En construcción: paso 1.4
        </h2>
        <p className="mt-2 text-sm text-ink">
          Aquí aparecerán el avance de la consulta en vivo, las capas con su fecha y fuente, las leyendas y las descargas.
        </p>
      </section>
    </div>
  )
}
