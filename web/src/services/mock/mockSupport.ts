import { MIN_INCIDENT_DESCRIPTION } from '../../domain/support'
import type { Incident } from '../../domain/types'
import { RequestRejectedError, type SupportApi } from '../contracts'

/** Incidents before this session: one for a sample person, one raised by monitoring. */
const SAMPLE_INCIDENTS: { ownerId: string | null; incident: Incident }[] = [
  {
    ownerId: 'perfil-usuario',
    incident: {
      id: 'inc-0004',
      queryId: 'q-0007',
      origin: 'usuario',
      priority: 'P3',
      status: 'resuelta',
      description: 'La capa NDVI de la consulta q-0007 se ve en blanco en el celular.',
      response: 'Era la caché del navegador del celular. Lo corregimos; al abrir la consulta de nuevo la capa ya se ve.',
      createdAt: '2026-10-03T09:12:00-03:00',
      respondedAt: '2026-10-03T12:40:00-03:00',
      closedAt: null,
    },
  },
  {
    ownerId: null,
    incident: {
      id: 'inc-0006',
      queryId: null,
      origin: 'monitoreo',
      priority: 'P2',
      status: 'cerrada',
      description: 'Open-Meteo respondió 429 durante 12 minutos; las series de clima salieron de NASA POWER.',
      response: 'Se revisó la cuota diaria y el respaldo funcionó como corresponde.',
      createdAt: '2026-10-18T15:05:00-03:00',
      respondedAt: '2026-10-18T15:25:00-03:00',
      closedAt: '2026-10-18T16:10:00-03:00',
    },
  },
]

interface SupportOptions {
  wait: () => Promise<void>
  /** The signed-in profile's id; throws without a session. */
  currentProfileId: () => string
}

/** `incidencia` in memory. Each person sees their own; support answers them (P3). */
export function createMockSupport({ wait, currentProfileId }: SupportOptions) {
  const incidents = SAMPLE_INCIDENTS.map((item) => ({ ...item }))
  let sequence = 10

  function own(id: string) {
    const entry = incidents.find((item) => item.incident.id === id && item.ownerId === currentProfileId())
    if (!entry) throw new RequestRejectedError('No encontramos esa incidencia en tu cuenta.')
    return entry
  }

  const api: SupportApi = {
    async list() {
      await wait()
      const profileId = currentProfileId()
      return incidents
        .filter((item) => item.ownerId === profileId)
        .map((item) => item.incident)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    },

    async report({ description, queryId }) {
      await wait()
      const ownerId = currentProfileId()
      if (description.trim().length < MIN_INCIDENT_DESCRIPTION) {
        throw new RequestRejectedError(`Cuéntanos qué pasó en al menos ${MIN_INCIDENT_DESCRIPTION} caracteres.`)
      }
      const incident: Incident = {
        id: `inc-${String(++sequence).padStart(4, '0')}`,
        queryId,
        origin: 'usuario',
        priority: null,
        status: 'abierta',
        description: description.trim(),
        response: null,
        createdAt: new Date().toISOString(),
        respondedAt: null,
        closedAt: null,
      }
      incidents.push({ ownerId, incident })
      return incident
    },

    async confirmClosure(id) {
      await wait()
      const entry = own(id)
      if (entry.incident.status !== 'resuelta') throw new RequestRejectedError('Solo se cierra una incidencia ya resuelta.')
      entry.incident = { ...entry.incident, status: 'cerrada', closedAt: new Date().toISOString() }
      return entry.incident
    },
  }

  return { api, all: () => incidents.map((item) => item.incident) }
}
