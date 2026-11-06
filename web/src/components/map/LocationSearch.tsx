import { Search } from 'iconoir-react'
import { useEffect, useId, useState } from 'react'
import { searchLocationsByName } from '../../services/geocodingService'
import type { NamedLocation } from '../../types/geography'

interface LocationSearchProps {
  onSelect: (location: NamedLocation) => void
}

/**
 * Search over Chile's regions, provinces, communes and water bodies, as an ARIA combobox: arrows move through the
 * results, Enter picks one, Escape closes the list (WCAG 2.1.1).
 */
export function LocationSearch({ onSelect }: LocationSearchProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<NamedLocation[]>([])
  const [isOpen, setIsOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const listId = useId()
  const optionId = (index: number) => `${listId}-${index}`

  useEffect(() => {
    let cancelled = false
    searchLocationsByName(query).then((places) => {
      if (cancelled) return
      setResults(places)
      setActive(places.length ? 0 : -1)
    })
    return () => {
      cancelled = true
    }
  }, [query])

  function choose(place: NamedLocation) {
    onSelect(place)
    setQuery(place.name)
    setIsOpen(false)
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setIsOpen(true)
      if (results.length) setActive((i) => (i + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
    } else if (event.key === 'Enter' && isOpen && results[active]) {
      event.preventDefault()
      choose(results[active])
    } else if (event.key === 'Escape') {
      if (isOpen) setIsOpen(false)
      else setQuery('')
    }
  }

  const searching = query.trim().length >= 2
  const showList = isOpen && searching

  return (
    <div className="relative w-full sm:max-w-sm">
      <Search width={16} height={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
      <input
        type="text"
        role="combobox"
        aria-label="Buscar región, comuna o lago"
        aria-autocomplete="list"
        aria-expanded={showList && results.length > 0}
        aria-controls={listId}
        aria-activedescendant={showList && active >= 0 ? optionId(active) : undefined}
        autoComplete="off"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setIsOpen(true)
        }}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        onKeyDown={onKeyDown}
        placeholder="Buscar región, comuna o lago…"
        className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm text-ink placeholder:text-muted focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
      />
      <ul
        id={listId}
        role="listbox"
        aria-label="Lugares encontrados"
        hidden={!showList || results.length === 0}
        className="absolute z-[1000] mt-1 max-h-80 w-full overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg"
      >
        {results.map((place, index) => (
          <li
            key={`${place.kind}-${place.name}-${place.context}`}
            id={optionId(index)}
            role="option"
            aria-selected={index === active}
            // mousedown, not click: the input's blur would close the list before the click lands.
            onMouseDown={(event) => {
              event.preventDefault()
              choose(place)
            }}
            onMouseEnter={() => setActive(index)}
            className={`cursor-pointer px-3 py-2 text-sm ${index === active ? 'bg-slate-100' : ''}`}
          >
            <span className="block font-medium text-ink">{place.name}</span>
            <span className="block text-xs text-muted">{place.context}</span>
          </li>
        ))}
      </ul>
      <p className="sr-only" aria-live="polite">
        {showList ? (results.length ? `${results.length} lugares encontrados` : `Sin lugares para «${query.trim()}»`) : ''}
      </p>
      {showList && results.length === 0 && (
        <p className="absolute z-[1000] mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-muted shadow-lg">
          Sin lugares para «{query.trim()}». Prueba con una región, provincia, comuna o lago.
        </p>
      )}
    </div>
  )
}
