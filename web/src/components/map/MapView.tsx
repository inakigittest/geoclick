import L from 'leaflet'
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { MapContainer, Rectangle, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { buildRectangleArea } from '../../utils/area'
import type { GeographicArea, GeographicCoordinates } from '../../types/geography'

// Leaflet's default marker icon paths assume a specific asset layout that
// bundlers don't preserve; point them at the imported, hashed URLs instead.
delete (L.Icon.Default.prototype as { _getIconUrl?: unknown })._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
})

const DEFAULT_CENTER: [number, number] = [-33.4489, -70.6693]
const DEFAULT_ZOOM = 13
const MIN_DRAG_DEGREES = 0.0001
const AREA_COLOR = '#0f766e'

interface DrawControllerProps {
  active: boolean
  onDraftChange: (bounds: L.LatLngBounds | null) => void
  onComplete: (bounds: L.LatLngBounds) => void
}

function DrawController({ active, onDraftChange, onComplete }: DrawControllerProps) {
  const map = useMap()
  const startRef = useRef<L.LatLng | null>(null)

  useEffect(() => {
    if (active) {
      map.dragging.disable()
    } else {
      map.dragging.enable()
      startRef.current = null
    }
    return () => {
      map.dragging.enable()
    }
  }, [active, map])

  useMapEvents({
    mousedown(event) {
      if (!active) return
      startRef.current = event.latlng
      onDraftChange(L.latLngBounds(event.latlng, event.latlng))
    },
    mousemove(event) {
      if (!active || !startRef.current) return
      onDraftChange(L.latLngBounds(startRef.current, event.latlng))
    },
    mouseup(event) {
      if (!active || !startRef.current) return
      const bounds = L.latLngBounds(startRef.current, event.latlng)
      startRef.current = null
      onDraftChange(null)

      const spansEnoughArea =
        Math.abs(bounds.getNorth() - bounds.getSouth()) > MIN_DRAG_DEGREES &&
        Math.abs(bounds.getEast() - bounds.getWest()) > MIN_DRAG_DEGREES
      if (spansEnoughArea) onComplete(bounds)
    },
  })

  return null
}

function boundsToVertices(bounds: L.LatLngBounds): GeographicCoordinates[] {
  return [
    { lat: bounds.getNorth(), lng: bounds.getWest() },
    { lat: bounds.getNorth(), lng: bounds.getEast() },
    { lat: bounds.getSouth(), lng: bounds.getEast() },
    { lat: bounds.getSouth(), lng: bounds.getWest() },
  ]
}

export interface MapViewHandle {
  flyTo: (coordinates: GeographicCoordinates, zoom?: number) => void
  fitToArea: (area: GeographicArea) => void
}

interface MapViewProps {
  selectedArea: GeographicArea | null
  onAreaChange: (area: GeographicArea) => void
  drawMode: boolean
}

export const MapView = forwardRef<MapViewHandle, MapViewProps>(function MapView(
  { selectedArea, onAreaChange, drawMode },
  ref,
) {
  const mapRef = useRef<L.Map | null>(null)
  const [draftBounds, setDraftBounds] = useState<L.LatLngBounds | null>(null)

  // The map is placed inside a flex layout whose final size can settle
  // after Leaflet's own initial measurement (e.g. on first mobile paint
  // or when the sidebar reflows), which otherwise leaves tiles blank
  // until the window is manually resized.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const container = map.getContainer()
    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  useImperativeHandle(ref, () => ({
    flyTo(coordinates, zoom = 15) {
      mapRef.current?.flyTo([coordinates.lat, coordinates.lng], zoom)
    },
    fitToArea(area) {
      const bounds = L.latLngBounds(area.vertices.map((v) => [v.lat, v.lng]))
      mapRef.current?.fitBounds(bounds, { padding: [40, 40] })
    },
  }))

  function handleDrawComplete(bounds: L.LatLngBounds) {
    onAreaChange(buildRectangleArea(boundsToVertices(bounds)))
  }

  return (
    <MapContainer
      ref={mapRef}
      center={DEFAULT_CENTER}
      zoom={DEFAULT_ZOOM}
      scrollWheelZoom
      className={`absolute inset-0 ${drawMode ? 'cursor-crosshair' : ''}`}
    >
      <TileLayer
        attribution="Tiles &copy; Esri &mdash; Source: Esri, DeLorme, NAVTEQ, USGS, Intermap, iPC, NRCAN, Esri Japan, METI, Esri China (Hong Kong), Esri (Thailand), TomTom"
        url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"
        maxZoom={19}
      />
      <DrawController active={drawMode} onDraftChange={setDraftBounds} onComplete={handleDrawComplete} />
      {draftBounds && (
        <Rectangle bounds={draftBounds} pathOptions={{ color: AREA_COLOR, dashArray: '6', fillOpacity: 0.05 }} />
      )}
      {selectedArea && (
        <Rectangle
          bounds={L.latLngBounds(selectedArea.vertices.map((v) => [v.lat, v.lng]))}
          pathOptions={{ color: AREA_COLOR, weight: 2, fillOpacity: 0.15 }}
        />
      )}
    </MapContainer>
  )
})
