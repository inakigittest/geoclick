import type { ProductResult } from '../../domain/types'

/** Identifies one layer of one product, e.g. `DEM:pendiente`. */
export function layerKey(product: ProductResult, layerId: string): string {
  return `${product.product}:${layerId}`
}
