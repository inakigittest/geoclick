import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { ErrorBoundary } from './components/layout/ErrorBoundary'
import { RequireRole } from './components/layout/RequireRole'
import { LoadingState } from './components/ui/LoadingState'
import { SelectedAreaProvider } from './hooks/useSelectedArea'
import { SessionProvider } from './hooks/useSession'
import { AppLayout } from './layouts/AppLayout'
import { MainLayout } from './layouts/MainLayout'
import { ConfirmAccountPage } from './pages/ConfirmAccountPage'
import { FaqPage } from './pages/FaqPage'
import { LandingPage } from './pages/LandingPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { PaymentReturnPage } from './pages/PaymentReturnPage'
import { PoliciesPage } from './pages/PoliciesPage'
import { RecoverPasswordPage } from './pages/RecoverPasswordPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { SignInPage } from './pages/SignInPage'
import { SignUpPage } from './pages/SignUpPage'
import { SimulatedGatewayPage } from './pages/SimulatedGatewayPage'

// Leaflet is the heaviest dependency; only the map screens load it.
// The other app screens load on entering the app, so the public pages stay light.
const HistoryPage = lazy(() => import('./pages/HistoryPage').then((module) => ({ default: module.HistoryPage })))
const CreditsPage = lazy(() => import('./pages/CreditsPage').then((module) => ({ default: module.CreditsPage })))
const OrganizationPage = lazy(() => import('./pages/OrganizationPage').then((module) => ({ default: module.OrganizationPage })))
const SupportPage = lazy(() => import('./pages/SupportPage').then((module) => ({ default: module.SupportPage })))
const CatalogPage = lazy(() => import('./pages/CatalogPage').then((module) => ({ default: module.CatalogPage })))
const StatsPage = lazy(() => import('./pages/StatsPage').then((module) => ({ default: module.StatsPage })))
const IncidentsPage = lazy(() => import('./pages/IncidentsPage').then((module) => ({ default: module.IncidentsPage })))
const AccountsPage = lazy(() => import('./pages/AccountsPage').then((module) => ({ default: module.AccountsPage })))
const ExplorerPage = lazy(() => import('./pages/ExplorerPage').then((module) => ({ default: module.ExplorerPage })))
const ResultsPage = lazy(() => import('./pages/ResultsPage').then((module) => ({ default: module.ResultsPage })))
const ComparePage = lazy(() => import('./pages/ComparePage').then((module) => ({ default: module.ComparePage })))

/** Scrolls to an in-page anchor (e.g. `/#como-funciona`) after route changes,
 * since client-side navigation doesn't get the browser's native hash jump. */
function ScrollToHash() {
  const { hash } = useLocation()

  useEffect(() => {
    // Only a section id: a sign-in link from Supabase also arrives in the hash (#access_token=…).
    if (!/^#[\w-]+$/.test(hash)) return
    document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' })
  }, [hash])

  return null
}

/** A failed screen shows its notice until the person moves to another page. */
function GuardedRoutes({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>
}

function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <SelectedAreaProvider>
          <ScrollToHash />
          <GuardedRoutes>
            <Routes>
              {/* The simulated gateway stands for another site, so it has no GeoClick! layout. */}
              <Route path="pago/simulado/:orderId" element={<SimulatedGatewayPage />} />

              <Route element={<MainLayout />}>
                <Route index element={<LandingPage />} />
                <Route path="politicas-de-uso" element={<PoliciesPage />} />
                <Route path="faq" element={<FaqPage />} />
                <Route path="ingresar" element={<SignInPage />} />
                <Route path="crear-cuenta" element={<SignUpPage />} />
                <Route path="confirmar-cuenta" element={<ConfirmAccountPage />} />
                <Route path="recuperar-clave" element={<RecoverPasswordPage />} />
                <Route path="restablecer-clave" element={<ResetPasswordPage />} />
                <Route path="pago/retorno" element={<PaymentReturnPage />} />
                <Route path="explorer" element={<Navigate to="/consultar" replace />} />
                <Route path="results" element={<Navigate to="/consultas/vista-previa" replace />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>

              <Route element={<AppLayout />}>
                <Route
                  path="consultar"
                  element={
                    <Suspense fallback={<LoadingState message="Cargando el mapa…" />}>
                      <ExplorerPage />
                    </Suspense>
                  }
                />
                <Route
                  path="consultas/:queryId"
                  element={
                    <Suspense fallback={<LoadingState message="Cargando la consulta…" />}>
                      <ResultsPage />
                    </Suspense>
                  }
                />
                <Route
                  path="consultas/:queryId/comparar"
                  element={
                    <Suspense fallback={<LoadingState message="Cargando la comparación…" />}>
                      <ComparePage />
                    </Suspense>
                  }
                />
                <Route path="historial" element={<HistoryPage />} />
                <Route path="creditos" element={<CreditsPage />} />
                <Route path="organizacion" element={<RequireRole roles={['admin_org']}><OrganizationPage /></RequireRole>} />
                <Route path="soporte" element={<SupportPage />} />
                <Route path="admin/catalogo" element={<RequireRole roles={['admin']}><CatalogPage /></RequireRole>} />
                <Route path="admin/estadisticas" element={<RequireRole roles={['admin']}><StatsPage /></RequireRole>} />
                <Route path="admin/incidencias" element={<RequireRole roles={['admin']}><IncidentsPage /></RequireRole>} />
                <Route path="admin/cuentas" element={<RequireRole roles={['admin']}><AccountsPage /></RequireRole>} />
              </Route>
            </Routes>
          </GuardedRoutes>
        </SelectedAreaProvider>
      </SessionProvider>
    </BrowserRouter>
  )
}

export default App
