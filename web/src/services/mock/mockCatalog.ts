import type { CatalogProduct, ProductCode, Provider } from '../../domain/types'
import type { CatalogApi } from '../contracts'

/** `proveedor` rows (Tabla 45); Nominatim shows one recent failure. */
const PROVIDERS: Provider[] = [
  { id: 'planetary-computer', name: 'Microsoft Planetary Computer', status: 'operativo', consecutiveFailures: 0, blockedUntil: null },
  { id: 'copernicus', name: 'Copernicus Data Space', status: 'operativo', consecutiveFailures: 0, blockedUntil: null },
  { id: 'open-meteo', name: 'Open-Meteo', status: 'operativo', consecutiveFailures: 0, blockedUntil: null },
  { id: 'nasa-power', name: 'NASA POWER', status: 'operativo', consecutiveFailures: 0, blockedUntil: null },
  { id: 'arcgis', name: 'ArcGIS Location Platform', status: 'operativo', consecutiveFailures: 0, blockedUntil: null },
  { id: 'nominatim', name: 'Nominatim', status: 'degradado', consecutiveFailures: 1, blockedUntil: null },
]

/** Principal and backup provider of each product (Tabla 28): satellite layers from Planetary Computer, climate from Open-Meteo. */
const SOURCES: Record<ProductCode, [string, string | null]> = {
  IMG: ['planetary-computer', 'copernicus'],
  NDVI: ['planetary-computer', 'copernicus'],
  DEM: ['planetary-computer', 'copernicus'],
  COB: ['planetary-computer', null],
  INUND: ['planetary-computer', 'copernicus'],
  ALUV: ['planetary-computer', 'copernicus'],
  INCEN: ['planetary-computer', 'copernicus'],
  TEMP: ['open-meteo', 'nasa-power'],
  PRECIP: ['open-meteo', 'nasa-power'],
  CLIMA_HIST: ['open-meteo', 'nasa-power'],
}

interface CatalogOptions {
  wait: () => Promise<void>
  /** Throws unless the signed-in account is `admin` (CP-11). */
  requireAdmin: () => void
}

/** `producto` and `proveedor`, in memory. Every change is kept, as CU-09 step 3 asks. */
export function createMockCatalog({ wait, requireAdmin }: CatalogOptions) {
  const products = new Map<ProductCode, CatalogProduct>(
    (Object.entries(SOURCES) as [ProductCode, [string, string | null]][]).map(([code, [providerId, backupProviderId]]) => [
      code,
      { code, providerId, backupProviderId, active: true },
    ]),
  )
  const changes: { code: ProductCode; change: string; at: string }[] = []

  function update(code: ProductCode, change: Partial<CatalogProduct>, description: string): CatalogProduct {
    const next = { ...products.get(code)!, ...change }
    products.set(code, next)
    changes.push({ code, change: description, at: new Date().toISOString() })
    return next
  }

  const api: CatalogApi = {
    async list() {
      await wait()
      return { products: [...products.values()], providers: PROVIDERS.map((provider) => ({ ...provider })) }
    },
    async setProductActive(code, active) {
      await wait()
      requireAdmin()
      return update(code, { active }, active ? 'habilitado' : 'deshabilitado')
    },
    async setBackupProvider(code, providerId) {
      await wait()
      requireAdmin()
      if (providerId && !PROVIDERS.some((provider) => provider.id === providerId)) throw new Error(`Proveedor ${providerId} no existe`)
      if (providerId === products.get(code)!.providerId) throw new Error('El respaldo debe ser distinto del proveedor principal')
      return update(code, { backupProviderId: providerId }, `respaldo: ${providerId ?? 'ninguno'}`)
    },
  }

  return { api, products: () => [...products.values()], changes: () => [...changes] }
}
