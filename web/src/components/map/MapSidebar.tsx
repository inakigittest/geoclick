import type { AreaCheck } from '../../domain/areaValidation'
import type { UserType } from '../../domain/types'
import type { AreaGeometryType, GeographicArea } from '../../types/geography'
import { formatCoordinates } from '../../utils/area'
import { formatKm2 } from '../../utils/format'
import { Button } from '../ui/Button'
import { AreaIssues } from './AreaIssues'
import { AreaMeter } from './AreaMeter'

interface MapSidebarProps {
  selectedArea: GeographicArea | null
  check: AreaCheck | null
  userType: UserType
  drawing: boolean
  onContinue: () => void
}

const SHAPE_LABELS: Record<AreaGeometryType, string> = {
  rectangle: 'Rectángulo',
  polygon: 'Polígono',
}

/** Announced to screen readers whenever the area or its verdict changes. */
function statusText(area: GeographicArea | null, check: AreaCheck | null, drawing: boolean): string {
  if (drawing) return 'Dibujando el área. Pulsa Escape para cancelar.'
  if (!area || !check) return ''
  return check.issues.length === 0
    ? `Área de ${formatKm2(check.areaKm2)}, lista para consultar.`
    : `Área de ${formatKm2(check.areaKm2)}, no se puede consultar.`
}

export function MapSidebar({ selectedArea, check, userType, drawing, onContinue }: MapSidebarProps) {
  const ready = selectedArea !== null && check !== null && check.issues.length === 0

  return (
    <aside className="flex w-full flex-col gap-6 overflow-y-auto border-t border-line bg-surface p-5 md:w-96 md:border-l md:border-t-0">
      <section aria-labelledby="area-titulo" className="flex flex-col gap-4">
        <h2 id="area-titulo" className="text-base font-medium text-ink">
          Área
        </h2>

        {selectedArea && check ? (
          <>
            <AreaMeter areaKm2={check.areaKm2} userType={userType} />
            <AreaIssues issues={check.issues} />
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted">Forma</dt>
              <dd className="text-ink">
                {SHAPE_LABELS[selectedArea.type]} de {selectedArea.vertices.length} vértices
              </dd>
              <dt className="text-muted">Centro</dt>
              <dd className="num text-ink">{formatCoordinates(selectedArea.center)}</dd>
            </dl>
            {!drawing && <p className="text-sm text-muted">Arrastra los vértices en el mapa para ajustar el área.</p>}
          </>
        ) : (
          <p className="rounded-md border border-dashed border-control px-4 py-5 text-sm text-ink">
            {drawing
              ? 'Haz clic en el mapa para marcar los vértices. Para cerrar el polígono, vuelve a hacer clic en el primero.'
              : 'Dibuja un polígono o un rectángulo sobre el mapa, o ingresa sus coordenadas.'}
          </p>
        )}
      </section>

      <p className="sr-only" role="status" aria-live="polite">
        {statusText(selectedArea, check, drawing)}
      </p>

      <Button size="lg" className="mt-auto w-full" disabled={!ready} onClick={onContinue}>
        Analizar área
      </Button>
    </aside>
  )
}
