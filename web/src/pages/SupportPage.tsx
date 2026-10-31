import { useEffect, useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { LoadingState } from '../components/ui/LoadingState'
import type { Incident, IncidentStatus, Query } from '../domain/types'
import { MIN_INCIDENT_DESCRIPTION } from '../domain/support'
import { useSession } from '../hooks/useSession'
import { RequestRejectedError } from '../services/contracts'
import { formatDate } from '../utils/dates'
import { formatQueryId } from '../utils/format'

const STATUS: Record<IncidentStatus, { label: string; className: string }> = {
  abierta: { label: 'Abierta', className: 'bg-pill-warning-bg text-pill-warning-ink' },
  en_curso: { label: 'En curso', className: 'bg-pill-warning-bg text-pill-warning-ink' },
  resuelta: { label: 'Resuelta', className: 'bg-pill-positive-bg text-pill-positive-ink' },
  cerrada: { label: 'Cerrada', className: 'bg-active text-muted' },
}

const link = 'text-ink underline decoration-control underline-offset-4 hover:decoration-ink'

function IncidentItem({ incident, onConfirm, busy }: { incident: Incident; onConfirm: () => void; busy: boolean }) {
  const status = STATUS[incident.status]
  return (
    <li className="flex flex-col gap-2 border-t border-rule py-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="num text-sm font-medium text-ink">{incident.id}</span>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${status.className}`}>{status.label}</span>
        {incident.priority && <span className="text-xs text-muted">Prioridad {incident.priority}</span>}
        <span className="num ml-auto text-[13px] text-muted">{formatDate(incident.createdAt)}</span>
      </div>
      <p className="text-sm text-ink">{incident.description}</p>
      {incident.queryId && (
        <p className="text-[13px] text-muted">
          Consulta{' '}
          <Link to={`/consultas/${incident.queryId}`} className={link}>
            {formatQueryId(incident.queryId)}
          </Link>
        </p>
      )}
      {incident.response ? (
        <div className="rounded-md bg-raised px-3 py-2 text-sm text-ink">
          <span className="block text-xs text-muted">Respuesta de soporte · {formatDate(incident.respondedAt!)}</span>
          {incident.response}
        </div>
      ) : (
        <p className="text-[13px] text-muted">Aún sin respuesta. Nuestra meta es responder en menos de 24 horas hábiles.</p>
      )}
      {incident.status === 'resuelta' && (
        <Button variant="secondary" className="self-start" disabled={busy} onClick={onConfirm}>
          Confirmar que está resuelto
        </Button>
      )}
    </li>
  )
}

/** CU-08 and P3: report a problem, follow it, and confirm it is solved. */
export function SupportPage() {
  const { backend } = useSession()
  const [incidents, setIncidents] = useState<Incident[] | null>(null)
  const [queries, setQueries] = useState<Query[]>([])
  const [description, setDescription] = useState('')
  const [queryId, setQueryId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const descriptionId = useId()

  useEffect(() => {
    let cancelled = false
    Promise.all([backend.support.list(), backend.queries.listQueries()]).then(([list, own]) => {
      if (cancelled) return
      setIncidents(list)
      setQueries(own)
    })
    return () => {
      cancelled = true
    }
  }, [backend])

  async function handleReport(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const incident = await backend.support.report({ description, queryId: queryId || null })
      setIncidents((current) => [incident, ...(current ?? [])])
      setDescription('')
      setQueryId('')
      setNotice(`Recibimos tu reporte ${incident.id}. Te avisaremos cuando lo revisemos.`)
    } catch (caught) {
      setError(caught instanceof RequestRejectedError ? caught.message : 'No se pudo enviar. Intenta de nuevo.')
    } finally {
      setBusy(false)
    }
  }

  async function confirm(id: string) {
    setBusy(true)
    const closed = await backend.support.confirmClosure(id)
    setIncidents((current) => current?.map((incident) => (incident.id === id ? closed : incident)) ?? null)
    setNotice(`Cerraste la incidencia ${id}. Gracias por confirmarlo.`)
    setBusy(false)
  }

  if (!incidents) return <LoadingState message="Cargando tus reportes…" />

  return (
    <div className="flex flex-col gap-8 p-6 lg:p-8">
      <title>Soporte · GeoClick!</title>
      <div className="flex flex-col gap-1">
        <h1 className="text-[22px] font-semibold text-ink">Soporte</h1>
        <p className="text-sm text-muted">Cuéntanos qué falló y síguelo aquí hasta que quede resuelto.</p>
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section aria-labelledby="reportes-titulo" className="flex flex-col">
          <h2 id="reportes-titulo" className="pb-2 text-base font-medium text-ink">
            Tus reportes
          </h2>
          {incidents.length === 0 ? (
            <p className="rounded-md border border-dashed border-control px-4 py-5 text-sm text-ink">No has reportado problemas.</p>
          ) : (
            <ul>
              {incidents.map((incident) => (
                <IncidentItem key={incident.id} incident={incident} busy={busy} onConfirm={() => confirm(incident.id)} />
              ))}
            </ul>
          )}
        </section>

        <form onSubmit={handleReport} className="flex flex-col gap-3 rounded-lg border border-line p-5" aria-labelledby="reportar-titulo" noValidate>
          <h2 id="reportar-titulo" className="text-base font-medium text-ink">
            Reportar un problema
          </h2>
          <label htmlFor={descriptionId} className="text-sm font-medium text-ink">
            Qué pasó
          </label>
          <textarea
            id={descriptionId}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={5}
            aria-describedby={`${descriptionId}-ayuda`}
            aria-invalid={error ? true : undefined}
            className={`rounded-md border bg-surface px-3 py-2 text-sm text-ink ${error ? 'border-negative' : 'border-control'}`}
          />
          <p id={`${descriptionId}-ayuda`} className={`text-[13px] ${error ? 'text-negative' : 'text-muted'}`}>
            {error ?? `Al menos ${MIN_INCIDENT_DESCRIPTION} caracteres. Si es sobre una consulta, elígela abajo.`}
          </p>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
            Consulta relacionada
            <select value={queryId} onChange={(e) => setQueryId(e.target.value)} className="h-9 rounded-md border border-control bg-surface px-2 text-sm font-normal">
              <option value="">Ninguna</option>
              {queries.map((query) => (
                <option key={query.id} value={query.id}>
                  {formatQueryId(query.id)} · {formatDate(query.createdAt)}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" className="self-start" disabled={busy}>
            Enviar reporte
          </Button>
          <p role="status" className={notice ? 'rounded-md bg-pill-positive-bg px-3 py-2 text-sm text-pill-positive-ink' : 'sr-only'}>
            {notice}
          </p>
        </form>
      </div>
    </div>
  )
}
