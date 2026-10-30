import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { RequireRole } from './components/layout/RequireRole'
import { LoadingState } from './components/ui/LoadingState'
import { SelectedAreaProvider } from './hooks/useSelectedArea'
import { SessionProvider } from './hooks/useSession'
import { AppLayout } from './layouts/AppLayout'
import { MainLayout } from './layouts/MainLayout'
import { CatalogPage } from './pages/CatalogPage'
import { CreditsPage } from './pages/CreditsPage'
import { FaqPage } from './pages/FaqPage'
import { HistoryPage } from './pages/HistoryPage'
import { LandingPage } from './pages/LandingPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { OrganizationPage } from './pages/OrganizationPage'
import { PaymentReturnPage } from './pages/PaymentReturnPage'
import { PoliciesPage } from './pages/PoliciesPage'
import { SignInPage } from './pages/SignInPage'
import { SignUpPage } from './pages/SignUpPage'
import { SimulatedGatewayPage } from './pages/SimulatedGatewayPage'
import { StatsPage } from './pages/StatsPage'
import { SupportPage } from './pages/SupportPage'

// Leaflet is the heaviest dependency; only the map screens load it.
const ExplorerPage = lazy(() => import('./pages/ExplorerPage').then((module) => ({ default: module.ExplorerPage })))
const ResultsPage = lazy(() => import('./pages/ResultsPage').then((module) => ({ default: module.ResultsPage })))
const ComparePage = lazy(() => import('./pages/ComparePage').then((module) => ({ default: module.ComparePage })))

/** Scrolls to an in-page anchor (e.g. `/#como-funciona`) after route changes,
 * since client-side navigation doesn't get the browser's native hash jump. */
function ScrollToHash() {
  const { hash } = useLocation()

  useEffect(() => {
    if (!hash) return
    const element = document.querySelector(hash)
    element?.scrollIntoView({ behavior: 'smooth' })
  }, [hash])

  return null
}

function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <SelectedAreaProvider>
          <ScrollToHash />
          <Routes>
            {/* The simulated gateway stands for another site, so it has no GeoClick! layout. */}
            <Route path="pago/simulado/:orderId" element={<SimulatedGatewayPage />} />

            <Route element={<MainLayout />}>
              <Route index element={<LandingPage />} />
              <Route path="politicas-de-uso" element={<PoliciesPage />} />
              <Route path="faq" element={<FaqPage />} />
              <Route path="ingresar" element={<SignInPage />} />
              <Route path="crear-cuenta" element={<SignUpPage />} />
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
            </Route>
          </Routes>
        </SelectedAreaProvider>
      </SessionProvider>
    </BrowserRouter>
  )
}

export default App
