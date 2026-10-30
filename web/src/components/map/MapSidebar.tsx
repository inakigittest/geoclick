import { MapPin } from 'iconoir-react'
import { AreaSummary } from '../shared/AreaSummary'
import { MetricCard } from '../shared/MetricCard'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import type { GeographicArea } from '../../types/geography'

interface MapSidebarProps {
  selectedArea: GeographicArea | null
  onAnalyze: () => void
}

const PLACEHOLDER_METRICS = ['Elevación', 'Temperatura', 'Precipitación', 'Humedad']

export function MapSidebar({ selectedArea, onAnalyze }: MapSidebarProps) {
  return (
    <aside className="flex w-full flex-col gap-6 overflow-y-auto border-t border-slate-200 bg-white p-4 md:w-96 md:border-l md:border-t-0">
      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Panel de información
        </h2>
      </div>

      {selectedArea ? (
        <AreaSummary area={selectedArea} />
      ) : (
        <EmptyState
          icon={<MapPin width={24} height={24} className="text-slate-400" />}
          title="Aún no has seleccionado un área"
          description="Usa el botón «Dibujar área» y arrastra un rectángulo sobre la zona que quieras analizar."
        />
      )}

      <div>
        <h3 className="mb-2 text-sm font-semibold text-slate-700">Vista previa del análisis</h3>
        <div className="grid grid-cols-2 gap-3">
          {PLACEHOLDER_METRICS.map((label) => (
            <MetricCard key={label} label={label} value="—" placeholder />
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-400">Disponible después de analizar el área.</p>
      </div>

      <Button
        size="lg"
        className="mt-auto w-full"
        disabled={!selectedArea}
        onClick={onAnalyze}
      >
        Analizar área
      </Button>
    </aside>
  )
}
