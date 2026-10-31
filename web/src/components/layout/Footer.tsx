import { Link } from 'react-router-dom'

const LINKS = [
  { to: '/crear-cuenta', label: 'Crear cuenta' },
  { to: '/ingresar', label: 'Ingresar' },
  { to: '/faq', label: 'Preguntas frecuentes' },
  { to: '/politicas-de-uso', label: 'Políticas de uso' },
]

/** A designed close: the links, then the name back at full width. */
export function Footer() {
  return (
    <footer className="overflow-hidden border-t border-line">
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-10 px-5 pt-14 sm:px-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <nav aria-label="Pie de página" className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {LINKS.map(({ to, label }) => (
              <Link key={to} to={to} className="text-ink underline decoration-transparent underline-offset-4 transition-colors hover:decoration-ink">
                {label}
              </Link>
            ))}
          </nav>
          <p className="max-w-sm text-sm text-muted">
            Proyecto de Título de Iñaki Azúa Contreras, Ingeniería en Informática, INACAP, 2026. Evaluación preliminar de áreas en Chile
            continental.
          </p>
        </div>
        <p
          aria-hidden="true"
          className="-mb-[0.16em] select-none font-brand text-[clamp(4rem,18.5vw,15.25rem)] font-bold leading-[0.8] tracking-[-0.045em] text-ink"
        >
          Geo<span className="text-brand-click">Click!</span>
        </p>
      </div>
    </footer>
  )
}
