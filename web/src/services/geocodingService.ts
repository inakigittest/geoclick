import { searchLocations } from '../data/locations'
import type { NamedLocation } from '../types/geography'

/**
 * Stand-in for a future geocoding endpoint. Currently resolves against a
 * small local dataset (`data/locations.ts`) instead of calling any
 * external service — replace the body with a real API/HTTP call later.
 */
export async function searchLocationsByName(query: string): Promise<NamedLocation[]> {
  return searchLocations(query)
}
