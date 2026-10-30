import { Compass, Gps, Square, Trash, Union } from 'iconoir-react'
import { Button } from '../ui/Button'
import type { DrawShape } from './MapView'

interface MapControlsProps {
  drawShape: DrawShape | null
  onToggleDraw: (shape: DrawShape) => void
  coordinateMode: boolean
  onToggleCoordinates: () => void
  onClear: () => void
  onLocate: () => void
  hasArea: boolean
}

export function MapControls({
  drawShape,
  onToggleDraw,
  coordinateMode,
  onToggleCoordinates,
  onClear,
  onLocate,
  hasArea,
}: MapControlsProps) {
  return (
    // One row on a phone, scrolled sideways, so the map starts high on the screen.
    <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&>button]:shrink-0">
      <Button
        variant={drawShape === 'polygon' ? 'primary' : 'secondary'}
        aria-pressed={drawShape === 'polygon'}
        onClick={() => onToggleDraw('polygon')}
      >
        <Union width={16} height={16} aria-hidden="true" />
        Polígono
      </Button>
      <Button
        variant={drawShape === 'rectangle' ? 'primary' : 'secondary'}
        aria-pressed={drawShape === 'rectangle'}
        onClick={() => onToggleDraw('rectangle')}
      >
        <Square width={16} height={16} aria-hidden="true" />
        Rectángulo
      </Button>
      <Button variant={coordinateMode ? 'primary' : 'secondary'} aria-pressed={coordinateMode} onClick={onToggleCoordinates}>
        <Compass width={16} height={16} aria-hidden="true" />
        Coordenadas
      </Button>
      <Button variant="secondary" onClick={onClear} disabled={!hasArea}>
        <Trash width={16} height={16} aria-hidden="true" />
        Limpiar
      </Button>
      <Button variant="secondary" onClick={onLocate}>
        <Gps width={16} height={16} aria-hidden="true" />
        Mi ubicación
      </Button>
    </div>
  )
}
