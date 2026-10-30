import type { Polygon } from 'geojson'
import L from 'leaflet'
import { useEffect } from 'react'
import { ImageOverlay, MapContainer, Polygon as AreaPolygon, useMap } from 'react-leaflet'
import type { RasterLayer } from '../../domain/types'
import { BaseLayers } from '../map/BaseLayers'

const AREA_COLOR = '#1f7d72'

/** Fits the map to the area once per area; later pans and zooms belong to the person. */
function FitToArea({ positions }: { positions: [number, number][] }) {
  const map = useMap()
  const key = JSON.stringify(positions)
  useEffect(() => {
    map.fitBounds(L.latLngBounds(JSON.parse(key) as [number, number][]), { padding: [24, 24] })
  }, [map, key])
  return null
}

interface ResultMapProps {
  area: Polygon
  layer: RasterLayer | null
  opacity: number
  /** Hands over the Leaflet map, e.g. to keep two maps moving together. */
  onReady?: (map: L.Map) => void
}

/** The query's area with the chosen layer laid over it (PNG in EPSG:4326 and its bounds). */
export function ResultMap({ area, layer, opacity, onReady }: ResultMapProps) {
  const positions = area.coordinates[0].map(([lng, lat]) => [lat, lng] as [number, number])

  return (
    <MapContainer ref={onReady} center={positions[0]} zoom={12} scrollWheelZoom className="absolute inset-0">
      <BaseLayers />
      <FitToArea positions={positions} />
      {layer && <ImageOverlay key={layer.url} url={layer.url} bounds={layer.bounds} opacity={opacity} />}
      <AreaPolygon positions={positions} pathOptions={{ color: '#ffffff', weight: 5, fill: false, interactive: false }} />
      <AreaPolygon positions={positions} pathOptions={{ color: AREA_COLOR, weight: 2, fill: false, interactive: false }} />
    </MapContainer>
  )
}
