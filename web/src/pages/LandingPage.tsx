import { CheckCircle, City, Flask, Leaf, MapPin, StatsReport, Suitcase } from 'iconoir-react'
import type { ComponentType, SVGProps } from 'react'
import { LinkButton, buttonClassName } from '../components/ui/Button'

const WORKFLOW_STEPS: {
  number: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
  title: string
  description: string
}[] = [
  {
    number: '01',
    icon: MapPin,
    title: 'Selecciona un área',
    description: 'Dibuja el perímetro de tu zona de interés directamente sobre el mapa interactivo.',
  },
  {
    number: '02',
    icon: StatsReport,
    title: 'Analiza información geográfica',
    description: 'GeoClick organiza indicadores ambientales y geográficos relevantes para esa área.',
  },
  {
    number: '03',
    icon: CheckCircle,
    title: 'Obtén resultados',
    description: 'Revisa un resumen claro para apoyar decisiones de ubicación, cultivo o inversión.',
  },
]

const USE_CASES: { icon: ComponentType<SVGProps<SVGSVGElement>>; title: string; description: string }[] = [
  {
    icon: Leaf,
    title: 'Agricultura',
    description: 'Evalúa condiciones preliminares de un terreno antes de decidir qué cultivar.',
  },
  {
    icon: Flask,
    title: 'Investigación',
    description: 'Reúne un primer contexto geográfico y ambiental para un área de estudio.',
  },
  {
    icon: Suitcase,
    title: 'Negocios',
    description: 'Compara zonas candidatas para una nueva sucursal o proyecto.',
  },
  {
    icon: City,
    title: 'Planificación',
    description: 'Obtén una vista rápida de un lote antes de un análisis técnico más profundo.',
  },
]

export function LandingPage() {
  return (
    <div className="flex-1">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-6 px-4 py-20 text-center sm:px-6 lg:px-8">
          <span className="rounded-full bg-saffron/20 px-3 py-1 text-xs font-medium uppercase tracking-wide text-ink">
            Proyecto de título
          </span>
          <h1 className="text-4xl font-semibold tracking-tight text-ink sm:text-5xl">GeoClick</h1>
          <p className="max-w-2xl text-lg text-slate-600">
            Selecciona un área en el mapa y obtén un análisis preliminar de información
            geográfica y ambiental, pensado para apoyar decisiones de ubicación en agricultura,
            investigación, negocios y otros usos.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <LinkButton to="/consultar" size="lg">
              Explorar mapa
            </LinkButton>
            <a href="#como-funciona" className={buttonClassName('secondary', 'lg')}>
              Cómo funciona
            </a>
          </div>
        </div>
      </section>

      <section id="como-funciona" className="bg-slate-50 py-16">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-center text-2xl font-semibold text-ink">Cómo funciona</h2>
          <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-3">
            {WORKFLOW_STEPS.map((step) => (
              <div key={step.number} className="rounded-md border border-slate-200 bg-white p-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-md bg-brand-light text-brand-dark">
                    <step.icon width={20} height={20} />
                  </span>
                  <span className="text-sm font-semibold text-brand">{step.number}</span>
                </div>
                <h3 className="mt-3 font-semibold text-ink">{step.title}</h3>
                <p className="mt-2 text-sm text-slate-600">{step.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-white py-16">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-center text-2xl font-semibold text-ink">Pensado para distintos usos</h2>
          <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {USE_CASES.map((useCase) => (
              <div key={useCase.title} className="rounded-md border border-slate-200 p-5">
                <span className="flex h-9 w-9 items-center justify-center rounded-md bg-sandy/20 text-sienna">
                  <useCase.icon width={18} height={18} />
                </span>
                <h3 className="mt-3 font-semibold text-ink">{useCase.title}</h3>
                <p className="mt-2 text-sm text-slate-600">{useCase.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-slate-200 bg-slate-50 py-16">
        <div className="mx-auto flex max-w-3xl flex-col items-center gap-4 px-4 text-center sm:px-6 lg:px-8">
          <h2 className="text-2xl font-semibold text-ink">¿Listo para probarlo?</h2>
          <p className="text-slate-600">
            Explora el mapa y dibuja tu primera área de análisis. Por ahora, los resultados usan
            datos simulados mientras se conecta el backend de análisis real.
          </p>
          <LinkButton to="/consultar" size="lg">
            Explorar mapa
          </LinkButton>
        </div>
      </section>
    </div>
  )
}
