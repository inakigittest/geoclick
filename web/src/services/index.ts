import { createApiServer } from './api/apiBackend'
import type { Backend } from './contracts'
import { createMockServer } from './mock/mockBackend'

export type { Backend } from './contracts'

/**
 * `VITE_DATOS` picks the implementation behind `contracts.ts`: `mock` (default),
 * sample data in the browser, or `api`, Supabase (and the FastAPI API from objective 3).
 */
export const DATA_SOURCE = (import.meta.env.VITE_DATOS ?? 'mock') as 'mock' | 'api'

export const isMockData = DATA_SOURCE === 'mock'

export function createBackend(): Backend {
  return DATA_SOURCE === 'api' ? createApiServer() : createMockServer()
}
