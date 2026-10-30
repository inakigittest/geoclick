import { Search } from 'iconoir-react'
import { useEffect, useState } from 'react'
import { searchLocationsByName } from '../../services/geocodingService'
import type { NamedLocation } from '../../types/geography'

interface LocationSearchProps {
  onSelect: (location: NamedLocation) => void
}

export function LocationSearch({ onSelect }: LocationSearchProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<NamedLocation[]>([])
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    if (!query.trim()) {
      setResults([])
      return
    }
    let cancelled = false
    searchLocationsByName(query).then((locations) => {
      if (!cancelled) setResults(locations)
    })
    return () => {
      cancelled = true
    }
  }, [query])

  return (
    <div className="relative w-full max-w-xs">
      <Search width={16} height={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input
        type="text"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setIsOpen(true)
        }}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setTimeout(() => setIsOpen(false), 150)}
        placeholder="Buscar ciudad o región…"
        aria-label="Buscar ubicación"
        className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
      />
      {isOpen && results.length > 0 && (
        <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border border-slate-200 bg-white shadow-lg">
          {results.map((location) => (
            <li key={location.name}>
              <button
                type="button"
                className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50"
                onClick={() => {
                  onSelect(location)
                  setQuery(location.name)
                  setIsOpen(false)
                }}
              >
                <span className="font-medium text-slate-800">{location.name}</span>
                <span className="ml-1 text-slate-500">{location.region}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
