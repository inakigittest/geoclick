import { useEffect, useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { IncidentStatusPill } from '../components/support/IncidentStatusPill'
import { Button } from '../components/ui/Button'
import { LoadingState } from '../components/ui/LoadingState'
import { hoursWaiting, RESPONSE_TARGET_HOURS } from '../domain/support'
import type { IncidentPriority, TriagedIncident } from '../domain/types'
import { useSession } from '../hooks/useSession'
import { RequestRejectedError } from '../services/contracts'
import { formatDate } from '../utils/dates'
import { formatQueryId } from '../utils/format'

const PRIORITIES: { value: IncidentPriority; label: string }[] = [
  { value: 'P1', label: 'P1 · Servicio caído' },
  { value: 'P2', label: 'P2 · Una función clave no anda' },
  { value: 'P3', label: 'P3 · Problema acotado' },
  { value: 'P4', label: 'P4 · Duda o mejora' },
]

type Filter = 'pendientes' | 'resueltas' | 'todas'
const FILTERS: { value: Filter; label: string; test: (incident: TriagedIncident) => boolean }[] = [
  { value: 'pendientes', label: 'Pendientes', test: (i) => i.status === 'abierta' || i.status === 'en_curso' },
  { value: 'resueltas', label: 'Resueltas y cerradas', test: (i) => i.status === 'resuelta' || i.status === 'cerrada' },
  { value: 'todas', label: 'Todas', test: () => true },
]

const link = 'text-ink underline decoration-control underline-offset-4 hover:decoration-ink'

function hours(value: number): string {
  return value < 1 ? 'menos de 1 h' : `${Math.round(value)} h`
}

function Waiting({ incident }: { incident: TriagedIncident }) {
  const waited = hoursWaiting(incident, new Date())
  if (incident.respondedAt) {
    const late = waited > RESPONSE_TARGET_HOURS
    return <span className={`text-[13px] ${late ? 'text-negative' : 'text-muted'}`}>Respondida en {hours(waited)}</span>
  }
  const late = waited > RESPONSE_TARGET_HOURS
  return (
    <span className={`text-[13px] ${late ? 'font-medium text-negative' : 'text-muted'}`}>
      Sin respuesta hace {hours(waited)}
      {late ? ` (meta: ${RESPONSE_TARGET_HOURS} h)` : ''}
    </span>
  )
}

function IncidentCard({ incident, onSaved }: { incident: TriagedIncident; onSaved: (incident: TriagedIncident, text: string) => void }) {
  const { backend } = useSession()
  const [priority, setPriority] = useState<IncidentPriority>(incident.priority ?? 'P3')
  const [response, setResponse] = useState(incident.response ?? '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const id = useId()
  const closed = incident.status === 'cerrada'

  async function save(resolve: boolean) {
    setBusy(true)
    setError(null)
    try {
      const saved = await backend.admin.handleIncident(incident.id, { priority, response, resolve })
      onSaved(saved, resolve ? `Marcaste ${formatQueryId(incident.id)} como resuelta; la persona confirmará el cierre.` : `Guardaste ${formatQueryId(incident.id)}.`)
    } catch (caught) {
      setError(caught instanceof RequestRejectedError ? caught.message : 'No se pudo guardar. Intenta de nuevo.')
    } finally {
      setBusy(false)
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void save(false)
  }

  return (
    <li className="flex flex-col gap-3 border-t border-rule py-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="num text-sm font-medium text-ink">{formatQueryId(incident.id)}</span>
        <IncidentStatusPill status={incident.status} />
        {incident.priority && <span className="text-xs text-muted">Prioridad {incident.priority}</span>}
        <Waiting incident={incident} />
        <span className="num ml-auto text-[13px] text-muted">{formatDate(incident.createdAt)}</span>
      </div>
      <p className="text-sm text-ink">{incident.description}</p>
      <p className="text-[13px] text-muted">
        {incident.origin === 'monitoreo' ? 'Alerta del monitoreo' : incident.reporter ? `${incident.reporter.name} · ${incident.reporter.email}` : 'Cuenta borrada'}
        {incident.queryId && (
          <>
            {' · consulta '}
            <Link to={`/consultas/${incident.queryId}`} className={link}>
              {formatQueryId(incident.queryId)}
            </Link>
          </>
        )}
      </p>
      {closed ? (
        incident.response && (
          <div className="rounded-md bg-raised px-3 py-2 text-sm text-ink">
            <span className="block text-xs text-muted">Respuesta · cerrada el {formatDate(incident.closedAt!)}</span>
            {incident.response}
          </div>
        )
      ) : (
        <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-[220px_minmax(0,1fr)]" noValidate>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
            Prioridad
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as IncidentPriority)}
              className="h-9 rounded-md border border-control bg-surface px-2 text-sm font-normal"
            >
              {PRIORITIES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-respuesta`} className="text-sm font-medium text-ink">
              Respuesta
            </label>
            <textarea
              id={`${id}-respuesta`}
              value={response}
              onChange={(e) => setResponse(e.target.value)}
              rows={3}
              aria-describedby={error ? `${id}-error` : undefined}
              aria-invalid={error ? true : undefined}
              className={`rounded-md border bg-surface px-3 py-2 text-sm text-ink ${error ? 'border-negative' : 'border-control'}`}
            />
            {error && (
              <p id={`${id}-error`} className="text-[13px] text-negative">
                {error}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="secondary" disabled={busy}>
                Guardar
              </Button>
              <Button type="button" disabled={busy} onClick={() => void save(true)}>
                Responder y marcar resuelta
              </Button>
            </div>
          </div>
        </form>
      )}
    </li>
  )
}

/** P3 for support (the admin, step 6.4): every incident, to classify, answer and resolve. */
export function IncidentsPage() {
  const { backend } = useSession()
  const [incidents, setIncidents] = useState<TriagedIncident[] | null>(null)
  const [filter, setFilter] = useState<Filter>('pendientes')
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    backend.admin.incidents().then((list) => {
      if (!cancelled) setIncidents(list)
    })
    return () => {
      cancelled = true
    }
  }, [backend])

  if (!incidents) return <LoadingState message="Cargando las incidencias…" />

  const shown = incidents.filter(FILTERS.find((f) => f.value === filter)!.test)

  function saved(incident: TriagedIncident, text: string) {
    setIncidents((current) => current?.map((item) => (item.id === incident.id ? incident : item)) ?? null)
    setNotice(text)
  }

  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      <title>Incidencias · GeoClick!</title>
      <div className="flex flex-col gap-1">
        <h1 className="text-[22px] font-semibold text-ink">Incidencias</h1>
        <p className="text-sm text-muted">
          Clasifica, responde y resuelve lo que reportan las personas; ellas confirman el cierre. Meta: primera respuesta en menos de{' '}
          {RESPONSE_TARGET_HOURS} horas.
        </p>
      </div>

      <div role="radiogroup" aria-label="Qué incidencias mostrar" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const count = incidents.filter(f.test).length
          const active = f.value === filter
          return (
            <button
              key={f.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setFilter(f.value)}
              className={`h-9 rounded-md border px-3 text-sm ${active ? 'border-ink bg-ink text-surface' : 'border-control bg-surface text-ink hover:border-ink'}`}
            >
              {f.label} <span className="num">({count})</span>
            </button>
          )
        })}
      </div>

      <p role="status" className={notice ? 'self-start rounded-md bg-pill-positive-bg px-3 py-2 text-sm text-pill-positive-ink' : 'sr-only'}>
        {notice}
      </p>

      {shown.length === 0 ? (
        <p className="rounded-md border border-dashed border-control px-4 py-5 text-sm text-ink">
          {filter === 'pendientes' ? 'No hay incidencias pendientes.' : 'No hay incidencias en esta vista.'}
        </p>
      ) : (
        <ul className="max-w-4xl">
          {shown.map((incident) => (
            <IncidentCard key={incident.id} incident={incident} onSaved={saved} />
          ))}
        </ul>
      )}
    </div>
  )
}
