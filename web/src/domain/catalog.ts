import { SERVICES, TASKS } from './pricing'
import type { CatalogProduct, ProductCode, ServiceCode } from './types'

/** The products a STAC catalog can back up: the recent image and its NDVI, read from the same scene (step 9.3). */
export const STAC_BACKED: ProductCode[] = ['IMG', 'NDVI']

/**
 * CU-09 step 4: the services a person may ask for follow the catalog. A
 * service is offered only while every product it delivers is active.
 */
export function unavailableServices(products: CatalogProduct[]): ServiceCode[] {
  const inactive = new Set(products.filter((product) => !product.active).map((product) => product.code))
  return (Object.keys(SERVICES) as ServiceCode[]).filter((service) =>
    SERVICES[service].tasks.some((task) => TASKS[task].products.some((code) => inactive.has(code))),
  )
}
