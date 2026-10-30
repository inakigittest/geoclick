import './leafletGlobal'
import '@geoman-io/leaflet-geoman-free'
import '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css'
import L from 'leaflet'
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { LayerGroup, LayersControl, MapContainer, TileLayer, useMap } from 'react-leaflet'
import type { AreaGeometryType, GeographicArea, GeographicCoordinates } from '../../types/geography'

const DEFAULT_CENTER: [number, number] = [-33.4489, -70.6693]
const DEFAULT_ZOOM = 12

/** Data hue for a valid area, negative hue for one that cannot be queried. */
const AREA_COLOR = '#1f7d72'
const AREA_INVALID_COLOR = '#c4242a'

const ESRI_ATTRIBUTION = 'Tiles &copy; Esri'
const ESRI_IMAGERY_SOURCE =
  'Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community'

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
  }))

  return (
    <MapContainer
      ref={mapRef}
      center={DEFAULT_CENTER}
      zoom={DEFAULT_ZOOM}
      scrollWheelZoom
      className="absolute inset-0"
    >
      <LayersControl position="topright">
        <LayersControl.BaseLayer checked name="Satélite con nombres">
          <LayerGroup>
            <TileLayer
              attribution={`${ESRI_ATTRIBUTION} &mdash; ${ESRI_IMAGERY_SOURCE}`}
              url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
              maxZoom={19}
            />
            <TileLayer
              url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
              maxZoom={19}
            />
          </LayerGroup>
        </LayersControl.BaseLayer>
        <LayersControl.BaseLayer name="Calles">
          <TileLayer
            attribution={`${ESRI_ATTRIBUTION} &mdash; Source: Esri, DeLorme, NAVTEQ, USGS, Intermap, iPC, NRCAN, Esri Japan, METI, Esri China (Hong Kong), Esri (Thailand), TomTom`}
            url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"
            maxZoom={19}
          />
        </LayersControl.BaseLayer>
      </LayersControl>
      <DrawController shape={drawShape} onDrawn={onAreaDrawn} onCancel={onDrawCancel} />
      <AreaLayer area={selectedArea} invalid={areaInvalid} editable={drawShape === null} onEdited={onAreaEdited} />
    </MapContainer>
  )
})
