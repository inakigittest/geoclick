import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CoordinateBoundsForm } from '../components/map/CoordinateBoundsForm'
import { LocationSearch } from '../components/map/LocationSearch'
import { MapControls } from '../components/map/MapControls'
import { MapSidebar } from '../components/map/MapSidebar'
import { MapView, type MapViewHandle } from '../components/map/MapView'
import { useSelectedArea } from '../hooks/useSelectedArea'
import type { GeographicArea, NamedLocation } from '../types/geography'

export function ExplorerPage() {
  const navigate = useNavigate()
  const { selectedArea, setSelectedArea } = useSelectedArea()
  const [drawMode, setDrawMode] = useState(false)
  const [coordinateMode, setCoordinateMode] = useState(false)
  const mapRef = useRef<MapViewHandle>(null)

  function handleLocationSelect(location: NamedLocation) {
    mapRef.current?.flyTo(location.coordinates)
  }

  function handleLocate() {
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition((position) => {
      mapRef.current?.flyTo(
        { lat: position.coords.latitude, lng: position.coords.longitude },
        16,
      )
    })
  }

  function handleAreaChange(area: GeographicArea) {
    setSelectedArea(area)
    setDrawMode(false)
  }

  function handleCoordinateSubmit(area: GeographicArea) {
    setSelectedArea(area)
    setCoordinateMode(false)
    mapRef.current?.fitToArea(area)
  }

  function handleAnalyze() {
    if (!selectedArea) return
    navigate('/results')
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-col gap-3 border-b border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <LocationSearch onSelect={handleLocationSelect} />
        <MapControls
          drawMode={drawMode}
          onToggleDraw={() => {
            setDrawMode((prev) => !prev)
            setCoordinateMode(false)
          }}
          coordinateMode={coordinateMode}
          onToggleCoordinates={() => {
            setCoordinateMode((prev) => !prev)
            setDrawMode(false)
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
            onAreaChange={handleAreaChange}
            drawMode={drawMode}
          />
        </div>
        <MapSidebar selectedArea={selectedArea} onAnalyze={handleAnalyze} />
      </div>
    </div>
  )
}
