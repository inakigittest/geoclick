import { RECOMMENDED_MAX_AREA_HECTARES, formatCoordinates, formatHectares } from '../../utils/area'
import type { AreaGeometryType, GeographicArea } from '../../types/geography'

interface AreaSummaryProps {
  area: GeographicArea
}

const GEOMETRY_TYPE_LABELS: Record<AreaGeometryType, string> = {
  rectangle: 'Rectángulo',
  polygon: 'Polígono',
}

export function AreaSummary({ area }: AreaSummaryProps) {
  const withinRecommendedSize = area.areaHectares <= RECOMMENDED_MAX_AREA_HECTARES

  return (
    <div className="rounded-md border border-slate-200 bg-white p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Área seleccionada
          </p>
          <p className="mt-1 text-xl font-semibold text-ink">
            {formatHectares(area.areaHectares)}
          </p>
        </div>
        <span
          className={`whitespace-nowrap rounded-full px-2 py-1 text-xs font-medium ${
            withinRecommendedSize ? 'bg-brand-light text-brand-dark' : 'bg-sandy/15 text-sienna'
          }`}
        >
          {withinRecommendedSize
            ? 'Dentro del límite recomendado'
            : `Excede ~${RECOMMENDED_MAX_AREA_HECTARES} ha recomendada`}
        </span>
      </div>

      <dl className="mt-4 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-slate-500">Centro</dt>
          <dd className="font-mono text-slate-800">{formatCoordinates(area.center)}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Vértices</dt>
          <dd className="text-slate-800">{area.vertices.length}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Tipo de geometría</dt>
          <dd className="text-slate-800">{GEOMETRY_TYPE_LABELS[area.type]}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Creada</dt>
          <dd className="text-slate-800">{new Date(area.createdAt).toLocaleString('es-CL')}</dd>
        </div>
      </dl>
    </div>
  )
}
