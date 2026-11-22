import { NavLink } from 'react-router-dom'
import { useSession } from '../../hooks/useSession'
import { LinkButton } from '../ui/Button'
import { BrandMark } from './BrandMark'
import { ExploreMenu } from './ExploreMenu'

export function Navbar() {
  const { status } = useSession()

  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <NavLink to="/" aria-label="GeoClick!, inicio">
          <BrandMark />
        </NavLink>

        <div className="flex items-center gap-1 sm:gap-2">
          {/* On a phone the bar keeps only what fits: the two account actions. */}
          <div className="hidden sm:block">
            <ExploreMenu />
          </div>
          {/* Step 9.1: nothing until the session is known, so the buttons do not swap in front of the person. */}
          {status === 'cargando' ? null : status === 'con_sesion' ? (
            <LinkButton to="/consultar" className="whitespace-nowrap">
              Ir a la app
            </LinkButton>
          ) : (
            <>
              <LinkButton to="/ingresar" variant="ghost" className="whitespace-nowrap px-3">
                Ingresar
              </LinkButton>
              <LinkButton to="/crear-cuenta" className="whitespace-nowrap">
                Crear cuenta
              </LinkButton>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
