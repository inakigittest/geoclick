import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { RequireRole } from './components/layout/RequireRole'
import { LoadingState } from './components/ui/LoadingState'
import { SelectedAreaProvider } from './hooks/useSelectedArea'
import { SessionProvider } from './hooks/useSession'
import { AppLayout } from './layouts/AppLayout'
import { MainLayout } from './layouts/MainLayout'
import { FaqPage } from './pages/FaqPage'
import { LandingPage } from './pages/LandingPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { PendingPage } from './pages/PendingPage'
import { PoliciesPage } from './pages/PoliciesPage'

// Leaflet is the heaviest dependency; only the map screens load it.
const ExplorerPage = lazy(() => import('./pages/ExplorerPage').then((module) => ({ default: module.ExplorerPage })))
const ResultsPage = lazy(() => import('./pages/ResultsPage').then((module) => ({ default: module.ResultsPage })))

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
            <Route element={<MainLayout />}>
              <Route index element={<LandingPage />} />
              <Route path="politicas-de-uso" element={<PoliciesPage />} />
              <Route path="faq" element={<FaqPage />} />
              <Route
                path="ingresar"
                element={
                  <PendingPage
                    title="Ingresar"
                    summary="Acceso con correo y contraseña."
                    contents={['Correo y contraseña', 'Error claro sin entregar sesión si la contraseña no coincide (CP-02)', 'Enlace a crear cuenta']}
                    useCases="CU-02"
                    step="paso 1.5"
                  />
                }
              />
              <Route
                path="crear-cuenta"
                element={
                  <PendingPage
                    title="Crear cuenta"
                    summary="Cuenta nueva con la compra del paquete x, que carga 100 créditos."
                    contents={[
                      'Tipo de cuenta (persona u organización) y tipo de usuario (normal hasta 25 km², avanzado hasta 81 km²)',
                      'Nombre, correo y contraseña; RUT solo para organizaciones',
                      'Pago del paquete x ($13.000) en la pasarela simulada',
                      'Cuenta activa y 100 créditos al confirmarse el pago (CP-01)',
                    ]}
                    useCases="CU-01, CU-12, CU-13, CU-14"
                    step="paso 1.5"
                  />
                }
              />
              <Route
                path="pago/simulado/:orderId"
                element={
                  <PendingPage
                    title="Pasarela de pago simulada"
                    summary="Hace el papel de Flow o Khipu mientras los pagos sean simulados."
                    contents={['Detalle de la orden y su vencimiento de 15 minutos', 'Aprobar o rechazar el pago', 'Vuelta a GeoClick! con el resultado']}
                    useCases="CU-13, CU-15"
                    step="paso 1.5"
                  />
                }
              />
              <Route
                path="pago/retorno"
                element={
                  <PendingPage
                    title="Resultado del pago"
                    summary="Estado de la orden al volver de la pasarela."
                    contents={['Pagada: créditos cargados y saldo nuevo', 'Rechazada o anulada: sin cargo y opción de reintentar']}
                    useCases="CU-13, CU-15"
                    step="paso 1.5"
                  />
                }
              />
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
                  <PendingPage
                    title="Comparar períodos"
                    summary="La misma área en dos períodos, con la misma escala y leyenda."
                    contents={['Dos capas lado a lado o con cortina', 'Escala y leyenda idénticas (CP-09)', 'Fecha y fuente de cada imagen']}
                    useCases="CU-05"
                    step="paso 1.7"
                  />
                }
              />
              <Route
                path="historial"
                element={
                  <PendingPage
                    title="Historial"
                    summary="Las consultas hechas, su estado y los créditos que costaron."
                    contents={['Lista con fecha, área, servicios, estado y créditos', 'Abrir resultados y descargar el PDF de nuevo mientras no venza (30 días)']}
                    useCases="CU-07"
                    step="paso 1.6"
                  />
                }
              />
              <Route
                path="creditos"
                element={
                  <PendingPage
                    title="Créditos"
                    summary="Saldo, movimientos y recarga."
                    contents={['Saldo y movimientos: compras, asignaciones, consumos y devoluciones', 'Paquetes x, 10x y 100x y planes mensuales', 'Recarga con la pasarela simulada']}
                    useCases="CU-15, CU-16"
                    step="paso 1.6"
                  />
                }
              />
              <Route
                path="organizacion"
                element={
                  <RequireRole roles={['admin_org']}>
                    <PendingPage
                      title="Usuarios y créditos"
                      summary="La bolsa común de la organización y cuánto puede gastar cada persona."
                      contents={['Bolsa sin asignar y compra de paquetes', 'Asignar créditos y fijar topes mensuales (CP-16)', 'Usuarios normales y avanzados de la organización']}
                      useCases="CU-19"
                      step="paso 1.8"
                    />
                  </RequireRole>
                }
              />
              <Route
                path="soporte"
                element={
                  <PendingPage
                    title="Soporte"
                    summary="Reportar un problema y seguir su estado."
                    contents={['Reporte ligado a una consulta, si corresponde', 'Estado: abierta, en curso, resuelta o cerrada', 'Confirmar el cierre']}
                    useCases="CU-08"
                    step="paso 1.8"
                  />
                }
              />
              <Route
                path="admin/catalogo"
                element={
                  <RequireRole roles={['admin']}>
                    <PendingPage
                      title="Catálogo"
                      summary="Productos, proveedores y su estado."
                      contents={['Habilitar o deshabilitar productos', 'Proveedor principal y de respaldo', 'Estado de cada proveedor y su circuito']}
                      useCases="CU-09"
                      step="paso 1.8"
                    />
                  </RequireRole>
                }
              />
              <Route
                path="admin/estadisticas"
                element={
                  <RequireRole roles={['admin']}>
                    <PendingPage
                      title="Estadísticas"
                      summary="Uso de la plataforma y los KPI del informe."
                      contents={['Tiempo de respuesta (K1, K9), consultas completas (K3) y aciertos de caché (K4)', 'Cuotas externas (K8)']}
                      useCases="CU-10"
                      step="paso 1.8"
                    />
                  </RequireRole>
                }
              />
            </Route>
          </Routes>
        </SelectedAreaProvider>
      </SessionProvider>
    </BrowserRouter>
  )
}

export default App
