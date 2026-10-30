import type { Role } from '../domain/types'
import { createMockBackend, type Backend } from './mock/mockBackend'

export type { Backend } from './mock/mockBackend'

/**
 * `VITE_DATOS` picks the implementation behind `contracts.ts`: `mock` (default)
 * or `api`, once the Supabase/FastAPI backend exists (objectives 2 and 3).
 */
export const DATA_SOURCE = (import.meta.env.VITE_DATOS ?? 'mock') as 'mock' | 'api'

export const isMockData = DATA_SOURCE === 'mock'

export function createBackend(mockRole: Role): Backend {
  if (DATA_SOURCE === 'api') {
    throw new Error('VITE_DATOS=api aún no está implementado: el backend llega en los objetivos 2 y 3.')
  }
  return createMockBackend(mockRole)
}
