import type { ProductCode } from './types'

interface ProductDefinition {
  label: string
  /** Provider and collection, as each layer must state it (CP-06). */
  source: string
  resolutionM: number
}

/** `producto` and `proveedor` rows of the catalog (Tabla 29, Tabla 28). */
export const PRODUCTS: Record<ProductCode, ProductDefinition> = {
  IMG: { label: 'Imagen satelital', source: 'Sentinel-2 L2A · Planetary Computer', resolutionM: 10 },
  NDVI: { label: 'NDVI', source: 'Sentinel-2 L2A · Planetary Computer', resolutionM: 10 },
  DEM: { label: 'Elevación y pendiente', source: 'Copernicus DEM GLO-30', resolutionM: 30 },
  COB: { label: 'Cobertura de suelo', source: 'ESA WorldCover v200', resolutionM: 10 },
  TEMP: { label: 'Temperatura', source: 'ERA5-Land vía Open-Meteo', resolutionM: 9_000 },
  PRECIP: { label: 'Precipitación', source: 'ERA5-Land vía Open-Meteo', resolutionM: 9_000 },
  CLIMA_HIST: { label: 'Clima histórico', source: 'ERA5-Land vía Open-Meteo', resolutionM: 9_000 },
  INUND: { label: 'Inundaciones', source: 'Sentinel-1 RTC, JRC y Copernicus DEM', resolutionM: 20 },
  ALUV: { label: 'Aluviones y remociones', source: 'Sentinel-2 L2A y Copernicus DEM', resolutionM: 20 },
  INCEN: { label: 'Áreas quemadas', source: 'Sentinel-2 L2A; contraste con CONAF', resolutionM: 20 },
}
