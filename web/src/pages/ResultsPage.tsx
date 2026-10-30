import { MapPin, WarningTriangle } from 'iconoir-react'
import { useEffect, useState } from 'react'
import { AreaSummary } from '../components/shared/AreaSummary'
import { MetricCard } from '../components/shared/MetricCard'
import { ResultCard } from '../components/shared/ResultCard'
import { LinkButton } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { LoadingState } from '../components/ui/LoadingState'
import { useSelectedArea } from '../hooks/useSelectedArea'
import { analyzeArea } from '../services/geoAnalysisService'
import type { AnalysisResult } from '../types/geography'

export function ResultsPage() {
  const { selectedArea } = useSelectedArea()
  const [result, setResult] = useState<AnalysisResult | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    if (!selectedArea) return
    let cancelled = false
    setIsLoading(true)
    setResult(null)

    analyzeArea(selectedArea).then((analysis) => {
      if (!cancelled) {
        setResult(analysis)
        setIsLoading(false)
      }
    })

    return () => {
      cancelled = true
    }
  }, [selectedArea])

  if (!selectedArea) {
    return (
      <div className="mx-auto flex max-w-2xl flex-1 items-center justify-center p-6">
        <EmptyState
          icon={<MapPin width={24} height={24} className="text-slate-400" />}
          title="No hay un área seleccionada"
          description="Vuelve al mapa y dibuja un área para generar un análisis."
          action={<LinkButton to="/consultar">Ir al mapa</LinkButton>}
        />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-5xl flex-1 p-4 sm:p-6 lg:p-8">
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-ink">Resultados del análisis</h1>
          <p className="text-sm text-slate-500">
            Resumen preliminar del área seleccionada en el mapa.
          </p>
        </div>
        <LinkButton to="/consultar" variant="secondary">
          Volver al mapa
        </LinkButton>
      </div>

      <div className="mb-6 flex gap-3 rounded-md border border-sandy/40 bg-sandy/10 p-4 text-sm text-ink">
        <WarningTriangle width={20} height={20} className="mt-0.5 shrink-0 text-sienna" />
        <div>
          <p className="font-medium">Datos simulados</p>
          <p>
            Los valores de esta página son generados localmente con fines de demostración de la
            interfaz. Ninguno proviene de una fuente geográfica o ambiental real todavía.
          </p>
        </div>
      </div>

      {isLoading && <LoadingState message="Analizando el área seleccionada…" />}

      {!isLoading && result && (
        <div className="flex flex-col gap-6">
          <AreaSummary area={result.area} />

          <section>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
              Indicadores ambientales
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MetricCard
                label="Elevación"
                value={result.metrics.elevationMeters.toString()}
                unit="m"
              />
              <MetricCard
                label="Temperatura"
                value={result.metrics.temperatureCelsius.toString()}
                unit="°C"
              />
              <MetricCard
                label="Precipitación"
                value={result.metrics.precipitationMm.toString()}
                unit="mm/año"
              />
              <MetricCard
                label="Humedad"
                value={result.metrics.humidityPercent.toString()}
                unit="%"
              />
            </div>
          </section>

          <ResultCard title="Imagen satelital" badge="Simulado">
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-slate-500">Fuente</dt>
                <dd className="text-slate-800">{result.imagery.source}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Fecha de captura</dt>
                <dd className="text-slate-800">
                  {new Date(result.imagery.captureDate).toLocaleDateString('es-CL')}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Resolución</dt>
                <dd className="text-slate-800">{result.imagery.resolutionMeters} m/píxel</dd>
              </div>
              <div>
                <dt className="text-slate-500">Cobertura de nubes</dt>
                <dd className="text-slate-800">{result.imagery.cloudCoveragePercent}%</dd>
              </div>
            </dl>
          </ResultCard>

          <ResultCard title="Otros indicadores geográficos" badge="Próximamente">
            <ul className="flex flex-col gap-3">
              {result.otherIndicators.map((indicator) => (
                <li key={indicator.label} className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-slate-800">{indicator.label}</p>
                    <p className="text-sm text-slate-500">{indicator.description}</p>
                  </div>
                  <span className="whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
                    Planificado
                  </span>
                </li>
              ))}
            </ul>
          </ResultCard>
        </div>
      )}
    </div>
  )
}
