import type { QueryStatus } from '../../domain/types'

const STATUS: Record<QueryStatus, { label: string; className: string }> = {
  pendiente: { label: 'En cola', className: 'bg-pill-warning-bg text-pill-warning-ink' },
  procesando: { label: 'Procesando', className: 'bg-pill-warning-bg text-pill-warning-ink' },
  completada: { label: 'Completada', className: 'bg-pill-positive-bg text-pill-positive-ink' },
  parcial: { label: 'Parcial', className: 'bg-pill-warning-bg text-pill-warning-ink' },
  fallida: { label: 'Sin resultados', className: 'bg-pill-negative-bg text-pill-negative-ink' },
}

/** `consulta.estado` as a pale pill with dark text of the same hue. */
export function QueryStatusPill({ status }: { status: QueryStatus }) {
  const { label, className } = STATUS[status]
  return <span className={`inline-flex flex-none whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${className}`}>{label}</span>
}
