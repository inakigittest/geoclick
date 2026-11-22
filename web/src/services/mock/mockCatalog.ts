import { STAC_BACKED } from '../../domain/catalog'
import type { CatalogProduct, ProductCode, Provider, StacProbe } from '../../domain/types'
import { RequestRejectedError, type CatalogApi } from '../contracts'

const integrated = (id: string, name: string, url: string, status: Provider['status'] = 'operativo', consecutiveFailures = 0): Provider => ({
  id,
  name,
  status,
  consecutiveFailures,
  blockedUntil: null,
  kind: 'integrado',
  url,
  collection: null,
})

/** `proveedor` rows (Tabla 45); Nominatim shows one recent failure. */
const PROVIDERS: Provider[] = [
  integrated('planetary-computer', 'Microsoft Planetary Computer', 'https://planetarycomputer.microsoft.com/api/stac/v1'),
  integrated('copernicus', 'Copernicus Data Space', 'https://catalogue.dataspace.copernicus.eu/stac'),
  integrated('open-meteo', 'Open-Meteo', 'https://archive-api.open-meteo.com/v1'),
  integrated('nasa-power', 'NASA POWER', 'https://power.larc.nasa.gov/api'),
  integrated('arcgis', 'ArcGIS Location Platform', 'https://services.arcgisonline.com'),
  integrated('nominatim', 'Nominatim', 'https://nominatim.openstreetmap.org', 'degradado', 1),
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

const EARTH_SEARCH = 'https://earth-search.aws.element84.com/v1'

/** What the API's trial would answer, for the sample data: Earth Search serves, the rest says why not. */
function probe(url: string, collection: string): StacProbe {
  const clean = url.trim().replace(/\/+$/, '')
  if (!clean.startsWith('https://')) return { ok: false, problem: 'La dirección tiene que empezar con https://.' }
  if (clean === 'https://planetarycomputer.microsoft.com/api/stac/v1') {
    return { ok: false, problem: 'Los archivos de las escenas no se pueden leer sin clave (respondió 409).' }
  }
  if (clean !== EARTH_SEARCH) return { ok: false, problem: `No se encontró el servidor ${new URL(clean).hostname}.` }
  if (!['sentinel-2-c1-l2a', 'sentinel-2-l2a'].includes(collection)) {
    return { ok: false, problem: `Sin escenas de ${collection} sobre Santiago en los últimos 120 días con menos de 30 % de nubes.` }
  }
  return {
    ok: true,
    scenes: 5,
    lastScene: '2026-11-20',
    bands: { B02: 'blue', B03: 'green', B04: 'red', B08: 'nir', SCL: 'scl' },
    filesHost: collection === 'sentinel-2-l2a' ? 'sentinel-cogs.s3.us-west-2.amazonaws.com' : 'e84-earth-search-sentinel-data.s3.us-west-2.amazonaws.com',
    ms: 1900,
  }
}

interface CatalogOptions {
  wait: () => Promise<void>
  /** Throws unless the signed-in account is `admin` (CP-11). */
  requireAdmin: () => void
}

/** `producto` and `proveedor`, in memory. Every change is kept, as CU-09 step 3 asks. */
export function createMockCatalog({ wait, requireAdmin }: CatalogOptions) {
  const providers = PROVIDERS.map((provider) => ({ ...provider }))
  const products = new Map<ProductCode, CatalogProduct>(
    (Object.entries(SOURCES) as [ProductCode, [string, string | null]][]).map(([code, [providerId, backupProviderId]]) => [
      code,
      { code, providerId, backupProviderId, active: true },
    ]),
  )
  const changes: { code: ProductCode; change: string; at: string }[] = []
  let nextId = 1

  function update(code: ProductCode, change: Partial<CatalogProduct>, description: string): CatalogProduct {
    const next = { ...products.get(code)!, ...change }
    products.set(code, next)
    changes.push({ code, change: description, at: new Date().toISOString() })
    return next
  }

  const api: CatalogApi = {
    async list() {
      await wait()
      return { products: [...products.values()], providers: providers.map((provider) => ({ ...provider })) }
    },
    async setProductActive(code, active) {
      await wait()
      requireAdmin()
      return update(code, { active }, active ? 'habilitado' : 'deshabilitado')
    },
    async setBackupProvider(code, providerId) {
      await wait()
      requireAdmin()
      const provider = providers.find((p) => p.id === providerId)
      if (providerId && !provider) throw new Error(`Proveedor ${providerId} no existe`)
      if (providerId === products.get(code)!.providerId) throw new Error('El respaldo debe ser distinto del proveedor principal')
      // As the database's trigger (step 9.3).
      if (provider?.kind === 'stac' && !STAC_BACKED.includes(code)) {
        throw new RequestRejectedError('Un proveedor STAC solo sirve de respaldo para la imagen satelital y el NDVI.')
      }
      return update(code, { backupProviderId: providerId }, `respaldo: ${providerId ?? 'ninguno'}`)
    },
    async testStacProvider({ url, collection }) {
      await wait()
      requireAdmin()
      return probe(url, collection)
    },
    async addStacProvider({ name, url, collection }) {
      await wait()
      requireAdmin()
      const result = probe(url, collection)
      if (!result.ok) throw new RequestRejectedError(result.problem)
      if (providers.some((p) => p.name.toLowerCase() === name.trim().toLowerCase())) throw new RequestRejectedError('Ya hay un proveedor con ese nombre.')
      const provider: Provider = {
        id: `stac-${nextId++}`,
        name: name.trim(),
        status: 'operativo',
        consecutiveFailures: 0,
        blockedUntil: null,
        kind: 'stac',
        url: url.trim().replace(/\/+$/, ''),
        collection,
      }
      providers.push(provider)
      return { ...provider }
    },
    async removeProvider(id) {
      await wait()
      requireAdmin()
      const index = providers.findIndex((p) => p.id === id && p.kind === 'stac')
      if (index < 0) throw new RequestRejectedError('Solo se pueden quitar los proveedores STAC agregados desde aquí.')
      providers.splice(index, 1)
      for (const product of products.values()) {
        if (product.backupProviderId === id) update(product.code, { backupProviderId: null }, 'respaldo: ninguno')
      }
    },
  }

  return { api, products: () => [...products.values()], changes: () => [...changes] }
}
