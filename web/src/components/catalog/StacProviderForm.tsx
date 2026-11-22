import { useState, type FormEvent } from 'react'
import type { Provider, StacProbe } from '../../domain/types'
import { useSession } from '../../hooks/useSession'
import { RequestRejectedError } from '../../services/contracts'
import { formatDate } from '../../utils/dates'
import { formatInteger } from '../../utils/format'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'

const EARTH_SEARCH = { name: 'Earth Search', url: 'https://earth-search.aws.element84.com/v1', collection: 'sentinel-2-c1-l2a' }
const seconds = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 })

interface StacProviderFormProps {
  /** Called with the stored provider and whether to make it the backup of the image and NDVI. */
  onAdded: (provider: Provider, useAsBackup: boolean) => Promise<void>
}

/**
 * Step 9.3: adds a STAC catalog with Sentinel-2 L2A as a backup provider. It is tried first, from the server, the
 * way the worker will use it; it can only be stored once the trial with these same values passed.
 */
export function StacProviderForm({ onAdded }: StacProviderFormProps) {
  const { backend } = useSession()
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [collection, setCollection] = useState('')
  const [useAsBackup, setUseAsBackup] = useState(true)
  const [busy, setBusy] = useState<'probar' | 'guardar' | null>(null)
  // The trial and the values it was made with: changing a field asks for a new one.
  const [trial, setTrial] = useState<{ url: string; collection: string; result: StacProbe } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const current = trial && trial.url === url.trim() && trial.collection === collection.trim() ? trial.result : null
  const canSave = current?.ok === true && name.trim().length >= 2 && busy === null

  async function tryIt() {
    setBusy('probar')
    setError(null)
    try {
      const result = await backend.catalog.testStacProvider({ url: url.trim(), collection: collection.trim() })
      setTrial({ url: url.trim(), collection: collection.trim(), result })
    } catch (failure) {
      setError(failure instanceof RequestRejectedError ? failure.message : 'No se pudo probar el catálogo. Intenta de nuevo.')
    } finally {
      setBusy(null)
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!canSave) return
    setBusy('guardar')
    setError(null)
    try {
      const provider = await backend.catalog.addStacProvider({ name: name.trim(), url: url.trim(), collection: collection.trim() })
      await onAdded(provider, useAsBackup)
      setName('')
      setUrl('')
      setCollection('')
      setTrial(null)
    } catch (failure) {
      setError(failure instanceof RequestRejectedError ? failure.message : 'No se pudo guardar el proveedor. Intenta de nuevo.')
    } finally {
      setBusy(null)
    }
  }

  function fillEarthSearch() {
    setName(EARTH_SEARCH.name)
    setUrl(EARTH_SEARCH.url)
    setCollection(EARTH_SEARCH.collection)
  }

  return (
    <form onSubmit={save} aria-labelledby="stac-titulo" className="flex flex-col gap-4 rounded-lg border border-line p-5">
      <div className="flex flex-col gap-1">
        <h3 id="stac-titulo" className="text-sm font-medium text-ink">
          Agregar un catálogo STAC de respaldo
        </h3>
        <p className="text-[13px] text-muted">
          Un catálogo STAC con Sentinel-2 L2A puede reemplazar a Planetary Computer en la imagen satelital y el NDVI cuando falla. Antes
          de guardarlo se prueba: que responda, que tenga escenas recientes sobre Santiago con las bandas que usa el worker y que sus
          archivos se lean sin clave.
        </p>
        <button
          type="button"
          onClick={fillEarthSearch}
          className="self-start text-[13px] text-ink underline decoration-control underline-offset-4 hover:decoration-ink"
        >
          Completar con Earth Search de AWS (gratis, sin clave)
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_minmax(0,14rem)]">
        <Field label="Nombre" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Earth Search" autoComplete="off" />
        <Field
          label="Dirección del catálogo"
          type="url"
          inputMode="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          maxLength={300}
          placeholder="https://…/v1"
          autoComplete="off"
          spellCheck={false}
        />
        <Field
          label="Colección"
          value={collection}
          onChange={(e) => setCollection(e.target.value)}
          maxLength={100}
          placeholder="sentinel-2-c1-l2a"
          autoComplete="off"
          spellCheck={false}
        />
      </div>

      {/* One live region, always present, so the trial's answer is read out; it takes space only when it has one. */}
      <div className="flex flex-col">
        <div aria-live="polite" className={error || current ? 'mb-4' : undefined}>
          {error ? (
            <p className="rounded-md bg-pill-negative-bg px-3 py-2 text-sm text-pill-negative-ink">{error}</p>
          ) : current?.ok === false ? (
            <p className="rounded-md bg-pill-negative-bg px-3 py-2 text-sm text-pill-negative-ink">No sirve de respaldo: {current.problem}</p>
          ) : current?.ok ? (
            <div className="flex flex-col gap-1 rounded-md bg-pill-positive-bg px-3 py-2 text-sm text-pill-positive-ink">
              <p>
                Sirve de respaldo. Respondió en {seconds.format(current.ms / 1000)} s con {formatInteger(current.scenes)}{' '}
                {current.scenes === 1 ? 'escena reciente' : 'escenas recientes'} sobre Santiago; la última, del <span className="whitespace-nowrap">{formatDate(current.lastScene)}</span>.
              </p>
              <p className="break-words text-[13px]">
                Bandas: {Object.entries(current.bands).map(([band, asset]) => `${band} = ${asset}`).join(' · ')}. Archivos en {current.filesHost}.
              </p>
            </div>
          ) : null}
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={useAsBackup} onChange={(e) => setUseAsBackup(e.target.checked)} className="h-4 w-4 accent-accent" />
          Usarlo como respaldo de Imagen satelital y NDVI
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" onClick={tryIt} disabled={busy !== null || !url.trim() || !collection.trim()}>
          {busy === 'probar' ? 'Probando…' : 'Probar'}
        </Button>
        <Button type="submit" disabled={!canSave}>
          {busy === 'guardar' ? 'Guardando…' : 'Guardar proveedor'}
        </Button>
      </div>
      {!canSave && current?.ok && name.trim().length < 2 && <p className="text-[13px] text-muted">Ponle un nombre para guardarlo.</p>}
    </form>
  )
}
