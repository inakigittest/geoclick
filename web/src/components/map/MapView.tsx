import './leafletGlobal'
import '@geoman-io/leaflet-geoman-free'
import '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css'
import L from 'leaflet'
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { MapContainer, useMap } from 'react-leaflet'
import type { AreaGeometryType, GeographicArea, GeographicCoordinates, NamedLocation } from '../../types/geography'
import { BaseLayers } from './BaseLayers'

const DEFAULT_CENTER: [number, number] = [-33.4489, -70.6693]
const DEFAULT_ZOOM = 12

/** Data hue for a valid area, negative hue for one that cannot be queried. */
const AREA_COLOR = '#1f7d72'
const AREA_INVALID_COLOR = '#c4242a'

export type DrawShape = Extract<AreaGeometryType, 'polygon' | 'rectangle'>

function verticesOf(layer: L.Polygon): GeographicCoordinates[] {
  const ring = layer.getLatLngs()[0] as L.LatLng[]
  return ring.map(({ lat, lng }) => ({ lat, lng }))
}

/** Keeps the latest callback without re-running the effects that use it. */
function useLatest<T>(value: T) {
  const ref = useRef(value)
  useEffect(() => {
    ref.current = value
  })
  return ref
}

interface DrawControllerProps {
  shape: DrawShape | null
  onDrawn: (shape: DrawShape, vertices: GeographicCoordinates[]) => void
  onCancel: () => void
}

/** Geoman's draw mode, driven by the page's own buttons instead of its toolbar. */
function DrawController({ shape, onDrawn, onCancel }: DrawControllerProps) {
  const map = useMap()
  const onDrawnRef = useLatest(onDrawn)
  const onCancelRef = useLatest(onCancel)

  useEffect(() => {
    map.pm.setLang('es')
  }, [map])

  useEffect(() => {
    if (!shape) return
    const style = { color: AREA_COLOR, weight: 2, fillColor: AREA_COLOR, fillOpacity: 0.12 }
    map.pm.enableDraw(shape === 'polygon' ? 'Polygon' : 'Rectangle', {
      snappable: false,
      allowSelfIntersection: false,
      templineStyle: style,
      hintlineStyle: { ...style, dashArray: '5 5' },
      pathOptions: style,
    })

    // The drawn layer is handed over as vertices and removed: AreaLayer draws the area.
    function handleCreate(event: { layer: L.Layer }) {
      const layer = event.layer as L.Polygon
      const vertices = verticesOf(layer)
      map.removeLayer(layer)
      onDrawnRef.current(shape!, vertices)
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onCancelRef.current()
    }

    map.on('pm:create', handleCreate)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      map.off('pm:create', handleCreate)
      document.removeEventListener('keydown', handleKeyDown)
      map.pm.disableDraw()
    }
  }, [map, shape, onDrawnRef, onCancelRef])

  return null
}

interface AreaLayerProps {
  area: GeographicArea | null
  invalid: boolean
  editable: boolean
  onEdited: (vertices: GeographicCoordinates[]) => void
}

/**
 * The area as a 2px line in the data hue over a 5px white halo, so it reads
 * on imagery and on streets alike. Its vertices can be dragged; Geoman owns
 * the layer while editing, so it is managed here rather than as JSX.
 */
/**
 * Geoman's vertex handles are unnamed buttons that only a pointer can drag.
 * The keyboard edits the area through the coordinates form (WCAG 2.5.7), so
 * the handles leave the tab order and the accessibility tree.
 */
function hideHandlesFromKeyboard(map: L.Map) {
  map.getContainer().querySelectorAll<HTMLElement>('.marker-icon').forEach((handle) => {
    handle.tabIndex = -1
    handle.removeAttribute('role')
    handle.setAttribute('aria-hidden', 'true')
  })
}

function AreaLayer({ area, invalid, editable, onEdited }: AreaLayerProps) {
  const map = useMap()
  const onEditedRef = useLatest(onEdited)

  useEffect(() => {
    if (!area) return
    const latLngs = area.vertices.map((v) => L.latLng(v.lat, v.lng))
    const color = invalid ? AREA_INVALID_COLOR : AREA_COLOR
    const halo = L.polygon(latLngs, { color: '#ffffff', weight: 5, fill: false, interactive: false, pmIgnore: true })
    const outline = L.polygon(latLngs, { color, weight: 2, fillColor: color, fillOpacity: 0.12 })
    halo.addTo(map)
    outline.addTo(map)

    if (editable) {
      outline.pm.enable({ allowSelfIntersection: false, snappable: false })
      outline.on('pm:markerdrag', () => halo.setLatLngs(outline.getLatLngs()))
      outline.on('pm:edit', () => onEditedRef.current(verticesOf(outline)))
      // Geoman rebuilds its handles on every edit.
      const hide = () => hideHandlesFromKeyboard(map)
      hide()
      outline.on('pm:edit pm:vertexadded pm:vertexremoved', hide)
    }

    return () => {
      outline.pm.disable()
      map.removeLayer(outline)
      map.removeLayer(halo)
    }
  }, [map, area, invalid, editable, onEditedRef])

  return null
}

export interface MapViewHandle {
  flyTo: (coordinates: GeographicCoordinates, zoom?: number) => void
  fitToArea: (area: GeographicArea) => void
  /** A searched place: its whole extent, not just a point (step 8.1). */
  fitToPlace: (bounds: NamedLocation['bounds']) => void
}

interface MapViewProps {
  selectedArea: GeographicArea | null
  areaInvalid: boolean
  drawShape: DrawShape | null
  onAreaDrawn: (shape: DrawShape, vertices: GeographicCoordinates[]) => void
  onAreaEdited: (vertices: GeographicCoordinates[]) => void
  onDrawCancel: () => void
}

export const MapView = forwardRef<MapViewHandle, MapViewProps>(function MapView(
  { selectedArea, areaInvalid, drawShape, onAreaDrawn, onAreaEdited, onDrawCancel },
  ref,
) {
  const mapRef = useRef<L.Map | null>(null)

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
    flyTo(coordinates, zoom = 13) {
      mapRef.current?.flyTo([coordinates.lat, coordinates.lng], zoom)
    },
    fitToArea(area) {
      const bounds = L.latLngBounds(area.vertices.map((v) => [v.lat, v.lng]))
      mapRef.current?.fitBounds(bounds, { padding: [40, 40] })
    },
    fitToPlace({ south, west, north, east }) {
      // A small commune or a lagoon would zoom in past the imagery; 15 still shows its surroundings.
      mapRef.current?.flyToBounds([[south, west], [north, east]], { padding: [24, 24], maxZoom: 15 })
    },
  }))

  return (
    <MapContainer
      ref={mapRef}
      center={DEFAULT_CENTER}
      zoom={DEFAULT_ZOOM}
      scrollWheelZoom
      className="absolute inset-0"
    >
      <BaseLayers />
      <DrawController shape={drawShape} onDrawn={onAreaDrawn} onCancel={onDrawCancel} />
      <AreaLayer area={selectedArea} invalid={areaInvalid} editable={drawShape === null} onEdited={onAreaEdited} />
    </MapContainer>
  )
})
