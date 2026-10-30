import { classColor, LEGENDS, rampColor, SLOPE_BREAKS_DEG, type ClassLegend, type ContinuousLegend } from '../../domain/legends'
import type { MultiPolygon, Polygon } from 'geojson'
import type { LegendId, RasterLayer } from '../../domain/types'
import type { LandMaskFn, SampleGrid } from './sampleData'

type Rgb = [number, number, number]

/** Paints one value per pixel into a PNG data URL; pixels outside the area stay transparent. */
function paint(grid: SampleGrid, colorAt: (k: number) => Rgb | null): string {
  const canvas = document.createElement('canvas')
  canvas.width = grid.width
  canvas.height = grid.height
  const context = canvas.getContext('2d')!
  const image = context.createImageData(grid.width, grid.height)
  for (let k = 0; k < grid.inside.length; k++) {
    const rgb = grid.inside[k] ? colorAt(k) : null
    if (!rgb) continue
    image.data.set([...rgb, 255], k * 4)
  }
  context.putImageData(image, 0, 0)
  return canvas.toDataURL('image/png')
}

function layer(grid: SampleGrid, id: string, name: string, legend: LegendId, url: string, extra: Partial<RasterLayer> = {}): RasterLayer {
  return { id, name, url, legend, bounds: [[grid.south, grid.west], [grid.north, grid.east]], ...extra }
}

/** NDVI on the fixed −1…1 scale; `values` lets the earlier scene of a comparison use the same function. */
export function ndviLayer(grid: SampleGrid, values: Float32Array = grid.ndvi, id = 'ndvi'): RasterLayer {
  const legend = LEGENDS.ndvi as ContinuousLegend
  return layer(grid, id, 'NDVI', 'ndvi', paint(grid, (k) => rampColor(legend.stops, (values[k] + 1) / 2)))
}

export function elevationLayer(grid: SampleGrid, min: number, max: number): RasterLayer {
  const legend = LEGENDS.elevacion as ContinuousLegend
  const url = paint(grid, (k) => rampColor(legend.stops, (grid.elevation[k] - min) / (max - min || 1)))
  return layer(grid, 'elevacion', 'Elevación', 'elevacion', url, { range: [min, max] })
}

export function slopeLayer(grid: SampleGrid): RasterLayer {
  const legend = LEGENDS.pendiente as ClassLegend
  const url = paint(grid, (k) => classColor(legend, SLOPE_BREAKS_DEG.filter((b) => grid.slope[k] >= b).length))
  return layer(grid, 'pendiente', 'Pendiente', 'pendiente', url)
}

export function coverLayer(grid: SampleGrid, classes: number[]): RasterLayer {
  const legend = LEGENDS.cobertura as ClassLegend
  return layer(grid, 'cobertura', 'Cobertura de suelo', 'cobertura', paint(grid, (k) => classColor(legend, grid.cover[k])), { classes })
}

export function classMaskLayer(grid: SampleGrid, values: Uint8Array, id: LegendId, name: string): RasterLayer {
  const legend = LEGENDS[id] as ClassLegend
  return layer(grid, id, name, id, paint(grid, (k) => (values[k] ? classColor(legend, Math.min(3, values[k])) : null)))
}

/**
 * The sample true-colour image is Esri World Imagery cut to the area's box,
 * standing in for the Sentinel-2 scene the worker will deliver.
 */
export function trueColorLayer(grid: SampleGrid): RasterLayer {
  const params = new URLSearchParams({
    bbox: [grid.west, grid.south, grid.east, grid.north].join(','),
    bboxSR: '4326',
    imageSR: '4326',
    size: `${grid.width * 4},${grid.height * 4}`,
    format: 'png',
    f: 'image',
  })
  const url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?${params}`
  return layer(grid, 'color_real', 'Color real', 'color_real', url)
}

/** Paints the land polygons onto a canvas the grid's size and reads them back as a mask. */
export function rasterizeLand(land: MultiPolygon | Polygon): LandMaskFn {
  return ({ west, south, east, north }, width, height) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) return null
    const toX = (lng: number) => ((lng - west) / (east - west)) * width
    const toY = (lat: number) => ((north - lat) / (north - south)) * height
    const polygons = land.type === 'Polygon' ? [land.coordinates] : land.coordinates
    context.fillStyle = '#000'
    for (const rings of polygons) {
      const [outer] = rings
      const lngs = outer.map(([lng]) => lng)
      const lats = outer.map(([, lat]) => lat)
      // Skip polygons far from the box (most of Chile's 157).
      if (Math.max(...lngs) < west || Math.min(...lngs) > east || Math.max(...lats) < south || Math.min(...lats) > north) continue
      context.beginPath()
      for (const ring of rings) {
        ring.forEach(([lng, lat], i) => (i === 0 ? context.moveTo(toX(lng), toY(lat)) : context.lineTo(toX(lng), toY(lat))))
        context.closePath()
      }
      context.fill('evenodd')
    }
    const pixels = context.getImageData(0, 0, width, height).data
    const mask = new Uint8Array(width * height)
    for (let k = 0; k < mask.length; k++) mask[k] = pixels[k * 4 + 3] > 127 ? 1 : 0
    return mask
  }
}
