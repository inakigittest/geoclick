/**
 * Domain types shared across the app. These mirror what the future
 * FastAPI backend is expected to return, so the mock data layer in
 * `data/` and `services/` can be swapped for real HTTP calls later
 * without changing the components that consume them.
 */

export interface GeographicCoordinates {
  lat: number
  lng: number
}

export type AreaGeometryType = 'rectangle' | 'polygon'

export interface GeographicArea {
  id: string
  type: AreaGeometryType
  /** Polygon vertices in order, closing implicitly (first point is not repeated). */
  vertices: GeographicCoordinates[]
  center: GeographicCoordinates
  areaHectares: number
  createdAt: string
}

export interface EnvironmentalMetrics {
  elevationMeters: number
  temperatureCelsius: number
  precipitationMm: number
  humidityPercent: number
}

export interface SatelliteImageryInfo {
  source: string
  captureDate: string
  resolutionMeters: number
  cloudCoveragePercent: number
}

export interface GeographicIndicator {
  label: string
  status: 'available' | 'planned'
  description: string
}

export interface AnalysisResult {
  id: string
  area: GeographicArea
  metrics: EnvironmentalMetrics
  imagery: SatelliteImageryInfo
  otherIndicators: GeographicIndicator[]
  generatedAt: string
  /** Always true today: no backend is connected yet. Kept explicit so the
   * UI never has to guess whether a result is real. */
  isMockData: true
}

export interface NamedLocation {
  name: string
  region: string
  coordinates: GeographicCoordinates
}
