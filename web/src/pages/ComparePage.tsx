import type L from 'leaflet'
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Legend } from '../components/results/Legend'
import { ResultMap } from '../components/results/ResultMap'
import { LinkButton } from '../components/ui/Button'
import { LoadingState } from '../components/ui/LoadingState'
import type { ProductResult } from '../domain/types'
import { useLiveQuery } from '../hooks/useLiveQuery'
import { isMockData } from '../services'
import { formatDate } from '../utils/dates'
import { formatKm2, formatQueryId } from '../utils/format'

type Shown = 'ndvi' | 'color_real'

const decimal = new Intl.NumberFormat('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const signed = new Intl.NumberFormat('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'always' })
const percent = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 })

/** Keeps two maps on the same view: moving or zooming one moves the other. */
function useSyncedMaps(a: L.Map | null, b: L.Map | null) {
  useEffect(() => {
    if (!a || !b) return
    let syncing = false
    const follow = (from: L.Map, to: L.Map) => () => {
      if (syncing) return
      syncing = true
      to.setView(from.getCenter(), from.getZoom(), { animate: false })
      syncing = false
    }
    const aMoves = follow(a, b)
    const bMoves = follow(b, a)
    a.on('move', aMoves)
    b.on('move', bMoves)
    return () => {
      a.off('move', aMoves)
      b.off('move', bMoves)
    }
  }, [a, b])
}

function Caption({ when, date, product }: { when: string; date: string; product: ProductResult }) {
  return (
    <p className="text-sm">
      <span className="font-medium text-ink">{when}</span>{' '}
      <span className="num text-muted">
        · captura del {formatDate(date)} · {product.source}
      </span>
    </p>
  )
}

/**
 * CU-05: the same area at two dates, side by side, moving together, under one
 * legend, so both scenes are read on the same scale (CP-09).
 */
export function ComparePage() {
  const { queryId = '' } = useParams()
  const query = useLiveQuery(queryId)
  const [shown, setShown] = useState<Shown>('ndvi')
  const [opacity, setOpacity] = useState(0.9)
  const [before, setBefore] = useState<L.Map | null>(null)
  const [after, setAfter] = useState<L.Map | null>(null)
  useSyncedMaps(before, after)

  if (query === undefined) return <LoadingState message="Cargando la comparación…" />

  const back = query ? (
    <LinkButton to={`/consultas/${query.id}`} variant="secondary">
      Volver a la consulta
    </LinkButton>
  ) : (
    <LinkButton to="/historial" variant="secondary">
      Ir al historial
    </LinkButton>
  )

  const product = query?.products.find((p) => p.product === (shown === 'ndvi' ? 'NDVI' : 'IMG'))
  const ndvi = query?.products.find((p) => p.product === 'NDVI')
  const change = ndvi?.data?.kind === 'comparacion_ndvi' ? ndvi.data : undefined

  let blocker: string | null = null
  if (!query) blocker = `No hay una consulta ${formatQueryId(queryId)} en tu cuenta.`
  else if (!query.request.compare) blocker = 'Esta consulta no pidió comparación. En Nueva consulta, marca "Comparar con otro período" junto a las imágenes.'
  else if (product?.status === 'pendiente') blocker = 'La comparación aparece cuando lleguen las imágenes de los dos períodos.'
  else if (!product?.comparison || !product.layers) blocker = product?.message ?? 'No hubo imágenes para comparar en estas fechas. No se cobró.'

  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      <title>{`Comparar períodos${query ? ` · ${formatQueryId(query.id)}` : ''} · GeoClick!`}</title>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-[22px] font-semibold text-ink">Comparar períodos</h1>
          {query && (
            <p className="num text-sm text-muted">
              Consulta {formatQueryId(query.id)} · {formatKm2(query.request.areaKm2)}
            </p>
          )}
        </div>
        {back}
      </div>

      {blocker || !query || !product?.comparison || !product.layers ? (
        <p className="max-w-2xl rounded-md border border-dashed border-control px-4 py-5 text-sm text-ink">{blocker}</p>
      ) : (
        <>
          {change && (
            <p className="max-w-3xl text-base text-ink" role="status">
              En tierra, el NDVI medio pasó de <span className="num">{decimal.format(change.before.mean)}</span> a{' '}
              <span className="num">{decimal.format(change.after.mean)}</span> ({signed.format(change.after.mean - change.before.mean)}).{' '}
              <span className="num">{formatKm2(change.lossKm2)}</span> ({percent.format((change.lossKm2 / change.areaKm2) * 100)} %) perdieron vegetación y{' '}
              <span className="num">{formatKm2(change.gainKm2)}</span> la ganaron (cambio de NDVI mayor a 0,1).
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4">
            <fieldset className="inline-grid grid-cols-2 rounded-md bg-raised p-0.5">
              <legend className="sr-only">Capa a comparar</legend>
              {(
                [
                  ['ndvi', 'NDVI'],
                  ['color_real', 'Color real'],
                ] as const
              ).map(([value, label]) => (
                <label
                  key={value}
                  className={`flex h-8 cursor-pointer items-center justify-center rounded-[5px] px-4 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
                    shown === value ? 'bg-surface font-medium text-ink shadow-[0_0_0_1px_var(--color-line)]' : 'text-muted'
                  }`}
                >
                  <input type="radio" name="capa-comparar" value={value} checked={shown === value} onChange={() => setShown(value)} className="sr-only" />
                  {label}
                </label>
              ))}
            </fieldset>
            <label className="flex w-44 flex-col gap-1.5 text-xs text-muted">
              Opacidad de las capas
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

          <div className="grid gap-4 lg:grid-cols-2">
            <figure className="flex flex-col gap-2">
              <figcaption>
                <Caption when="Antes" date={product.comparison.dataDate} product={product} />
              </figcaption>
              <div className="relative h-[300px] overflow-hidden rounded-lg border border-line sm:h-[440px]">
                <ResultMap area={query.area} layer={product.comparison.layers[0]} opacity={opacity} onReady={setBefore} />
              </div>
            </figure>
            <figure className="flex flex-col gap-2">
              <figcaption>
                <Caption when="Después" date={product.dataDate!} product={product} />
              </figcaption>
              <div className="relative h-[300px] overflow-hidden rounded-lg border border-line sm:h-[440px]">
                <ResultMap area={query.area} layer={product.layers[0]} opacity={opacity} onReady={setAfter} />
              </div>
            </figure>
          </div>

          <div className="max-w-xl">
            {/* One legend for both maps: the same scale is what makes them comparable (CP-09). */}
            <Legend layer={product.layers[0]} product={product} showMeta={false} />
            {shown === 'color_real' && isMockData && (
              <p className="mt-2 text-xs text-muted">
                Con datos de ejemplo ambas imágenes son la misma de Esri; el producto real usa la escena Sentinel-2 de cada fecha.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  )
}
