import { useId } from 'react'
import { AREA_LIMIT_KM2 } from '../../domain/pricing'
import { formatKm2 } from '../../utils/format'
import { AreaMeter } from '../map/AreaMeter'

/** The scene is the San José de Maipo report's: 264 km², 16.25 km across. */
const SCENE_KM = 16.25

interface AreaDemoProps {
  areaKm2: number
  onAreaChange: (km2: number) => void
}

/**
 * The product's first job, working: an area drawn over a real Sentinel-2
 * scene, measured by the app's own area meter. A cropped piece of the
 * query screen (data-ui), not a picture of it.
 */
export function AreaDemo({ areaKm2, onAreaChange }: AreaDemoProps) {
  const sliderId = useId()
  // A square of this area, as a share of the scene's width.
  const side = (Math.sqrt(areaKm2) / SCENE_KM) * 100
  const [x0, y0, x1, y1] = [50 - side / 2, 50 - side / 2, 50 + side / 2, 50 + side / 2]
  const over25 = areaKm2 > 25

  return (
    <div data-ui className="flex flex-col overflow-hidden rounded-lg border border-line bg-surface">
      <div className="relative aspect-square overflow-hidden bg-ink sm:aspect-[4/3]">
        <div className="absolute inset-0">
          <img
            src="/portada/sanjose-sentinel2-2026.webp"
            alt="Imagen Sentinel-2 en color real de San José de Maipo y el valle del río Maipo, Región Metropolitana, temporada 2026."
            className="h-full w-full object-cover"
            width={751}
            fetchPriority="high"
            height={749}
          />
          <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden="true">
            <path
              d={`M${x0} ${y0}H${x1}V${y1}H${x0}Z`}
              fill={over25 ? 'rgba(31,125,114,0.22)' : 'rgba(31,125,114,0.16)'}
              stroke="#ffffff"
              strokeWidth={5}
              vectorEffect="non-scaling-stroke"
            />
            <path d={`M${x0} ${y0}H${x1}V${y1}H${x0}Z`} fill="none" stroke="#1f7d72" strokeWidth={2} vectorEffect="non-scaling-stroke" />
            {[
              [x0, y0],
              [x1, y0],
              [x1, y1],
              [x0, y1],
            ].map(([cx, cy]) => (
              <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={1.1} fill="#ffffff" stroke="#1f7d72" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
        </div>
        <p className="absolute bottom-2 left-2 rounded bg-ink/80 px-2 py-1 text-[11px] text-white">
          Sentinel-2 L2A · temporada 2026 · 10 m
        </p>
      </div>

      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <AreaMeter areaKm2={areaKm2} userType="avanzado" />
        <label htmlFor={sliderId} className="flex flex-col gap-2 text-sm text-ink">
          Cambia el tamaño del área
          <input
            id={sliderId}
            type="range"
            min={1}
            max={AREA_LIMIT_KM2.avanzado}
            step={0.5}
            value={areaKm2}
            onChange={(event) => onAreaChange(Number(event.target.value))}
            aria-valuetext={formatKm2(areaKm2)}
            className="accent-accent"
          />
        </label>
      </div>
    </div>
  )
}
