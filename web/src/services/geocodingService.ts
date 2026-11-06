import { searchPlaces, toPlaces, type PlacesFile } from '../domain/places'
import type { NamedLocation } from '../types/geography'

let places: Promise<NamedLocation[]> | null = null

/**
 * Searches Chile's regions, provinces, communes and named water bodies (domain/places.ts). The data, about
 * 165 KB, is a chunk of its own, loaded the first time someone types: the map screen opens without it.
 */
export async function searchLocationsByName(query: string): Promise<NamedLocation[]> {
  places ??= import('../data/lugares.json').then((module) => toPlaces(module.default as unknown as PlacesFile))
  return searchPlaces(await places, query)
}
