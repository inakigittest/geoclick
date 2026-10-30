import { useEffect } from 'react'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import { SelectedAreaProvider } from './hooks/useSelectedArea'
import { MainLayout } from './layouts/MainLayout'
import { ExplorerPage } from './pages/ExplorerPage'
import { FaqPage } from './pages/FaqPage'
import { LandingPage } from './pages/LandingPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { PoliciesPage } from './pages/PoliciesPage'
import { ResultsPage } from './pages/ResultsPage'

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
      <SelectedAreaProvider>
        <ScrollToHash />
        <Routes>
          <Route element={<MainLayout />}>
            <Route index element={<LandingPage />} />
            <Route path="explorer" element={<ExplorerPage />} />
            <Route path="results" element={<ResultsPage />} />
            <Route path="politicas-de-uso" element={<PoliciesPage />} />
            <Route path="faq" element={<FaqPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </SelectedAreaProvider>
    </BrowserRouter>
  )
}

export default App
