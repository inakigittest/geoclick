import type { IncidentStatus } from '../../domain/types'

const STATUS: Record<IncidentStatus, { label: string; className: string }> = {
  abierta: { label: 'Abierta', className: 'bg-pill-warning-bg text-pill-warning-ink' },
  en_curso: { label: 'En curso', className: 'bg-pill-warning-bg text-pill-warning-ink' },
  resuelta: { label: 'Resuelta', className: 'bg-pill-positive-bg text-pill-positive-ink' },
  cerrada: { label: 'Cerrada', className: 'bg-active text-muted' },
}

export function IncidentStatusPill({ status }: { status: IncidentStatus }) {
  const { label, className } = STATUS[status]
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${className}`}>{label}</span>
}
