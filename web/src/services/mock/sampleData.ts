import type { Polygon } from 'geojson'
import { SLOPE_BREAKS_DEG } from '../../domain/legends'
import type { ClimateHistoryData, CoverData, FloodData, IsoDate, MonthlySeries, NdviChangeData, SeasonData, TerrainData } from '../../domain/types'

/**
 * Sample results for any area, generated in the browser so every screen can be
 * built before the processing exists (objective 4). They are not real data: all
 * layers come from one synthetic terrain, so the tables add up and the layers
 * agree with each other, and every one of them is labelled as an example.
 */

// --- Deterministic noise --------------------------------------------------

function hash(ix: number, iy: number, seed: number): number {
  let h = (ix * 374761393 + iy * 668265263 + seed * 2246822519) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const top = hash(ix, iy, seed) + (hash(ix + 1, iy, seed) - hash(ix, iy, seed)) * sx
  const bottom = hash(ix, iy + 1, seed) + (hash(ix + 1, iy + 1, seed) - hash(ix, iy + 1, seed)) * sx
  return top + (bottom - top) * sy
}

/** Fractal noise in 0–1. */
function fbm(x: number, y: number, seed: number, octaves = 4): number {
  let sum = 0
  let amplitude = 0.5
  let norm = 0
  for (let o = 0; o < octaves; o++) {
    sum += amplitude * valueNoise(x * 2 ** o, y * 2 ** o, seed + o * 101)
    norm += amplitude
    amplitude /= 2
  }
  return sum / norm
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

function quantile(sorted: Float32Array | number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))]
}

// --- The terrain grid -------------------------------------------------------

export interface SampleGrid {
  width: number
  height: number
  west: number
  south: number
  east: number
  north: number
  centerLat: number
  centerLng: number
  pixelKm2: number
  seed: number
  inside: Uint8Array
  elevation: Float32Array
  slope: Float32Array
  ndvi: Float32Array
  cover: Uint8Array
  flood: Uint8Array
  scars: Uint8Array
  burns: Uint8Array
}

function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Rasterises land (1) and sea (0) for the grid's box; absent outside a browser. */
export type LandMaskFn = (box: { west: number; south: number; east: number; north: number }, width: number, height: number) => Uint8Array | null

/** Distance in pixels from every land pixel to the nearest sea pixel (two-pass chamfer). */
function distanceToSea(land: Uint8Array, width: number, height: number): Float32Array {
  const far = width + height
  const d = Float32Array.from(land, (v) => (v ? far : 0))
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= width || j >= height ? far : d[j * width + i])
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const k = j * width + i
      if (d[k]) d[k] = Math.min(d[k], at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + 1.4, at(i + 1, j - 1) + 1.4)
    }
  for (let j = height - 1; j >= 0; j--)
    for (let i = width - 1; i >= 0; i--) {
      const k = j * width + i
      if (d[k]) d[k] = Math.min(d[k], at(i + 1, j) + 1, at(i, j + 1) + 1, at(i + 1, j + 1) + 1.4, at(i - 1, j + 1) + 1.4)
    }
  return d
}

export function buildSampleGrid(area: Polygon, size = 160, landMask?: LandMaskFn): SampleGrid {
  const ring = area.coordinates[0]
  const lngs = ring.map(([lng]) => lng)
  const lats = ring.map(([, lat]) => lat)
  const west = Math.min(...lngs)
  const east = Math.max(...lngs)
  const south = Math.min(...lats)
  const north = Math.max(...lats)
  const centerLat = (south + north) / 2
  const centerLng = (west + east) / 2
  const kmPerLng = 111.32 * Math.cos((centerLat * Math.PI) / 180)
  const kmPerLat = 110.574
  const widthKm = (east - west) * kmPerLng
  const heightKm = (north - south) * kmPerLat
  const width = size
  const height = Math.max(16, Math.round((size * heightKm) / widthKm))
  const pxW = widthKm / width
  const pxH = heightKm / height
  const seed = Math.round(Math.abs(centerLat * 1000) + Math.abs(centerLng * 1000) * 7)
  const n = width * height

  const inside = new Uint8Array(n)
  const elevation = new Float32Array(n)
  const water = new Uint8Array(n)
  const land = landMask?.({ west, south, east, north }, width, height) ?? new Uint8Array(n).fill(1)
  const toSea = distanceToSea(land, width, height)
  const hasSea = land.includes(0)

  // Further east is closer to the Andes: higher ground and more relief.
  const andes = clamp01((centerLng + 73) / 3)
  const base = 20 + 1800 * andes ** 1.5
  const relief = 150 + 900 * andes

  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const k = j * width + i
      const lng = west + ((i + 0.5) / width) * (east - west)
      const lat = north - ((j + 0.5) / height) * (north - south)
      inside[k] = pointInRing(lng, lat, ring) ? 1 : 0
      // Noise in absolute km, so features keep their size whatever the area.
      const xk = lng * kmPerLng
      const yk = lat * kmPerLat
      if (!land[k]) {
        // The sea: water at sea level.
        water[k] = 1
        continue
      }
      // Broad hills plus fine relief (about 0.8 km across), rising from the coast.
      const ground = base + relief * (0.7 * fbm(xk / 5, yk / 5, seed) + 0.3 * fbm(xk / 0.8, yk / 0.8, seed + 3))
      const coast = hasSea ? clamp01((toSea[k] * pxW) / 2.5) ** 0.7 : 1
      elevation[k] = 2 + ground * coast
      water[k] = Math.abs(fbm(xk / 6, yk / 6, seed + 7) - 0.5) < 0.018 ? 1 : 0
    }
  }

  const slope = new Float32Array(n)
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const k = j * width + i
      const left = elevation[j * width + Math.max(0, i - 1)]
      const right = elevation[j * width + Math.min(width - 1, i + 1)]
      const up = elevation[Math.max(0, j - 1) * width + i]
      const down = elevation[Math.min(height - 1, j + 1) * width + i]
      const dzdx = (right - left) / (2 * pxW * 1000)
      const dzdy = (down - up) / (2 * pxH * 1000)
      slope[k] = (Math.atan(Math.hypot(dzdx, dzdy)) * 180) / Math.PI
    }
  }

  const wet = clamp01((-centerLat - 27) / 13)
  const ndvi = new Float32Array(n)
  const cover = new Uint8Array(n)
  const scars = new Uint8Array(n)
  const burns = new Uint8Array(n)
  const landElevation = Float32Array.from(elevation.filter((_, k) => land[k] && !water[k])).sort()
  const lowGround = landElevation.length ? quantile(landElevation, 0.12) : 0

  for (let k = 0; k < n; k++) {
    const i = k % width
    const j = Math.floor(k / width)
    const xk = (west + ((i + 0.5) / width) * (east - west)) * kmPerLng
    const yk = (north - ((j + 0.5) / height) * (north - south)) * kmPerLat
    const green = fbm(xk / 2, yk / 2, seed + 13)
    let v = -0.05 + wet * (0.55 + 0.35 * green) - 0.25 * clamp01(elevation[k] / 3500) - (slope[k] > 35 ? 0.15 : 0)
    if (water[k]) v = -0.35
    ndvi[k] = Math.max(-1, Math.min(1, v))

    if (water[k]) cover[k] = 80
    else if (elevation[k] > 3200) cover[k] = 70
    else if (fbm(xk / 3, yk / 3, seed + 29) > 0.86 && slope[k] < 4 && elevation[k] < lowGround * 1.5) cover[k] = 50
    else if (v > 0.62) cover[k] = 10
    else if (v > 0.45 && slope[k] < 8) cover[k] = 40
    else if (v > 0.32) cover[k] = 30
    else if (v > 0.15) cover[k] = 20
    else cover[k] = 60

    if (slope[k] > 6 && cover[k] !== 80 && cover[k] !== 50 && fbm(xk, yk, seed + 31) > 0.74) scars[k] = 1
    if ((cover[k] === 10 || cover[k] === 20 || cover[k] === 30) && fbm(xk / 1.5, yk / 1.5, seed + 37) > 0.8) burns[k] = 1
  }

  // Floodplain: low, flat ground within about 4 pixels of a river.
  const flood = new Uint8Array(n)
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const k = j * width + i
      if (water[k] || !land[k] || elevation[k] > lowGround || slope[k] > 5) continue
      let nearRiver = false
      for (let dj = -4; dj <= 4 && !nearRiver; dj++) {
        for (let di = -4; di <= 4 && !nearRiver; di++) {
          const jj = j + dj
          const ii = i + di
          const kk = jj * width + ii
          if (jj >= 0 && jj < height && ii >= 0 && ii < width && water[kk] && land[kk]) nearRiver = true
        }
      }
      if (nearRiver) {
        const repeat = fbm(i / 10, j / 10, seed + 41)
        flood[k] = 1 + (repeat > 0.55 ? 1 : 0) + (repeat > 0.72 ? 1 : 0)
      }
    }
  }

  return {
    width,
    height,
    west,
    south,
    east,
    north,
    centerLat,
    centerLng,
    pixelKm2: pxW * pxH,
    seed,
    inside,
    elevation,
    slope,
    ndvi,
    cover,
    flood,
    scars,
    burns,
  }
}

// --- Tables computed from the grid ------------------------------------------

function insideValues(grid: SampleGrid, values: Float32Array): Float32Array {
  const out: number[] = []
  for (let k = 0; k < values.length; k++) if (grid.inside[k]) out.push(values[k])
  return Float32Array.from(out).sort()
}

const round1 = (v: number) => Math.round(v * 10) / 10
const round2 = (v: number) => Math.round(v * 100) / 100

export function terrainData(grid: SampleGrid): TerrainData {
  const elevation = insideValues(grid, grid.elevation)
  const slope = insideValues(grid, grid.slope)
  const labels = ['0–5°', '5–15°', '15–25°', '25–35°', 'Más de 35°']
  const counts = [0, 0, 0, 0, 0]
  for (const s of slope) counts[SLOPE_BREAKS_DEG.filter((b) => s >= b).length]++
  return {
    kind: 'terreno',
    elevationM: {
      min: Math.round(elevation[0]),
      median: Math.round(quantile(elevation, 0.5)),
      max: Math.round(elevation[elevation.length - 1]),
    },
    slopeMedianDeg: round1(quantile(slope, 0.5)),
    slopeClasses: labels.map((label, i) => ({ label, km2: round2(counts[i] * grid.pixelKm2) })),
  }
}

export function coverData(grid: SampleGrid): CoverData {
  const counts = new Map<number, number>()
  for (let k = 0; k < grid.cover.length; k++) {
    if (grid.inside[k]) counts.set(grid.cover[k], (counts.get(grid.cover[k]) ?? 0) + 1)
  }
  return {
    kind: 'cobertura',
    classes: [...counts.entries()]
      .sort(([a], [b]) => a - b)
      .map(([code, count]) => ({ code, km2: round2(count * grid.pixelKm2) })),
  }
}

function countInside(grid: SampleGrid, values: Uint8Array): number {
  let count = 0
  for (let k = 0; k < values.length; k++) if (grid.inside[k] && values[k]) count++
  return count
}

function isoDate(year: number, month: number, day: number): IsoDate {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function floodData(grid: SampleGrid, dateFrom: IsoDate, dateTo: IsoDate, radarPasses: number): FloodData {
  const floodKm2 = countInside(grid, grid.flood) * grid.pixelKm2
  const fromYear = Number(dateFrom.slice(0, 4))
  const toYear = Number(dateTo.slice(0, 4))
  const eventCount = floodKm2 < 0.1 ? 0 : 1 + Math.floor(hash(1, 2, grid.seed) * 3)
  const events = Array.from({ length: eventCount }, (_, e) => {
    const year = fromYear + Math.floor(hash(e, 3, grid.seed) * (toYear - fromYear + 1))
    // Floods come with the winter rains, May to August.
    const date = isoDate(Math.min(year, toYear), 5 + Math.floor(hash(e, 4, grid.seed) * 4), 1 + Math.floor(hash(e, 5, grid.seed) * 28))
    return { date, km2: round2(floodKm2 * (0.35 + 0.6 * hash(e, 6, grid.seed))), heightAboveRiverM: round1(1 + 6 * hash(e, 7, grid.seed)) }
  })
    .filter((event) => event.date >= dateFrom && event.date <= dateTo)
    .sort((a, b) => b.km2 - a.km2)
  return { kind: 'inundaciones', radarPasses, events }
}

/** Hectares spread over the dry-season intervals the period contains. */
export function seasonData(grid: SampleGrid, values: Uint8Array, dateFrom: IsoDate, dateTo: IsoDate, salt: number): SeasonData {
  const totalHa = countInside(grid, values) * grid.pixelKm2 * 100
  const first = Number(dateFrom.slice(0, 4)) + (dateFrom.slice(5) > '03-31' ? 1 : 0)
  const last = Number(dateTo.slice(0, 4)) - (dateTo.slice(5) < '01-01' ? 1 : 0)
  const intervals: number[] = []
  for (let year = first; year < last; year++) intervals.push(year)
  const weights = intervals.map((year) => hash(year, salt, grid.seed) ** 3)
  const weightSum = weights.reduce((a, b) => a + b, 0) || 1
  return {
    kind: 'temporadas',
    seasons: intervals.map((year, i) => ({ from: year, to: year + 1, ha: round1((totalHa * weights[i]) / weightSum) })),
  }
}

// --- Climate ------------------------------------------------------------------

/** Annual rain grows from the Atacama to the south; temperature falls. */
function climateBaseline(lat: number) {
  const south = clamp01((-lat - 18) / 30)
  return { annualMm: Math.round(20 + 3250 * south ** 1.6), meanTempC: round1(19.5 - 9.5 * south) }
}

export function monthlySeries(grid: SampleGrid, dateFrom: IsoDate, dateTo: IsoDate, variable: 'precip' | 'temp'): MonthlySeries {
  const { annualMm, meanTempC } = climateBaseline(grid.centerLat)
  const months: { month: string; value: number }[] = []
  let year = Number(dateFrom.slice(0, 4))
  let month = Number(dateFrom.slice(5, 7))
  const lastKey = dateTo.slice(0, 7)
  while (true) {
    const key = `${year}-${String(month).padStart(2, '0')}`
    if (key > lastKey) break
    const noise = hash(year * 12 + month, variable === 'precip' ? 11 : 13, grid.seed)
    // Winter (June–July) is the wet, cold season.
    const season = Math.cos((2 * Math.PI * (month - 6.5)) / 12)
    const value =
      variable === 'precip'
        ? Math.round(((annualMm / 12) * (1 + 0.75 * season) * (0.4 + 1.2 * noise)) * 10) / 10
        : round1(meanTempC - 4.5 * season + (noise - 0.5) * 1.6)
    months.push({ month: key, value: Math.max(variable === 'precip' ? 0 : -30, value) })
    month += 1
    if (month > 12) {
      month = 1
      year += 1
    }
  }
  return { kind: 'serie_mensual', unit: variable === 'precip' ? 'mm' : '°C', months }
}

export function climateHistory(grid: SampleGrid): ClimateHistoryData {
  const { annualMm, meanTempC } = climateBaseline(grid.centerLat)
  const maxDailyMm = Math.round(annualMm * 0.04 + 8)
  // Gumbel fitted to the annual maxima (stats.gumbel_r in the notebook).
  const beta = maxDailyMm * 0.16
  const mu = maxDailyMm * 0.52
  const gumbel = (years: number) => Math.round(mu - beta * Math.log(-Math.log(1 - 1 / years)))
  const returnYears = Math.round(1 / (1 - Math.exp(-Math.exp(-(maxDailyMm - mu) / beta))))
  return {
    kind: 'clima_historico',
    normalAnnualMm: annualMm,
    annualTrendMmPerDecade: -Math.round(annualMm * 0.033),
    trendPValue: 0.03,
    maxDaily: { mm: maxDailyMm, date: '1990-04-08', returnYears },
    returnPeriods: [2, 5, 10, 25, 50, 100].map((years) => ({ years, mm: gumbel(years) })),
    meanTempC,
    tempTrendCPerDecade: 0.12,
    frostDaysPerYear: round1(Math.max(0, (-grid.centerLat - 30) * 0.3)),
  }
}

// --- Comparison of two scenes ----------------------------------------------

/**
 * NDVI of the earlier scene: greener where the later one shows a scar or a
 * burn, and in a few patches cleared since (as a forest harvest would be),
 * plus a slight seasonal drift, so the comparison shows changes that agree
 * with the event layers.
 */
export function earlierNdvi(grid: SampleGrid): Float32Array {
  const before = new Float32Array(grid.ndvi.length)
  for (let k = 0; k < before.length; k++) {
    const i = k % grid.width
    const j = Math.floor(k / grid.width)
    const drift = (fbm(i / 18, j / 18, grid.seed + 53) - 0.5) * 0.12
    const cleared = grid.cover[k] !== 50 && grid.ndvi[k] > 0.15 && fbm(i / 12, j / 12, grid.seed + 59) > 0.7 ? 0.3 : 0
    const lost = Math.max(cleared, 0.38 * grid.burns[k] + 0.28 * grid.scars[k])
    before[k] = grid.cover[k] === 80 ? grid.ndvi[k] : Math.max(-1, Math.min(1, grid.ndvi[k] + lost + drift))
  }
  return before
}

/** Mean NDVI of both scenes on land (water would dilute it) and the area that lost or gained more than 0.1. */
export function ndviChange(grid: SampleGrid, before: Float32Array, beforeDate: IsoDate, afterDate: IsoDate): NdviChangeData {
  let sumBefore = 0
  let sumAfter = 0
  let count = 0
  let loss = 0
  let gain = 0
  for (let k = 0; k < before.length; k++) {
    if (!grid.inside[k] || grid.cover[k] === 80) continue
    sumBefore += before[k]
    sumAfter += grid.ndvi[k]
    count++
    const delta = grid.ndvi[k] - before[k]
    if (delta < -0.1) loss++
    else if (delta > 0.1) gain++
  }
  return {
    kind: 'comparacion_ndvi',
    before: { date: beforeDate, mean: round2(sumBefore / count) },
    after: { date: afterDate, mean: round2(sumAfter / count) },
    lossKm2: round2(loss * grid.pixelKm2),
    gainKm2: round2(gain * grid.pixelKm2),
    areaKm2: round2(count * grid.pixelKm2),
  }
}
