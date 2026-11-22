import { useEffect, useState } from 'react'
import { StacProviderForm } from '../components/catalog/StacProviderForm'
import { LoadingState } from '../components/ui/LoadingState'
import { STAC_BACKED, unavailableServices } from '../domain/catalog'
import { PRODUCTS } from '../domain/products'
import { SERVICES, TASKS } from '../domain/pricing'
import type { CatalogProduct, ProductCode, Provider, ProviderStatus, ServiceCode } from '../domain/types'
import { useSession } from '../hooks/useSession'
import { RequestRejectedError } from '../services/contracts'
import { formatDate } from '../utils/dates'

const PROVIDER_STATUS: Record<ProviderStatus, { label: string; className: string }> = {
  operativo: { label: 'Operativo', className: 'bg-pill-positive-bg text-pill-positive-ink' },
  degradado: { label: 'Degradado', className: 'bg-pill-warning-bg text-pill-warning-ink' },
  no_disponible: { label: 'No disponible', className: 'bg-pill-negative-bg text-pill-negative-ink' },
}

/** The service a product is sold in (the full report aside). */
function serviceOf(code: ProductCode): ServiceCode {
  return (Object.keys(SERVICES) as ServiceCode[]).find(
    (service) => service !== 'INFORME' && SERVICES[service].tasks.some((task) => TASKS[task].products.includes(code)),
  )!
}

/** CU-09, admin only: which products are offered and who supplies them. */
export function CatalogPage() {
  const { backend } = useSession()
  const [products, setProducts] = useState<CatalogProduct[] | null>(null)
  const [providers, setProviders] = useState<Provider[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    backend.catalog.list().then((catalog) => {
      if (cancelled) return
      setProducts(catalog.products)
      setProviders(catalog.providers)
    })
    return () => {
      cancelled = true
    }
  }, [backend])

  if (!products) return <LoadingState message="Cargando el catálogo…" />

  const providerName = (id: string | null) => providers.find((p) => p.id === id)?.name ?? '—'
  const closed = unavailableServices(products).filter((service) => service !== 'INFORME')

  /** Shows the change at once and keeps it if the server agrees; otherwise puts the row back. */
  async function change(code: ProductCode, optimistic: Partial<CatalogProduct>, action: () => Promise<CatalogProduct>, text: string) {
    const previous = products!.find((product) => product.code === code)!
    const put = (row: CatalogProduct) => setProducts((current) => current?.map((product) => (product.code === code ? row : product)) ?? null)
    put({ ...previous, ...optimistic })
    try {
      put(await action())
      setNotice(text)
    } catch {
      put(previous)
      setNotice('No se pudo guardar el cambio. Intenta de nuevo.')
    }
  }

  /** The image and its NDVI come from the same scene: they share their backup (step 9.3). */
  async function changeBackup(code: ProductCode, providerId: string | null) {
    const codes = STAC_BACKED.includes(code) ? STAC_BACKED : [code]
    const names = codes.map((c) => PRODUCTS[c].label).join(' y ')
    for (const c of codes) {
      await change(c, { backupProviderId: providerId }, () => backend.catalog.setBackupProvider(c, providerId), `Respaldo de ${names}: ${providerName(providerId)}.`)
    }
  }

  async function added(provider: Provider, useAsBackup: boolean) {
    setProviders((current) => [...current, provider])
    if (!useAsBackup) {
      setNotice(`${provider.name} quedó guardado. Puedes elegirlo como respaldo de Imagen satelital y NDVI en la tabla de productos.`)
      return
    }
    const updated = await Promise.all(STAC_BACKED.map((code) => backend.catalog.setBackupProvider(code, provider.id)))
    setProducts((current) => current?.map((product) => updated.find((row) => row.code === product.code) ?? product) ?? null)
    setNotice(`${provider.name} quedó guardado y es el respaldo de Imagen satelital y NDVI.`)
  }

  async function remove(provider: Provider) {
    try {
      await backend.catalog.removeProvider(provider.id)
      setProviders((current) => current.filter((p) => p.id !== provider.id))
      setProducts((current) => current?.map((p) => (p.backupProviderId === provider.id ? { ...p, backupProviderId: null } : p)) ?? null)
      setNotice(`Se quitó ${provider.name}. Los productos que respaldaba quedaron sin respaldo.`)
    } catch (failure) {
      setNotice(failure instanceof RequestRejectedError ? failure.message : 'No se pudo quitar el proveedor. Intenta de nuevo.')
    } finally {
      setRemoving(null)
    }
  }

  return (
    <div className="flex flex-col gap-8 p-6 lg:p-8">
      <title>Catálogo · GeoClick!</title>
      <div className="flex flex-col gap-1">
        <h1 className="text-[22px] font-semibold text-ink">Catálogo</h1>
        <p className="text-sm text-muted">
          {closed.length === 0
            ? 'Todos los servicios están disponibles. Los cambios valen para las consultas nuevas.'
            : `Sin ofrecer ahora: ${closed.map((s) => SERVICES[s].label).join(', ')}. Los cambios valen para las consultas nuevas.`}
        </p>
      </div>

      <p role="status" className={notice ? 'self-start rounded-md bg-pill-positive-bg px-3 py-2 text-sm text-pill-positive-ink' : 'sr-only'}>
        {notice}
      </p>

      <section aria-labelledby="productos-titulo" className="flex flex-col gap-3">
        <h2 id="productos-titulo" className="text-base font-medium text-ink">
          Productos
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th scope="col" className="pb-2 pr-4 font-normal">Producto</th>
                <th scope="col" className="pb-2 pr-4 font-normal">Servicio</th>
                <th scope="col" className="pb-2 pr-4 font-normal">Proveedor</th>
                <th scope="col" className="pb-2 pr-4 font-normal">Respaldo</th>
                <th scope="col" className="pb-2 font-normal">Se ofrece</th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => {
                const label = PRODUCTS[product.code].label
                return (
                  <tr key={product.code} className="border-t border-rule align-middle">
                    <td className="py-2.5 pr-4">
                      <span className="text-ink">{label}</span> <span className="font-mono text-[13px] text-muted">{product.code}</span>
                    </td>
                    <td className="py-2.5 pr-4 text-ink">{SERVICES[serviceOf(product.code)].label}</td>
                    <td className="py-2.5 pr-4 text-ink">{providerName(product.providerId)}</td>
                    <td className="py-2.5 pr-4">
                      <select
                        aria-label={`Respaldo de ${label}`}
                        value={product.backupProviderId ?? ''}
                        onChange={(e) => changeBackup(product.code, e.target.value || null)}
                        className="h-8 w-56 rounded-md border border-control bg-surface px-2 text-sm text-ink"
                      >
                        <option value="">Sin respaldo</option>
                        {providers
                          // A STAC catalog only knows Sentinel-2: it backs up the image and the NDVI.
                          .filter((p) => p.id !== product.providerId && (p.kind !== 'stac' || STAC_BACKED.includes(product.code)))
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                      </select>
                    </td>
                    <td className="py-2.5">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-ink">
                        <input
                          type="checkbox"
                          role="switch"
                          checked={product.active}
                          onChange={(e) =>
                            change(
                              product.code,
                              { active: e.target.checked },
                              () => backend.catalog.setProductActive(product.code, e.target.checked),
                              `${label} ${e.target.checked ? 'vuelve a ofrecerse' : 'deja de ofrecerse'} en las consultas nuevas.`,
                            )
                          }
                          className="h-4 w-4 accent-accent"
                          aria-label={`Ofrecer ${label}`}
                        />
                        {product.active ? 'Sí' : 'No'}
                      </label>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="proveedores-titulo" className="flex max-w-3xl flex-col gap-3">
        <h2 id="proveedores-titulo" className="text-base font-medium text-ink">
          Proveedores
        </h2>
        <p className="text-[13px] text-muted">Tras 3 fallos seguidos, un proveedor se omite por 5 minutos y se usa el respaldo.</p>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-muted">
              <th scope="col" className="pb-2 pr-4 text-left font-normal">Proveedor</th>
              <th scope="col" className="pb-2 pr-4 text-left font-normal">Estado</th>
              <th scope="col" className="pb-2 pr-4 text-right font-normal">Fallos seguidos</th>
              <th scope="col" className="pb-2 text-right font-normal">Omitido hasta</th>
            </tr>
          </thead>
          <tbody>
            {providers.map((provider) => {
              const status = PROVIDER_STATUS[provider.status]
              return (
                <tr key={provider.id} className="border-t border-rule align-top">
                  <td className="py-2.5 pr-4">
                    <span className="text-ink">{provider.name}</span>
                    {provider.kind === 'stac' && (
                      <>
                        <span className="block break-all text-[13px] text-muted">
                          STAC · {provider.url?.replace(/^https:\/\//, '')} · {provider.collection}
                        </span>
                        {removing === provider.id ? (
                          <span className="mt-1 flex flex-wrap items-center gap-3 text-[13px]">
                            <span className="text-muted">¿Quitarlo?</span>
                            <button type="button" onClick={() => remove(provider)} className="text-negative underline underline-offset-4">
                              Sí, quitar
                            </button>
                            <button type="button" onClick={() => setRemoving(null)} className="text-ink underline decoration-control underline-offset-4">
                              No
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setRemoving(provider.id)}
                            aria-label={`Quitar ${provider.name}`}
                            className="mt-1 block text-[13px] text-ink underline decoration-control underline-offset-4 hover:decoration-ink"
                          >
                            Quitar
                          </button>
                        )}
                      </>
                    )}
                  </td>
                  <td className="py-2.5 pr-4">
                    <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${status.className}`}>{status.label}</span>
                  </td>
                  <td className="num py-2.5 pr-4 text-right text-ink">{provider.consecutiveFailures}</td>
                  <td className="num py-2.5 text-right text-muted">{provider.blockedUntil ? formatDate(provider.blockedUntil) : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <StacProviderForm onAdded={added} />
      </section>
    </div>
  )
}
