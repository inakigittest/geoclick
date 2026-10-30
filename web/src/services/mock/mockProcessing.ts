import { PRODUCTS } from '../../domain/products'
import { TASKS } from '../../domain/pricing'
import { settle } from '../../domain/settlement'
import type { MultiPolygon, Polygon } from 'geojson'
import type { IsoDate, ProductCode, ProductResult, Query, TaskId } from '../../domain/types'
import { formatDate, todayIso } from '../../utils/dates'
import { formatCredits, formatKm2 } from '../../utils/format'
import type { EventsApi, StorageApi } from '../contracts'
import {
  buildSampleGrid,
  climateHistory,
  coverData,
  earlierNdvi,
  ndviChange,
  floodData,
  monthlySeries,
  seasonData,
  terrainData,
  type SampleGrid,
} from './sampleData'
import { classMaskLayer, coverLayer, elevationLayer, ndviLayer, rasterizeLand, slopeLayer, trueColorLayer } from './sampleLayers'
import type { Ledger } from './mockPayments'
import { buildPdf, type PdfLine } from './samplePdf'

/** South of here the mock finds no clear Sentinel-2 scene, as Aysén's clouds often do. */
const CLOUDY_SOUTH_OF_LAT = -46

/** Milliseconds; the real targets are 15–30 s (quick) and up to 10 min (historical). */
export interface ProcessingTiming {
  start: number
  quick: number
  historical: number
  cached: number
}

const DEFAULT_TIMING: ProcessingTiming = { start: 500, quick: 1_400, historical: 4_000, cached: 300 }

function daysBefore(date: IsoDate, days: number): IsoDate {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - days)
  return d.toISOString().slice(0, 10)
}

function base(product: ProductCode, task: TaskId): Pick<ProductResult, 'product' | 'task' | 'source' | 'resolutionM'> {
  return { product, task, source: PRODUCTS[product].source, resolutionM: PRODUCTS[product].resolutionM }
}

/** What the worker would deliver for one task; null when no provider had data. */
function runTask(task: TaskId, grid: SampleGrid, query: Query, today: IsoDate): ProductResult[] | null {
  const { dateFrom, dateTo } = query.request
  // ERA5-Land reaches about six days before today.
  const climateEnd = dateTo < daysBefore(today, 6) ? dateTo : daysBefore(today, 6)

  switch (task) {
    case 'climateSeries':
      return [
        { ...base('TEMP', task), status: 'listo', dataDate: climateEnd, data: monthlySeries(grid, dateFrom, climateEnd, 'temp') },
        { ...base('PRECIP', task), status: 'listo', dataDate: climateEnd, data: monthlySeries(grid, dateFrom, climateEnd, 'precip') },
      ]
    case 'climateHistory':
      return [{ ...base('CLIMA_HIST', task), status: 'listo', dataDate: daysBefore(today, 6), data: climateHistory(grid) }]
    case 'terrain': {
      const terrain = terrainData(grid)
      const cover = coverData(grid)
      return [
        {
          ...base('DEM', task),
          status: 'listo',
          dataDate: '2021-04-22',
          data: terrain,
          layers: [elevationLayer(grid, terrain.elevationM.min, terrain.elevationM.max), slopeLayer(grid)],
        },
        {
          ...base('COB', task),
          status: 'listo',
          dataDate: '2021-12-31',
          data: cover,
          layers: [coverLayer(grid, cover.classes.map((c) => c.code))],
        },
      ]
    }
    case 'opticalRecent': {
      if (grid.centerLat < CLOUDY_SOUTH_OF_LAT) return null
      // The most recent clear scene, a few days before the end of the period.
      const sceneDate = daysBefore(dateTo, 2 + Math.floor((grid.seed % 97) / 10))
      const image: ProductResult = { ...base('IMG', task), status: 'listo', dataDate: sceneDate, layers: [trueColorLayer(grid)] }
      const ndvi: ProductResult = { ...base('NDVI', task), status: 'listo', dataDate: sceneDate, layers: [ndviLayer(grid)] }
      const compare = query.request.compare
      if (!compare) return [image, ndvi]

      // CU-05: the most recent clear scene of the earlier window, on the same scales.
      const earlierDate = daysBefore(compare.dateTo, 1 + Math.floor((grid.seed % 89) / 12))
      const before = earlierNdvi(grid)
      return [
        // The sample image has no dates, so both periods show the same Esri picture.
        { ...image, comparison: { dataDate: earlierDate, layers: [trueColorLayer(grid)] } },
        {
          ...ndvi,
          data: ndviChange(grid, before, earlierDate, sceneDate),
          comparison: { dataDate: earlierDate, layers: [ndviLayer(grid, before, 'ndvi_anterior')] },
        },
      ]
    }
    case 'radarHistory': {
      const passes = query.quote.lines.find((line) => line.task === task)?.estimatedScenes ?? 0
      return [
        {
          ...base('INUND', task),
          status: 'listo',
          dataDate: dateTo,
          data: floodData(grid, dateFrom, dateTo, passes),
          layers: [classMaskLayer(grid, grid.flood, 'inundaciones', 'Inundaciones por punto')],
        },
      ]
    }
    case 'opticalSeasons':
      return [
        {
          ...base('ALUV', task),
          status: 'listo',
          dataDate: dateTo,
          data: seasonData(grid, grid.scars, dateFrom, dateTo, 1),
          layers: [classMaskLayer(grid, grid.scars, 'cicatrices', 'Cicatrices de aluvión o remoción')],
        },
        {
          ...base('INCEN', task),
          status: 'listo',
          dataDate: dateTo,
          data: seasonData(grid, grid.burns, dateFrom, dateTo, 2),
          layers: [classMaskLayer(grid, grid.burns, 'quemas', 'Áreas quemadas')],
        },
      ]
  }
}

const NOT_AVAILABLE: Partial<Record<TaskId, string>> = {
  opticalRecent: 'Sin escenas Sentinel-2 despejadas (nubes bajo 30 %) en el período. No se cobró.',
}

function csv(rows: (string | number)[][]): string {
  return '﻿' + rows.map((row) => row.map((cell) => (/[",\n]/.test(String(cell)) ? `"${cell}"` : cell)).join(',')).join('\n')
}

function tableFor(result: ProductResult): { fileName: string; rows: (string | number)[][] } | null {
  const data = result.data
  if (!data) return null
  switch (data.kind) {
    case 'terreno':
      return {
        fileName: 'terreno_resumen.csv',
        rows: [
          ['indicador', 'valor', 'unidad'],
          ['elevacion_minima', data.elevationM.min, 'm'],
          ['elevacion_mediana', data.elevationM.median, 'm'],
          ['elevacion_maxima', data.elevationM.max, 'm'],
          ['pendiente_mediana', data.slopeMedianDeg, 'grados'],
          ...data.slopeClasses.map((c) => [`pendiente ${c.label}`, c.km2, 'km2']),
        ],
      }
    case 'cobertura':
      return { fileName: 'cobertura.csv', rows: [['clase', 'km2'], ...data.classes.map((c) => [c.code, c.km2])] }
    case 'serie_mensual':
      return {
        fileName: data.unit === 'mm' ? 'precipitacion_mensual.csv' : 'temperatura_mensual.csv',
        rows: [['mes', data.unit === 'mm' ? 'precipitacion_mm' : 'temperatura_media_c'], ...data.months.map((m) => [m.month, m.value])],
      }
    case 'clima_historico':
      return { fileName: 'periodos_retorno.csv', rows: [['periodo_retorno_anios', 'lluvia_diaria_mm'], ...data.returnPeriods.map((r) => [r.years, r.mm])] }
    case 'inundaciones':
      return {
        fileName: 'eventos_inundacion.csv',
        rows: [['fecha', 'km2', 'altura_sobre_rio_m'], ...data.events.map((e) => [e.date, e.km2, e.heightAboveRiverM])],
      }
    case 'comparacion_ndvi':
      return {
        fileName: 'comparacion_ndvi.csv',
        rows: [
          ['escena', 'fecha', 'ndvi_medio'],
          ['anterior', data.before.date, data.before.mean],
          ['posterior', data.after.date, data.after.mean],
          [],
          ['cambio', 'km2', ''],
          ['perdida_ndvi_mayor_0_1', data.lossKm2, ''],
          ['ganancia_ndvi_mayor_0_1', data.gainKm2, ''],
        ],
      }
    case 'temporadas':
      return {
        fileName: result.product === 'ALUV' ? 'cicatrices_por_temporada.csv' : 'quemas_por_temporada.csv',
        rows: [['temporada', 'ha'], ...data.seasons.map((s) => [`${s.from}-${s.to}`, s.ha])],
      }
  }
}

interface ProcessingOptions {
  timing?: Partial<ProcessingTiming>
}

interface StartOptions {
  /** The owner's movements, where the settlement records any refund. */
  ledger: Ledger
  /** Chilean land, so the sample terrain puts the sea where the coast really is. */
  land?: MultiPolygon | Polygon
}

/**
 * Stand-in for the queue, the workers and Realtime (P2, steps 7–9). Each task
 * finishes on its own timer and every change is pushed to subscribers; an
 * area already processed comes back from the cache at once, whoever asks.
 */
export function createMockProcessing({ timing: timingOverride }: ProcessingOptions = {}) {
  const timing = { ...DEFAULT_TIMING, ...timingOverride }
  const queries = new Map<string, Query>()
  const listeners = new Map<string, Set<(query: Query) => void>>()
  const cache = new Map<string, ProductResult[] | null>()
  const grids = new Map<string, SampleGrid>()
  const lands = new Map<string, MultiPolygon | Polygon>()
  const ledgers = new Map<string, Ledger>()
  /** Restored queries whose results are produced the first time they are opened. */
  const unopened = new Set<string>()

  function update(id: string, change: (query: Query) => Query) {
    const next = change(queries.get(id)!)
    queries.set(id, next)
    listeners.get(id)?.forEach((listener) => listener(next))
  }

  function gridFor(query: Query): SampleGrid {
    if (!grids.has(query.id)) {
      const land = lands.get(query.id)
      // The sea mask needs a canvas; without a browser the whole box counts as land.
      const mask = land && typeof document !== 'undefined' ? rasterizeLand(land) : undefined
      grids.set(query.id, buildSampleGrid(query.area, 160, mask))
    }
    return grids.get(query.id)!
  }

  function cacheKey(query: Query, task: TaskId): string {
    const area = JSON.stringify(query.area.coordinates[0].map(([lng, lat]) => [lng.toFixed(5), lat.toFixed(5)]))
    const timeless = task === 'terrain' || task === 'climateHistory'
    const compare = task === 'opticalRecent' && query.request.compare ? `|${query.request.compare.dateFrom}|${query.request.compare.dateTo}` : ''
    return `${task}|${area}|${timeless ? '' : `${query.request.dateFrom}|${query.request.dateTo}`}${compare}`
  }

  function finishTask(id: string, task: TaskId) {
    const query = queries.get(id)!
    const key = cacheKey(query, task)
    const cached = cache.has(key)
    const results = cached ? cache.get(key)! : runTask(task, gridFor(query), query, todayIso())
    if (!cached && results) cache.set(key, results)

    update(id, (current) => ({
      ...current,
      products: current.products.map((product) => {
        if (product.task !== task) return product
        if (!results) return { ...product, status: 'no_disponible', message: NOT_AVAILABLE[task] }
        const result = results.find((r) => r.product === product.product)!
        return { ...result, status: cached ? 'desde_cache' : 'listo' }
      }),
    }))

    if (queries.get(id)!.products.every((product) => product.status !== 'pendiente')) settleQuery(id)
  }

  function settleQuery(id: string) {
    const query = queries.get(id)!
    const failedTasks = [...new Set(query.products.filter((p) => p.status === 'no_disponible').map((p) => p.task))]
    const { chargedCredits, refundedCredits } = settle(query.quote, failedTasks)
    if (refundedCredits > 0) ledgers.get(id)!.record({ type: 'devolucion', credits: refundedCredits, queryId: id })
    const delivered = query.products.some((p) => p.status !== 'no_disponible')
    update(id, (current) => ({
      ...current,
      status: failedTasks.length === 0 ? 'completada' : delivered ? 'parcial' : 'fallida',
      chargedCredits,
      finishedAt: new Date().toISOString(),
    }))
  }

  function start(query: Query, { ledger, land }: StartOptions) {
    queries.set(query.id, query)
    ledgers.set(query.id, ledger)
    if (land) lands.set(query.id, land)
    setTimeout(() => update(query.id, (current) => ({ ...current, status: 'procesando' })), timing.start)
    const tasks = query.quote.lines.map((line) => line.task)
    let quickIndex = 0
    let historicalIndex = 0
    for (const task of tasks) {
      const delay = cache.has(cacheKey(query, task))
        ? timing.start + timing.cached
        : TASKS[task].group === 'rapida'
          ? timing.start + timing.quick * (1 + 0.4 * quickIndex++)
          : timing.start + timing.historical * (1 + 0.4 * historicalIndex++)
      setTimeout(() => finishTask(query.id, task), delay)
    }
  }

  /** A query that finished before this session: the sample accounts' history. */
  function restore(query: Query, { ledger }: StartOptions) {
    queries.set(query.id, query)
    ledgers.set(query.id, ledger)
    unopened.add(query.id)
  }

  /**
   * Produces a restored query's layers and tables, from the same synthetic
   * terrain as any other query; it needs a browser for the PNGs.
   */
  function materialize(id: string, land?: MultiPolygon | Polygon) {
    if (!unopened.has(id) || typeof document === 'undefined') return
    unopened.delete(id)
    if (land) lands.set(id, land)
    const query = queries.get(id)!
    const byTask = new Map<TaskId, ProductResult[] | null>()
    for (const { task } of query.quote.lines) {
      const results = runTask(task, gridFor(query), query, todayIso())
      byTask.set(task, results)
      if (results) cache.set(cacheKey(query, task), results)
    }
    queries.set(id, {
      ...query,
      products: query.products.map((product) => {
        const results = byTask.get(product.task)
        if (!results) return { ...product, status: 'no_disponible', message: NOT_AVAILABLE[product.task] }
        return { ...results.find((r) => r.product === product.product)!, status: 'listo' }
      }),
    })
  }

  /** The products a query will deliver, all `pendiente` until their task runs. */
  function initialProducts(tasks: TaskId[]): ProductResult[] {
    return tasks.flatMap((task) => TASKS[task].products.map((product) => ({ ...base(product, task), status: 'pendiente' as const })))
  }

  const events: EventsApi = {
    subscribeToQuery(id, onChange) {
      if (!listeners.has(id)) listeners.set(id, new Set())
      listeners.get(id)!.add(onChange)
      return () => listeners.get(id)?.delete(onChange)
    },
  }

  const storage: StorageApi = {
    async getReportUrl(queryId) {
      const query = queries.get(queryId)
      if (!query) throw new Error(`Consulta ${queryId} no existe`)
      return URL.createObjectURL(buildPdf(reportLines(query)))
    },
    async getTableUrl(queryId, product) {
      const result = queries.get(queryId)?.products.find((p) => p.product === product)
      const table = result && tableFor(result)
      if (!table) return null
      return { url: URL.createObjectURL(new Blob([csv(table.rows)], { type: 'text/csv;charset=utf-8' })), fileName: table.fileName }
    },
  }

  return {
    start,
    restore,
    materialize,
    initialProducts,
    getQuery: (id: string) => queries.get(id) ?? null,
    list: () => [...queries.values()],
    events,
    storage,
  }
}

const STATUS_WORDS: Record<ProductResult['status'], string> = {
  pendiente: 'pendiente',
  listo: 'entregado',
  desde_cache: 'entregado desde la caché',
  no_disponible: 'no disponible, no se cobró',
}

/** The sample report: area, products, sources and dates (CP-10), and the limits the report must state. */
function reportLines(query: Query): PdfLine[] {
  const ring = query.area.coordinates[0]
  const center = ring.slice(0, -1).reduce(([x, y], [lng, lat]) => [x + lng, y + lat], [0, 0]).map((v) => v / (ring.length - 1))
  const lines: PdfLine[] = [
    { text: 'GeoClick! — Evaluación preliminar del área', size: 16, bold: true },
    { text: 'Reporte de ejemplo: los datos se generaron en el navegador y no describen el área real.', size: 9, gap: 4 },
    { text: `Consulta ${query.id} · emitido el ${formatDate(todayIso())}`, gap: 14 },
    { text: `Área: ${formatKm2(query.request.areaKm2)} · centro ${center[1].toFixed(5)}, ${center[0].toFixed(5)}` },
    { text: `Período: del ${formatDate(query.request.dateFrom)} al ${formatDate(query.request.dateTo)}` },
    ...(query.request.compare
      ? [{ text: `Comparado con: del ${formatDate(query.request.compare.dateFrom)} al ${formatDate(query.request.compare.dateTo)}` }]
      : []),
    { text: 'Productos', size: 12, bold: true, gap: 14 },
  ]
  for (const product of query.products) {
    const date = product.dataDate ? ` · dato del ${formatDate(product.dataDate)}` : ''
    lines.push({ text: `${PRODUCTS[product.product].label}: ${STATUS_WORDS[product.status]}`, gap: 4 })
    lines.push({ text: `   Fuente: ${product.source ?? PRODUCTS[product.product].source}${date}`, size: 9 })
  }
  lines.push({ text: 'Créditos', size: 12, bold: true, gap: 14 })
  lines.push({ text: `Reservados ${formatCredits(query.reservedCredits)}; cobrados ${formatCredits(query.chargedCredits ?? query.reservedCredits)}.` })
  lines.push({ text: 'Limitaciones', size: 12, bold: true, gap: 14 })
  for (const limit of [
    'La nieve húmeda y el suelo saturado pueden parecer agua en el radar.',
    'Loteos, caminos o canteras pueden parecer cicatrices; la cosecha forestal puede parecer quema.',
    'El mar, los estuarios y las planicies de marea se excluyen.',
    'El reanálisis climático tiene celdas de 10 a 25 km.',
    'Los periodos de retorno con menos de 30 años de registro son extrapolaciones.',
  ]) {
    lines.push({ text: `· ${limit}`, size: 9, gap: 2 })
  }
  return lines
}
