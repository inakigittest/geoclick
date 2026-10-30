import type { AreaGeometryType, GeographicArea } from '../../types/geography'
import { formatCoordinates } from '../../utils/area'
import { formatKm2 } from '../../utils/format'

interface AreaSummaryProps {
  area: GeographicArea
}

const GEOMETRY_TYPE_LABELS: Record<AreaGeometryType, string> = {
  rectangle: 'Rectángulo',
  polygon: 'Polígono',
}

export function AreaSummary({ area }: AreaSummaryProps) {
  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <p className="text-sm text-muted">Área consultada</p>
      <p className="num mt-1 text-2xl font-medium text-ink">{formatKm2(area.areaKm2)}</p>

      <dl className="mt-4 grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted">Centro</dt>
          <dd className="num text-ink">{formatCoordinates(area.center)}</dd>
        </div>
        <div>
          <dt className="text-muted">Forma</dt>
          <dd className="text-ink">
            {GEOMETRY_TYPE_LABELS[area.type]} de {area.vertices.length} vértices
          </dd>
        </div>
        <div>
          <dt className="text-muted">Dibujada</dt>
          <dd className="text-ink">{new Date(area.createdAt).toLocaleString('es-CL')}</dd>
        </div>
      </dl>
    </div>
  )
}
