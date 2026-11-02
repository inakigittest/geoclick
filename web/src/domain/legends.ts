import type { LegendId } from './types'

/**
 * Fixed scales for every map in the app, so two periods compared side by side
 * read the same (CP-09). Colours: ColorBrewer BrBG (NDVI, colour-blind safe),
 * viridis (elevation), the official ESA WorldCover v200 palette (cover).
 */

export interface ContinuousLegend {
  kind: 'continuous'
  title: string
  unit: string
  stops: string[]
  /** Fixed domain; null when it follows the layer's data range. */
  domain: [number, number] | null
  ticks: number[] | null
}

export interface ClassLegend {
  kind: 'classes'
  title: string
  classes: { value: number; label: string; color: string }[]
}

export type Legend = ContinuousLegend | ClassLegend | { kind: 'none'; title: string }

const BRBG = ['#543005', '#8c510a', '#bf812d', '#dfc27d', '#f6e8c3', '#f5f5f5', '#c7eae5', '#80cdc1', '#35978f', '#01665e', '#003c30']
const VIRIDIS = ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725']

/** ESA WorldCover v200 classes and their official colours. */
export const COVER_CLASSES = [
  { value: 10, label: 'Bosque', color: '#006400' },
  { value: 20, label: 'Matorral', color: '#ffbb22' },
  { value: 30, label: 'Pastizal', color: '#ffff4c' },
  { value: 40, label: 'Cultivos', color: '#f096ff' },
  { value: 50, label: 'Urbano', color: '#fa0000' },
  { value: 60, label: 'Suelo desnudo', color: '#b4b4b4' },
  { value: 70, label: 'Nieve y hielo', color: '#f0f0f0' },
  { value: 80, label: 'Agua', color: '#0064c8' },
  { value: 90, label: 'Humedal', color: '#0096a0' },
  { value: 95, label: 'Manglar', color: '#00cf75' },
  { value: 100, label: 'Musgo y liquen', color: '#fae6a0' },
]

/** The notebook's slope classes (contexto §6.2). */
export const SLOPE_CLASSES = [
  { value: 0, label: '0–5°', color: '#fff7bc' },
  { value: 1, label: '5–15°', color: '#fec44f' },
  { value: 2, label: '15–25°', color: '#fe9929' },
  { value: 3, label: '25–35°', color: '#d95f0e' },
  { value: 4, label: 'Más de 35°', color: '#993404' },
]
export const SLOPE_BREAKS_DEG = [5, 15, 25, 35]

export const LEGENDS: Record<LegendId, Legend> = {
  ndvi: { kind: 'continuous', title: 'NDVI', unit: '', stops: BRBG, domain: [-1, 1], ticks: [-1, -0.5, 0, 0.5, 1] },
  elevacion: { kind: 'continuous', title: 'Elevación', unit: 'm', stops: VIRIDIS, domain: null, ticks: null },
  pendiente: { kind: 'classes', title: 'Pendiente', classes: SLOPE_CLASSES },
  cobertura: { kind: 'classes', title: 'Cobertura de suelo', classes: COVER_CLASSES },
  inundaciones: {
    kind: 'classes',
    title: 'Inundaciones por punto',
    classes: [
      { value: 1, label: '1 evento', color: '#9ecae1' },
      { value: 2, label: '2 eventos', color: '#4292c6' },
      { value: 3, label: '3 o más', color: '#08519c' },
    ],
  },
  hidrografia: {
    kind: 'classes',
    title: 'Cauces, quebradas y masas de agua',
    classes: [
      { value: 1, label: 'Ríos / esteros (JRC)', color: '#2a78d6' },
      { value: 2, label: 'Agua registrada alguna vez 1984–2021', color: '#1baf7a' },
      { value: 3, label: 'Red de drenaje (más oscuro = cuenca mayor)', color: '#6da7ec' },
      { value: 4, label: 'Mar', color: '#0d366b' },
    ],
  },
  cicatrices: { kind: 'classes', title: 'Cicatrices', classes: [{ value: 1, label: 'Aluvión o remoción', color: '#d95f0e' }] },
  quemas: { kind: 'classes', title: 'Quemas', classes: [{ value: 1, label: 'Área quemada', color: '#67000d' }] },
  color_real: { kind: 'none', title: 'Color real' },
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Colour at `t` (0–1) along evenly spaced stops. */
export function rampColor(stops: string[], t: number): [number, number, number] {
  const x = Math.min(1, Math.max(0, t)) * (stops.length - 1)
  const i = Math.min(stops.length - 2, Math.floor(x))
  const f = x - i
  const a = hexToRgb(stops[i])
  const b = hexToRgb(stops[i + 1])
  return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * f)) as [number, number, number]
}

/**
 * The legend of a layer, or a plain one for a layer this version of the app doesn't know: the site can update
 * while a page is open, and a newer worker's layer must show (without its colours) instead of breaking the page.
 */
export function legendFor(id: string, title: string): Legend {
  return (LEGENDS as Record<string, Legend | undefined>)[id] ?? { kind: 'none', title }
}

export function classColor(legend: ClassLegend, value: number): [number, number, number] | null {
  const match = legend.classes.find((entry) => entry.value === value)
  return match ? hexToRgb(match.color) : null
}

/** Round, even ticks for a data range: 0–184 m → 0, 50, 100, 150. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  const span = max - min || 1
  const magnitude = 10 ** Math.floor(Math.log10(span / count))
  const ticksFor = (step: number) => {
    const ticks: number[] = []
    for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) ticks.push(Math.round(v * 1e6) / 1e6)
    return ticks
  }
  // The round step (1, 2, 2.5 or 5 × 10ⁿ) whose tick count lands nearest `count`.
  const candidates = [0.1, 1, 10].flatMap((scale) => [1, 2, 2.5, 5].map((m) => m * magnitude * scale))
  return candidates
    .map(ticksFor)
    .reduce((best, ticks) => (Math.abs(ticks.length - count) < Math.abs(best.length - count) ? ticks : best))
}
