import { Compass, EditPencil, Gps, Trash } from 'iconoir-react'
import { Button } from '../ui/Button'

interface MapControlsProps {
  drawMode: boolean
  onToggleDraw: () => void
  coordinateMode: boolean
  onToggleCoordinates: () => void
  onClear: () => void
  onLocate: () => void
  hasArea: boolean
}

export function MapControls({
  drawMode,
  onToggleDraw,
  coordinateMode,
  onToggleCoordinates,
  onClear,
  onLocate,
  hasArea,
}: MapControlsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant={drawMode ? 'primary' : 'secondary'} onClick={onToggleDraw}>
        <EditPencil width={16} height={16} />
        {drawMode ? 'Dibujando…' : 'Dibujar área'}
      </Button>
      <Button variant={coordinateMode ? 'primary' : 'secondary'} onClick={onToggleCoordinates}>
        <Compass width={16} height={16} />
        Ingresar coordenadas
      </Button>
      <Button variant="secondary" onClick={onClear} disabled={!hasArea}>
        <Trash width={16} height={16} />
        Limpiar
      </Button>
      <Button variant="secondary" onClick={onLocate}>
        <Gps width={16} height={16} />
        Mi ubicación
      </Button>
    </div>
  )
}
