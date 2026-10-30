import { useState, type FormEvent } from 'react'
import { buildRectangleArea } from '../../utils/area'
import { Button } from '../ui/Button'
import type { GeographicArea } from '../../types/geography'

interface CoordinateBoundsFormProps {
  onSubmit: (area: GeographicArea) => void
  onCancel: () => void
}

export function CoordinateBoundsForm({ onSubmit, onCancel }: CoordinateBoundsFormProps) {
  const [north, setNorth] = useState('')
  const [south, setSouth] = useState('')
  const [east, setEast] = useState('')
  const [west, setWest] = useState('')
  const [error, setError] = useState<string | null>(null)

  function handleSubmit(event: FormEvent) {
    event.preventDefault()

    const n = Number(north)
    const s = Number(south)
    const e = Number(east)
    const w = Number(west)

    if ([n, s, e, w].some((value) => Number.isNaN(value)) || [north, south, east, west].some((v) => v.trim() === '')) {
      setError('Ingresa un valor numérico en los cuatro campos.')
      return
    }
    if (Math.abs(n) > 90 || Math.abs(s) > 90) {
      setError('La latitud (norte/sur) debe estar entre -90 y 90.')
      return
    }
    if (Math.abs(e) > 180 || Math.abs(w) > 180) {
      setError('La longitud (este/oeste) debe estar entre -180 y 180.')
      return
    }
    if (n <= s) {
      setError('El límite norte debe ser mayor que el límite sur.')
      return
    }
    if (e <= w) {
      setError('El límite este debe ser mayor que el límite oeste.')
      return
    }

    setError(null)
    onSubmit(
      buildRectangleArea([
        { lat: n, lng: w },
        { lat: n, lng: e },
        { lat: s, lng: e },
        { lat: s, lng: w },
      ]),
    )
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 border-b border-slate-200 bg-white p-4 sm:flex-row sm:flex-wrap sm:items-end"
    >
      <CoordinateField label="Norte" value={north} onChange={setNorth} placeholder="-33.40" />
      <CoordinateField label="Sur" value={south} onChange={setSouth} placeholder="-33.46" />
      <CoordinateField label="Este" value={east} onChange={setEast} placeholder="-70.60" />
      <CoordinateField label="Oeste" value={west} onChange={setWest} placeholder="-70.70" />

      <div className="flex gap-2">
        <Button type="submit">Crear área</Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
      </div>

      {error && <p className="w-full text-sm text-sienna">{error}</p>}
    </form>
  )
}

interface CoordinateFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder: string
}

function CoordinateField({ label, value, onChange, placeholder }: CoordinateFieldProps) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium text-slate-700">{label}</span>
      <input
        type="number"
        step="any"
        inputMode="decimal"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="w-32 rounded-md border border-slate-300 px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
      />
    </label>
  )
}
