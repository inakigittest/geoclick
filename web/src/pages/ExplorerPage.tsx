import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CoordinateBoundsForm } from '../components/map/CoordinateBoundsForm'
import { LocationSearch } from '../components/map/LocationSearch'
import { MapControls } from '../components/map/MapControls'
import { MapSidebar } from '../components/map/MapSidebar'
import { MapView, type DrawShape, type MapViewHandle } from '../components/map/MapView'
import { validateArea } from '../domain/areaValidation'
import { useSelectedArea } from '../hooks/useSelectedArea'
import { useSession } from '../hooks/useSession'
import type { GeographicArea, GeographicCoordinates, NamedLocation } from '../types/geography'
import { buildArea, toGeoJsonPolygon } from '../utils/area'

export function ExplorerPage() {
  const navigate = useNavigate()
  const { profile } = useSession()
  const { selectedArea, setSelectedArea } = useSelectedArea()
  const [drawShape, setDrawShape] = useState<DrawShape | null>(null)
  const [coordinateMode, setCoordinateMode] = useState(false)
  const mapRef = useRef<MapViewHandle>(null)
  const userType = profile?.userType ?? 'normal'

  const check = useMemo(
    () => (selectedArea ? validateArea(toGeoJsonPolygon(selectedArea.vertices), userType) : null),
    [selectedArea, userType],
  )

  function handleLocationSelect(location: NamedLocation) {
    mapRef.current?.flyTo(location.coordinates)
  }

  function handleLocate() {
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition((position) => {
      mapRef.current?.flyTo({ lat: position.coords.latitude, lng: position.coords.longitude }, 14)
    })
  }

  function handleToggleDraw(shape: DrawShape) {
    setDrawShape((current) => (current === shape ? null : shape))
    setCoordinateMode(false)
  }

  function handleAreaDrawn(shape: DrawShape, vertices: GeographicCoordinates[]) {
    setSelectedArea(buildArea(shape, vertices))
    setDrawShape(null)
  }

  function handleAreaEdited(vertices: GeographicCoordinates[]) {
    // A dragged rectangle corner no longer has right angles.
    setSelectedArea(buildArea('polygon', vertices))
  }

  function handleCoordinateSubmit(area: GeographicArea) {
    setSelectedArea(area)
    setCoordinateMode(false)
    mapRef.current?.fitToArea(area)
  }

  function handleAnalyze() {
    if (!selectedArea) return
    navigate('/consultas/vista-previa')
  }

  return (
    <div className="flex flex-1 flex-col">
      <title>Nueva consulta · GeoClick!</title>
      <h1 className="px-4 pt-4 text-[22px] font-semibold text-ink">Nueva consulta</h1>
      <div className="flex flex-col gap-3 border-b border-line bg-surface p-4 xl:flex-row xl:items-center xl:justify-between">
        <LocationSearch onSelect={handleLocationSelect} />
        <MapControls
          drawShape={drawShape}
          onToggleDraw={handleToggleDraw}
          coordinateMode={coordinateMode}
          onToggleCoordinates={() => {
            setCoordinateMode((prev) => !prev)
            setDrawShape(null)
          }}
          onClear={() => setSelectedArea(null)}
          onLocate={handleLocate}
          hasArea={selectedArea !== null}
        />
      </div>

      {coordinateMode && (
        <CoordinateBoundsForm onSubmit={handleCoordinateSubmit} onCancel={() => setCoordinateMode(false)} />
      )}

      <div className="flex flex-1 flex-col overflow-hidden md:flex-row">
        <div className="relative min-h-[420px] flex-1 md:min-h-0">
          <MapView
            ref={mapRef}
            selectedArea={selectedArea}
            areaInvalid={check !== null && check.issues.length > 0}
            drawShape={drawShape}
            onAreaDrawn={handleAreaDrawn}
            onAreaEdited={handleAreaEdited}
            onDrawCancel={() => setDrawShape(null)}
          />
        </div>
        <MapSidebar
          selectedArea={selectedArea}
          check={check}
          userType={userType}
          drawing={drawShape !== null}
          onContinue={handleAnalyze}
        />
      </div>
    </div>
  )
}
