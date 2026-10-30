import { quoteRequest } from '../../domain/effort'
import { SERVICES, TASKS } from '../../domain/pricing'
import type { QueryRequest, ServiceCode } from '../../domain/types'
import { formatCredits } from '../../utils/format'

const SINGLE_SERVICES: ServiceCode[] = ['IMAGENES', 'TERRENO', 'CLIMA', 'EVENTOS']

function speed(service: ServiceCode): string {
  const groups = new Set(SERVICES[service].tasks.map((task) => TASKS[task].group))
  if (groups.size === 2) return 'En segundos; lo histórico, hasta 10 min'
  return groups.has('rapida') ? 'En segundos' : 'Hasta 10 min, te avisamos'
}

interface ServicePickerProps {
  selected: ServiceCode[]
  onChange: (services: ServiceCode[]) => void
  /** Area and period, so each service shows what it would cost alone. */
  pricing: Omit<QueryRequest, 'services'>
  /** Services the catalog does not offer right now (CU-09). */
  unavailable?: ServiceCode[]
}

/** Step 2 of the first query: what to find out, each with its price for this area. */
export function ServicePicker({ selected, onChange, pricing, unavailable = [] }: ServicePickerProps) {
  const fullReport = selected.includes('INFORME')
  const priceOf = (service: ServiceCode) => quoteRequest({ ...pricing, services: [service] }).totalCredits

  function toggle(service: ServiceCode, checked: boolean) {
    if (service === 'INFORME') return onChange(checked ? ['INFORME'] : [])
    onChange(checked ? [...selected, service] : selected.filter((code) => code !== service))
  }

  function row(service: ServiceCode, included = false) {
    const id = `servicio-${service}`
    const closed = unavailable.includes(service)
    return (
      <li key={service} className="flex gap-3 py-3">
        <input
          id={id}
          type="checkbox"
          checked={!closed && (included || selected.includes(service))}
          disabled={included || closed}
          onChange={(event) => toggle(service, event.target.checked)}
          aria-describedby={`${id}-detalle`}
          className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
        />
        <div className="min-w-0 flex-1">
          <label htmlFor={id} className="flex items-baseline justify-between gap-3 text-sm font-medium text-ink">
            {SERVICES[service].label}
            <span className="num shrink-0 font-normal">
              {closed ? 'No disponible por ahora' : included ? 'Incluido' : formatCredits(priceOf(service))}
            </span>
          </label>
          <p id={`${id}-detalle`} className="mt-0.5 text-[13px] leading-5 text-muted">
            {SERVICES[service].description} {speed(service)}.
          </p>
        </div>
      </li>
    )
  }

  return (
    <fieldset className="flex flex-col">
      <legend className="text-base font-medium text-ink">Qué quieres saber</legend>
      <ul className="mt-1 flex flex-col divide-y divide-rule">
        {SINGLE_SERVICES.map((service) => row(service, fullReport))}
        {row('INFORME')}
      </ul>
    </fieldset>
  )
}
