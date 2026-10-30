import type {
  AnalysisResult,
  EnvironmentalMetrics,
  GeographicArea,
  GeographicIndicator,
  SatelliteImageryInfo,
} from '../types/geography'

/**
 * Deterministic pseudo-random generator seeded by the area's own
 * coordinates. This keeps mock results stable for a given selection
 * (re-analyzing the same area yields the same numbers) without needing
 * any backend — replace this whole module once real analysis exists.
 */
function seededRandom(seed: number): () => number {
  let value = seed % 2147483647
  if (value <= 0) value += 2147483646
  return () => {
    value = (value * 16807) % 2147483647
    return (value - 1) / 2147483646
  }
}

function seedFromCoordinates(lat: number, lng: number): number {
  return Math.floor(Math.abs(lat * 10_000 + lng * 10_000))
}

export function buildMockMetrics(area: GeographicArea): EnvironmentalMetrics {
  const random = seededRandom(seedFromCoordinates(area.center.lat, area.center.lng))

  return {
    elevationMeters: Math.round(200 + random() * 2400),
    temperatureCelsius: Number((8 + random() * 20).toFixed(1)),
    precipitationMm: Math.round(200 + random() * 1600),
    humidityPercent: Math.round(30 + random() * 55),
  }
}

export function buildMockImagery(area: GeographicArea): SatelliteImageryInfo {
  const random = seededRandom(seedFromCoordinates(area.center.lng, area.center.lat))
  const daysAgo = Math.round(1 + random() * 20)
  const captureDate = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000)

  return {
    source: 'Simulado (ej. Sentinel-2)',
    captureDate: captureDate.toISOString(),
    resolutionMeters: [10, 10, 20, 30][Math.floor(random() * 4)],
    cloudCoveragePercent: Math.round(random() * 40),
  }
}

export const MOCK_OTHER_INDICATORS: GeographicIndicator[] = [
  {
    label: 'Tipo de suelo',
    status: 'planned',
    description: 'Clasificación edafológica del área seleccionada.',
  },
  {
    label: 'Pendiente del terreno',
    status: 'planned',
    description: 'Inclinación promedio calculada a partir de un modelo de elevación digital.',
  },
  {
    label: 'Uso de suelo',
    status: 'planned',
    description: 'Categoría de cobertura: agrícola, urbana, forestal, etc.',
  },
  {
    label: 'Proximidad a cuerpos de agua',
    status: 'planned',
    description: 'Distancia a ríos, lagos o zonas costeras cercanas.',
  },
]

export function buildMockAnalysisResult(area: GeographicArea): AnalysisResult {
  return {
    id: `analysis-${area.id}`,
    area,
    metrics: buildMockMetrics(area),
    imagery: buildMockImagery(area),
    otherIndicators: MOCK_OTHER_INDICATORS,
    generatedAt: new Date().toISOString(),
    isMockData: true,
  }
}
