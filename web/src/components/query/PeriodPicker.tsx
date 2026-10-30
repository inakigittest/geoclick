import type { IsoDate } from '../../domain/types'
import { formatDate, lastYears } from '../../utils/dates'

export type PeriodPreset = '1' | '3' | '8' | 'otro'

export interface Period {
  preset: PeriodPreset
  dateFrom: IsoDate
  dateTo: IsoDate
}

const PRESETS: { value: PeriodPreset; label: string }[] = [
  { value: '1', label: 'Último año' },
  { value: '3', label: '3 años' },
  { value: '8', label: '8 años' },
  { value: 'otro', label: 'Otro' },
]

/** Sentinel-1 RTC and Sentinel-2 L2A cover Chile from 2015 on. */
const EARLIEST_DATE = '2015-07-01'

interface PeriodPickerProps {
  period: Period
  today: IsoDate
  onChange: (period: Period) => void
}

/** Step 3 of the first query; the default (8 years) is the catalog's reference. */
export function PeriodPicker({ period, today, onChange }: PeriodPickerProps) {
  function choose(preset: PeriodPreset) {
    onChange(preset === 'otro' ? { ...period, preset } : { preset, ...lastYears(Number(preset), today) })
  }

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-base font-medium text-ink">Período</legend>
      <div className="mt-1 grid grid-cols-4 rounded-md bg-raised p-0.5">
        {PRESETS.map(({ value, label }) => (
          <label
            key={value}
            className={`flex h-8 cursor-pointer items-center justify-center rounded-[5px] text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
              period.preset === value ? 'bg-surface font-medium text-ink shadow-[0_0_0_1px_var(--color-line)]' : 'text-muted'
            }`}
          >
            <input
              type="radio"
              name="periodo"
              value={value}
              checked={period.preset === value}
              onChange={() => choose(value)}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </div>

      {period.preset === 'otro' ? (
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
            Desde
            <input
              type="date"
              value={period.dateFrom}
              min={EARLIEST_DATE}
              max={period.dateTo}
              onChange={(event) => onChange({ ...period, dateFrom: event.target.value })}
              className="h-9 rounded-md border border-control bg-surface px-2 text-sm font-normal"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
            Hasta
            <input
              type="date"
              value={period.dateTo}
              min={period.dateFrom}
              max={today}
              onChange={(event) => onChange({ ...period, dateTo: event.target.value })}
              className="h-9 rounded-md border border-control bg-surface px-2 text-sm font-normal"
            />
          </label>
        </div>
      ) : (
        <p className="num text-sm text-muted">
          Del {formatDate(period.dateFrom)} al {formatDate(period.dateTo)}
        </p>
      )}
    </fieldset>
  )
}
