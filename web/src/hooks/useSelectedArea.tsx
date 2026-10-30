import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import type { GeographicArea } from '../types/geography'

interface SelectedAreaContextValue {
  selectedArea: GeographicArea | null
  setSelectedArea: (area: GeographicArea | null) => void
}

const SelectedAreaContext = createContext<SelectedAreaContextValue | null>(null)

/**
 * Holds the area drawn in the explorer so the results page can read it
 * without a backend to persist it. Once the API exists, results will
 * likely be looked up by id/route param instead of read from memory.
 */
export function SelectedAreaProvider({ children }: { children: ReactNode }) {
  const [selectedArea, setSelectedArea] = useState<GeographicArea | null>(null)

  const value = useMemo(() => ({ selectedArea, setSelectedArea }), [selectedArea])

  return <SelectedAreaContext.Provider value={value}>{children}</SelectedAreaContext.Provider>
}

export function useSelectedArea(): SelectedAreaContextValue {
  const context = useContext(SelectedAreaContext)
  if (!context) {
    throw new Error('useSelectedArea must be used within a SelectedAreaProvider')
  }
  return context
}
