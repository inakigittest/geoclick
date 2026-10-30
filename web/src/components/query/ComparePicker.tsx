import type { IsoDate } from '../../domain/types'
import { formatDate } from '../../utils/dates'
import { compareWindow, type CompareChoice, type ComparePreset } from './compare'

const PRESETS: { value: ComparePreset; label: string }[] = [
  { value: '1', label: '1 año antes' },
  { value: '3', label: '3 años antes' },
  { value: '5', label: '5 años antes' },
  { value: 'otra', label: 'Otra fecha' },
]

/** Sentinel-2 L2A covers Chile from mid 2015. */
const EARLIEST_DATE = '2015-07-01'

interface ComparePickerProps {
  choice: CompareChoice
  mainDateTo: IsoDate
  onChange: (choice: CompareChoice) => void
}

/** CU-05, asked with the images: the same area at an earlier date, on the same scales. */
export function ComparePicker({ choice, mainDateTo, onChange }: ComparePickerProps) {
  const window = compareWindow(choice, mainDateTo)

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="sr-only">Comparar con otro período</legend>
      <label className="flex cursor-pointer gap-3">
        <input
          type="checkbox"
          checked={choice.enabled}
          onChange={(event) => onChange({ ...choice, enabled: event.target.checked })}
          className="mt-0.5 h-4 w-4 shrink-0 self-start accent-accent"
        />
        <span className="flex flex-col gap-0.5">
          <span className="text-sm font-medium text-ink">Comparar con otro período</span>
          <span className="text-[13px] text-muted">La imagen y el NDVI de una fecha anterior, con la misma escala. Sin costo extra.</span>
        </span>
      </label>

      {choice.enabled && (
        <div className="flex flex-col gap-3 pl-7">
          <div className="grid grid-cols-2 gap-0.5 rounded-md bg-raised p-0.5">
            {PRESETS.map(({ value, label }) => (
              <label
                key={value}
                className={`flex h-8 cursor-pointer items-center justify-center rounded-[5px] text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
                  choice.preset === value ? 'bg-surface font-medium text-ink shadow-[0_0_0_1px_var(--color-line)]' : 'text-muted'
                }`}
              >
                <input
                  type="radio"
                  name="comparar"
                  value={value}
                  checked={choice.preset === value}
                  onChange={() => onChange({ ...choice, preset: value })}
                  className="sr-only"
                />
                {label}
              </label>
            ))}
          </div>
          {choice.preset === 'otra' && (
            <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
              Fecha de la escena anterior
              <input
                type="date"
                value={choice.date}
                min={EARLIEST_DATE}
                max={mainDateTo}
                onChange={(event) => onChange({ ...choice, date: event.target.value })}
                className="h-9 rounded-md border border-control bg-surface px-2 text-sm font-normal"
              />
            </label>
          )}
          <p className="num text-[13px] text-muted">
            Escena despejada más reciente entre el {formatDate(window.dateFrom)} y el {formatDate(window.dateTo)}.
          </p>
        </div>
      )}
    </fieldset>
  )
}
