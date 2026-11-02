import { legendFor, niceTicks, rampColor, type ContinuousLegend } from '../../domain/legends'
import { PRODUCTS } from '../../domain/products'
import type { ProductResult, RasterLayer } from '../../domain/types'
import { isMockData } from '../../services'
import { formatDate } from '../../utils/dates'
import { formatInteger } from '../../utils/format'

const tickFormat = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 })

/** A colour ramp drawn as thin steps (an SVG, not a CSS gradient) with its ticks underneath. */
function Ramp({ legend, domain, unit }: { legend: ContinuousLegend; domain: [number, number]; unit: string }) {
  const steps = 48
  const ticks = legend.ticks ?? niceTicks(domain[0], domain[1])
  const position = (value: number) => ((value - domain[0]) / (domain[1] - domain[0] || 1)) * 100
  return (
    <div className="flex flex-col gap-1">
      <svg viewBox={`0 0 ${steps} 1`} preserveAspectRatio="none" className="h-3 w-full rounded-sm" aria-hidden="true">
        {Array.from({ length: steps }, (_, i) => (
          <rect key={i} x={i} y={0} width={1.05} height={1} fill={`rgb(${rampColor(legend.stops, (i + 0.5) / steps).join(',')})`} />
        ))}
      </svg>
      <div className="num relative h-4 text-xs text-muted">
        {ticks.map((tick, i) => (
          <span
            key={tick}
            className="absolute"
            style={{
              left: `${position(tick)}%`,
              transform: i === 0 && position(tick) < 4 ? 'none' : i === ticks.length - 1 && position(tick) > 96 ? 'translateX(-100%)' : 'translateX(-50%)',
            }}
          >
            {tickFormat.format(tick)}
          </span>
        ))}
      </div>
      {unit && <span className="text-xs text-muted">{unit}</span>}
    </div>
  )
}

interface LegendProps {
  layer: RasterLayer
  product: ProductResult
  /** Off when one legend serves two scenes, each captioned with its own date. */
  showMeta?: boolean
}

/**
 * The legend of the layer on the map, headed by what CP-06 and CP-07 ask
 * every layer to state: its date, its source and its resolution.
 */
export function Legend({ layer, product, showMeta = true }: LegendProps) {
  const legend = legendFor(layer.legend, layer.name)
  const meta = [
    product.source ?? PRODUCTS[product.product].source,
    product.dataDate && `${layer.legend === 'color_real' || layer.legend === 'ndvi' ? 'captura del' : 'dato del'} ${formatDate(product.dataDate)}`,
    product.resolutionM && `${formatInteger(product.resolutionM)} m`,
  ].filter(Boolean)

  return (
    <section aria-label={`Leyenda: ${layer.name}`} className="flex flex-col gap-2">
      <div>
        <h2 className="text-sm font-medium text-ink">{layer.name}</h2>
        {showMeta && <p className="text-xs text-muted">{meta.join(' · ')}</p>}
      </div>

      {legend.kind === 'continuous' && (
        <Ramp legend={legend} domain={legend.domain ?? layer.range ?? [0, 1]} unit={legend.unit} />
      )}

      {legend.kind === 'classes' && (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-ink">
          {legend.classes
            .filter((entry) => !layer.classes || layer.classes.includes(entry.value))
            .map((entry) => (
              <li key={entry.value} className="flex items-center gap-2">
                <span className="h-3 w-3 shrink-0 rounded-sm border border-line" style={{ background: entry.color }} aria-hidden="true" />
                {entry.label}
              </li>
            ))}
        </ul>
      )}

      {/* Only the sample data stands in Esri's picture for the scene; the API delivers the scene itself. */}
      {isMockData && legend.kind === 'none' && layer.legend === 'color_real' && (
        <p className="text-xs text-muted">Imagen de ejemplo de Esri World Imagery; la entrega real es la escena Sentinel-2 de esa fecha.</p>
      )}
    </section>
  )
}
