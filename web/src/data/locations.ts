import type { NamedLocation } from '../types/geography'

/**
 * Small fixed gazetteer used to power the location search in the explorer
 * page. This stands in for a future geocoding endpoint on the FastAPI
 * backend — it is local data, not a call to any external service.
 */
export const MOCK_LOCATIONS: NamedLocation[] = [
  { name: 'Santiago', region: 'Región Metropolitana', coordinates: { lat: -33.4489, lng: -70.6693 } },
  { name: 'Valparaíso', region: 'Región de Valparaíso', coordinates: { lat: -33.0472, lng: -71.6127 } },
  { name: 'Concepción', region: 'Región del Biobío', coordinates: { lat: -36.8201, lng: -73.0444 } },
  { name: 'La Serena', region: 'Región de Coquimbo', coordinates: { lat: -29.9027, lng: -71.2519 } },
  { name: 'Temuco', region: 'Región de La Araucanía', coordinates: { lat: -38.7359, lng: -72.5904 } },
  { name: 'Puerto Montt', region: 'Región de Los Lagos', coordinates: { lat: -41.4693, lng: -72.9424 } },
  { name: 'Antofagasta', region: 'Región de Antofagasta', coordinates: { lat: -23.6509, lng: -70.3975 } },
  { name: 'Rancagua', region: "Región de O'Higgins", coordinates: { lat: -34.1708, lng: -70.7444 } },
  { name: 'Chillán', region: 'Región de Ñuble', coordinates: { lat: -36.6067, lng: -72.1034 } },
  { name: 'Punta Arenas', region: 'Región de Magallanes', coordinates: { lat: -53.1638, lng: -70.9171 } },
]

export function searchLocations(query: string): NamedLocation[] {
  const normalized = query.trim().toLowerCase()
  if (!normalized) return []
  return MOCK_LOCATIONS.filter((location) =>
    location.name.toLowerCase().includes(normalized),
  ).slice(0, 6)
}
