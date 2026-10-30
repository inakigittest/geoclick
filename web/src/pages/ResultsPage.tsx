import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Legend } from '../components/results/Legend'
import { layerKey } from '../components/results/layers'
import { ProductList } from '../components/results/ProductList'
import { ResultMap } from '../components/results/ResultMap'
import { ClimateSection, EventsSection, TerrainSection } from '../components/results/Sections'
import { Button, LinkButton } from '../components/ui/Button'
import { LoadingState } from '../components/ui/LoadingState'
import { PRODUCTS } from '../domain/products'
import type { ProductCode, ProductData, ProductResult, Query, QueryStatus } from '../domain/types'
import { useSession } from '../hooks/useSession'
import { isMockData } from '../services'
import { formatDate } from '../utils/dates'
import { formatCredits, formatKm2 } from '../utils/format'

const STATUS: Record<QueryStatus, { label: string; className: string }> = {
  pendiente: { label: 'En cola', className: 'bg-pill-warning-bg text-pill-warning-ink' },
  procesando: { label: 'Procesando', className: 'bg-pill-warning-bg text-pill-warning-ink' },
  completada: { label: 'Completada', className: 'bg-pill-positive-bg text-pill-positive-ink' },
  parcial: { label: 'Parcial', className: 'bg-pill-warning-bg text-pill-warning-ink' },
  fallida: { label: 'Sin resultados', className: 'bg-pill-negative-bg text-pill-negative-ink' },
}

/** Which layer to show first when several have arrived: the picture of the place, then its data. */
const LAYER_ORDER: ProductCode[] = ['IMG', 'NDVI', 'COB', 'DEM', 'INUND', 'ALUV', 'INCEN']

const timeFormat = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

function download(url: string, fileName: string) {
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
}

/** One sentence on where the query stands and what it cost, announced as it changes. */
function progressText(query: Query): string {
  const done = query.products.filter((p) => p.status !== 'pendiente').length
  if (query.chargedCredits === null) {
    return `${done} de ${query.products.length} productos listos. Reservados ${formatCredits(query.reservedCredits)}; se cobra solo lo que se entrega.`
  }
  const refunded = query.reservedCredits - query.chargedCredits
  const missing = query.products.filter((p) => p.status === 'no_disponible').map((p) => PRODUCTS[p.product].label.toLowerCase())
  return refunded > 0
    ? `Se cobraron ${formatCredits(query.chargedCredits)} de ${formatInteger(query.reservedCredits)} reservados; se devolvieron ${formatInteger(refunded)} porque no estuvo disponible: ${missing.join(', ')}.`
    : `Se cobraron ${formatCredits(query.chargedCredits)}.`
}

const formatInteger = (value: number) => new Intl.NumberFormat('es-CL').format(value)

function dataOf<K extends ProductData['kind']>(query: Query, product: ProductCode, kind: K) {
  const data = query.products.find((p) => p.product === product)?.data
  return data?.kind === kind ? (data as Extract<ProductData, { kind: K }>) : undefined
}

/** CU-04 step 8 and CU-06: the query's state live, its layers with date and source, its tables and files. */
export function ResultsPage() {
  const { queryId = '' } = useParams()
  const { backend, refresh } = useSession()
  const [loaded, setLoaded] = useState<{ id: string; query: Query | null } | null>(null)
  const [chosenLayer, setChosenLayer] = useState<string | null>(null)
  const [opacity, setOpacity] = useState(0.85)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    backend.queries.getQuery(queryId).then((query) => {
      if (!cancelled) setLoaded({ id: queryId, query })
    })
    const unsubscribe = backend.events.subscribeToQuery(queryId, (query) => {
      if (cancelled) return
      setLoaded({ id: queryId, query })
      // The settlement moves credits: the balance in the sidebar must follow.
      if (query.chargedCredits !== null) void refresh()
    })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [backend, queryId, refresh])

  const query = loaded?.id === queryId ? loaded.query : undefined

  const layers = useMemo(
    () =>
      [...(query?.products ?? [])]
        .sort((a, b) => LAYER_ORDER.indexOf(a.product) - LAYER_ORDER.indexOf(b.product))
        .flatMap((product) => (product.layers ?? []).map((layer) => ({ key: layerKey(product, layer.id), layer, product }))),
    [query],
  )
  // Until the person picks one, show the first layer that has arrived.
  const active = layers.find((entry) => entry.key === chosenLayer) ?? layers[0] ?? null

  if (query === undefined) return <LoadingState message="Cargando la consulta…" />

  if (query === null) {
    return (
      <div className="flex flex-col items-start gap-3 p-6 lg:p-8">
        <title>Consulta no encontrada · GeoClick!</title>
        <h1 className="text-[22px] font-semibold text-ink">Consulta no encontrada</h1>
        <p className="text-sm text-muted">No hay una consulta {queryId} en tu cuenta.</p>
        <LinkButton to="/consultar">Nueva consulta</LinkButton>
      </div>
    )
  }

  const status = STATUS[query.status]
  const finished = query.chargedCredits !== null

  async function handleDownloadReport() {
    setDownloadError(null)
    try {
      download(await backend.storage.getReportUrl(query!.id), `geoclick_${query!.id}.pdf`)
    } catch {
      setDownloadError('No se pudo preparar el reporte. Intenta de nuevo.')
    }
  }

  async function handleDownloadTable(product: ProductResult) {
    const file = await backend.storage.getTableUrl(query!.id, product.product)
    if (file) download(file.url, file.fileName)
  }

  const terrain = dataOf(query, 'DEM', 'terreno')
  const cover = dataOf(query, 'COB', 'cobertura')
  const precip = dataOf(query, 'PRECIP', 'serie_mensual')
  const temp = dataOf(query, 'TEMP', 'serie_mensual')
  const history = dataOf(query, 'CLIMA_HIST', 'clima_historico')
  const floods = dataOf(query, 'INUND', 'inundaciones')
  const scars = dataOf(query, 'ALUV', 'temporadas')
  const burns = dataOf(query, 'INCEN', 'temporadas')

  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      <title>{`Consulta ${query.id} · GeoClick!`}</title>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[22px] font-semibold text-ink">Consulta {query.id}</h1>
            <span className={`flex-none rounded-full px-2.5 py-0.5 text-xs font-medium ${status.className}`}>{status.label}</span>
          </div>
          <p className="num text-sm text-muted">
            {formatKm2(query.request.areaKm2)} · del {formatDate(query.request.dateFrom)} al {formatDate(query.request.dateTo)} · creada el{' '}
            {formatDate(query.createdAt)} a las {timeFormat.format(new Date(query.createdAt))}
          </p>
          <p className="text-sm text-ink" role="status" aria-live="polite">
            {progressText(query)}
          </p>
        </div>
        <div className="flex flex-col items-start gap-1 sm:items-end">
          <Button variant={finished ? 'primary' : 'secondary'} disabled={!finished} onClick={handleDownloadReport}>
            Descargar reporte PDF
          </Button>
          {downloadError && <p className="text-sm text-negative">{downloadError}</p>}
        </div>
      </div>

      {isMockData && (
        <p className="self-start rounded-md border border-pill-warning-line bg-pill-warning-bg px-3 py-2 text-sm text-pill-warning-ink">
          Datos de ejemplo: las capas y tablas se generan en el navegador y no describen el área real.
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-4">
          <div className="relative h-[420px] overflow-hidden rounded-lg border border-line lg:h-[520px]">
            <ResultMap area={query.area} layer={active?.layer ?? null} opacity={opacity} />
          </div>
          {active ? (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1">
                <Legend layer={active.layer} product={active.product} />
              </div>
              <label className="flex shrink-0 flex-col gap-1.5 text-xs text-muted sm:w-44">
                Opacidad de la capa
                <input
                  type="range"
                  min={0.2}
                  max={1}
                  step={0.05}
                  value={opacity}
                  onChange={(event) => setOpacity(Number(event.target.value))}
                  className="accent-accent"
                />
              </label>
            </div>
          ) : (
            <p className="text-sm text-muted">Las capas aparecen aquí a medida que llegan.</p>
          )}
        </div>

        <aside
          aria-labelledby="productos-titulo"
          // As tall as the map and its legend, so neither column leaves the other a blank band.
          className="flex flex-col gap-4 lg:max-h-[660px] lg:overflow-y-auto lg:pr-2"
        >
          <h2 id="productos-titulo" className="text-base font-medium text-ink">
            Productos
          </h2>
          <ProductList query={query} activeLayer={active?.key ?? null} onSelectLayer={setChosenLayer} onDownloadTable={handleDownloadTable} />
        </aside>
      </div>

      {(terrain || cover) && (
        <section aria-label="Terreno y cobertura">
          <TerrainSection terrain={terrain} cover={cover} />
        </section>
      )}
      {(precip || temp || history) && (
        <section aria-label="Clima">
          <ClimateSection precip={precip} temp={temp} history={history} />
        </section>
      )}
      {(floods || scars || burns) && (
        <section aria-label="Eventos">
          <EventsSection floods={floods} scars={scars} burns={burns} />
        </section>
      )}
    </div>
  )
}
