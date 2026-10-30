import { Link } from 'react-router-dom'

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6 lg:px-8">
        <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <Link to="/consultar" className="text-slate-600 hover:text-brand-dark">
            Explorar mapa
          </Link>
          <Link to="/#como-funciona" className="text-slate-600 hover:text-brand-dark">
            Cómo funciona
          </Link>
          <Link to="/politicas-de-uso" className="text-slate-600 hover:text-brand-dark">
            Políticas de uso
          </Link>
          <Link to="/faq" className="text-slate-600 hover:text-brand-dark">
            FAQ
          </Link>
        </nav>
        <div className="flex flex-col gap-1 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} GeoClick — Proyecto de título.</p>
          <p>Interfaz en desarrollo. Los datos de análisis mostrados son simulados.</p>
        </div>
      </div>
    </footer>
  )
}
