import { Menu, Xmark } from 'iconoir-react'
import { Suspense, useRef } from 'react'
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom'
import { AppSidebar } from '../components/layout/AppSidebar'
import { BrandMark } from '../components/layout/BrandMark'
import { LoadingState } from '../components/ui/LoadingState'
import { useSession } from '../hooks/useSession'

/**
 * Shell of the signed-in app ("framed-sheet"): the sidebar sits on the tinted
 * ground and each screen on a white sheet inset 8px. Below 1024px the sidebar
 * folds into a 48px top bar whose menu opens it as a full-screen dialog.
 */
export function AppLayout() {
  const menuRef = useRef<HTMLDialogElement>(null)
  const closeMenu = () => menuRef.current?.close()
  const { status } = useSession()
  const location = useLocation()

  if (status === 'cargando') return <LoadingState message="Abriendo tu sesión…" />
  // The app needs a session; after signing in the person comes back here.
  if (status === 'sin_sesion') {
    return <Navigate to={`/ingresar?volver=${encodeURIComponent(location.pathname)}`} replace />
  }

  return (
    <div className="flex h-dvh flex-col bg-relief lg:flex-row">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:text-sm"
      >
        Saltar al contenido
      </a>

      <aside aria-label="Menú y cuenta" className="hidden w-[228px] shrink-0 overflow-y-auto lg:block">
        <AppSidebar />
      </aside>

      <header className="flex h-12 shrink-0 items-center justify-between px-4 lg:hidden">
        <Link to="/consultar" aria-label="GeoClick!, nueva consulta">
          <BrandMark />
        </Link>
        <button
          type="button"
          onClick={() => menuRef.current?.showModal()}
          className="-mr-2 flex h-11 w-11 items-center justify-center rounded-md text-ink hover:bg-raised"
          aria-label="Abrir menú"
        >
          <Menu width={20} height={20} aria-hidden="true" />
        </button>
      </header>

      <dialog
        ref={menuRef}
        aria-label="Menú"
        className="m-0 h-dvh max-h-none w-full max-w-none bg-relief p-0 backdrop:bg-transparent"
      >
        <button
          type="button"
          onClick={closeMenu}
          className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-md text-ink hover:bg-raised"
          aria-label="Cerrar menú"
        >
          <Xmark width={20} height={20} aria-hidden="true" />
        </button>
        <AppSidebar onNavigate={closeMenu} />
      </dialog>

      <main
        id="contenido"
        // The sheet scrolls on its own: focusable so the keyboard can scroll it
        // even on a screen with no links (WCAG 2.1.1), and the skip link lands here.
        tabIndex={0}
        // `relative` keeps absolutely placed descendants (sr-only text) inside the
        // sheet's scroll; without it they stretch the document on a phone.
        className="relative mx-2 mb-2 flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto rounded-2xl border border-line bg-surface lg:ml-0 lg:mt-2"
      >
        {/* Each screen loads on first visit; the sidebar stays in place meanwhile. */}
        <Suspense fallback={<LoadingState message="Cargando…" />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}
