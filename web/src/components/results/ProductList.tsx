import { PRODUCTS } from '../../domain/products'
import { SERVICES } from '../../domain/pricing'
import type { ProductResult, ProductStatus, Query, ServiceCode } from '../../domain/types'
import { formatDate } from '../../utils/dates'
import { layerKey } from './layers'

const STATUS: Record<ProductStatus, { label: string; className: string }> = {
  pendiente: { label: 'En proceso', className: 'text-muted' },
  listo: { label: 'Listo', className: 'text-positive' },
  desde_cache: { label: 'Listo, desde la caché', className: 'text-positive' },
  no_disponible: { label: 'No disponible', className: 'text-negative' },
}
const QUEUED = { label: 'En cola', className: 'text-muted' }

/** The services a query asked for, the full report split back into its parts. */
function servicesOf(query: Query): ServiceCode[] {
  return query.request.services.includes('INFORME') ? ['IMAGENES', 'TERRENO', 'CLIMA', 'EVENTOS'] : query.request.services
}

interface ProductListProps {
  query: Query
  activeLayer: string | null
  onSelectLayer: (key: string) => void
  onDownloadTable: (product: ProductResult) => void
}

/** Every product with its live state, its date and source, and the layers it puts on the map. */
export function ProductList({ query, activeLayer, onSelectLayer, onDownloadTable }: ProductListProps) {
  return (
    <div className="flex flex-col gap-6">
      {servicesOf(query).map((service) => {
        const products = query.products.filter((p) => SERVICES[service].tasks.includes(p.task))
        return (
          <section key={service} aria-labelledby={`servicio-${service}`} className="flex flex-col">
            <h3 id={`servicio-${service}`} className="text-sm text-muted">
              {SERVICES[service].label}
            </h3>
            <ul className="divide-y divide-rule">
              {products.map((product) => {
                // Until a worker takes the query, its products wait in the queue.
                const status = product.status === 'pendiente' && query.status === 'pendiente' ? QUEUED : STATUS[product.status]
                const delivered = product.status === 'listo' || product.status === 'desde_cache'
                return (
                  <li key={product.product} className="flex flex-col gap-1.5 py-2.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-sm font-medium text-ink">{PRODUCTS[product.product].label}</span>
                      <span className={`shrink-0 text-xs ${status.className}`}>{status.label}</span>
                    </div>
                    {delivered && product.dataDate && (
                      <p className="text-xs text-muted">
                        {product.source} · {formatDate(product.dataDate)}
                      </p>
                    )}
                    {product.status === 'no_disponible' && product.message && (
                      <p className="text-xs text-negative">{product.message}</p>
                    )}
                    {delivered && (
                      <div className="flex flex-wrap gap-x-3 gap-y-1">
                        {product.layers?.map((layer) => {
                          const key = layerKey(product, layer.id)
                          return (
                            <label key={key} className="flex cursor-pointer items-center gap-1.5 text-sm text-ink">
                              <input
                                type="radio"
                                name="capa"
                                checked={activeLayer === key}
                                onChange={() => onSelectLayer(key)}
                                className="accent-accent"
                              />
                              {layer.name}
                            </label>
                          )
                        })}
                        {product.data && (
                          <button
                            type="button"
                            onClick={() => onDownloadTable(product)}
                            className="text-sm text-ink underline decoration-control underline-offset-4 hover:decoration-ink"
                          >
                            Tabla CSV
                          </button>
                        )}
                      </div>
                    )}
                    {delivered && product.expired && <p className="text-xs text-muted">Mapas y archivos vencidos (se guardan 24 horas).</p>}
                    {delivered && product.files && product.files.length > 0 && (
                      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-muted">
                        <span>Archivos:</span>
                        {product.files.map((file) => (
                          <a
                            key={file.name}
                            href={file.url}
                            className="text-ink underline decoration-control underline-offset-4 hover:decoration-ink"
                          >
                            {file.name}
                          </a>
                        ))}
                      </p>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
