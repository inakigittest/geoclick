import { AREA_LIMIT_KM2, DOUBLE_PRICE_ABOVE_KM2 } from '../../domain/pricing'
import type { UserType } from '../../domain/types'
import { formatKm2 } from '../../utils/format'

interface AreaMeterProps {
  areaKm2: number
  userType: UserType
}

/**
 * The drawn area against the account's cap, both ends labelled. For an
 * advanced account a tick marks 25 km², where every service starts to cost
 * double. Past the cap the whole track turns to the negative colour.
 */
export function AreaMeter({ areaKm2, userType }: AreaMeterProps) {
  const limit = AREA_LIMIT_KM2[userType]
  const over = areaKm2 > limit
  const share = Math.min(1, areaKm2 / limit)
  const doubleTick = userType === 'avanzado' ? DOUBLE_PRICE_ABOVE_KM2 / limit : null
  const doublePrice = areaKm2 > DOUBLE_PRICE_ABOVE_KM2 && !over

  return (
    <div className="flex flex-col gap-2">
      <p className="flex items-baseline gap-2">
        <span className={`num text-[28px] font-medium leading-none ${over ? 'text-negative' : 'text-ink'}`}>
          {formatKm2(areaKm2)}
        </span>
        <span className="text-sm text-muted">de {limit} km² de tu cuenta</span>
      </p>

      <div
        role="meter"
        aria-label="Superficie del área"
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={Math.round(areaKm2 * 10) / 10}
        aria-valuetext={`${formatKm2(areaKm2)} de ${limit} km²`}
        className="relative h-2 rounded-full bg-active"
      >
        <div
          className={`h-full rounded-full ${over ? 'bg-negative' : 'bg-accent'}`}
          style={{ width: `${share * 100}%` }}
        />
        {doubleTick !== null && (
          <div className="absolute -top-1 h-4 w-px bg-ink" style={{ left: `${doubleTick * 100}%` }} aria-hidden="true" />
        )}
      </div>

      <div className="relative flex justify-between text-xs text-muted num" aria-hidden="true">
        <span>0</span>
        {doubleTick !== null && (
          <span className="absolute -translate-x-1/2" style={{ left: `${doubleTick * 100}%` }}>
            {DOUBLE_PRICE_ABOVE_KM2}
          </span>
        )}
        <span>{limit} km²</span>
      </div>

      {doublePrice && (
        <p className="text-sm text-ink">Entre 25 y 81 km² cada servicio cuesta el doble.</p>
      )}
    </div>
  )
}
