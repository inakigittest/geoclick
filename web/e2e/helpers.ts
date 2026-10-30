import type { Page } from '@playwright/test'

export interface Bounds {
  north: number
  south: number
  east: number
  west: number
}

/** Enters a rectangle by its bounds: the keyboard path to an area (WCAG 2.5.7). */
export async function enterBounds(page: Page, bounds: Bounds) {
  await page.getByRole('button', { name: 'Coordenadas' }).click()
  await page.getByLabel('Norte', { exact: true }).fill(String(bounds.north))
  await page.getByLabel('Sur', { exact: true }).fill(String(bounds.south))
  await page.getByLabel('Este', { exact: true }).fill(String(bounds.east))
  await page.getByLabel('Oeste', { exact: true }).fill(String(bounds.west))
  await page.getByRole('button', { name: 'Crear área' }).click()
}

/** Switches the sample account shown (mock data only), from the desktop sidebar. */
export async function viewAs(page: Page, role: 'usuario' | 'admin_org' | 'admin') {
  await page.locator('aside').first().getByLabel('Datos de ejemplo · ver como').selectOption(role)
}

/** 3.4 km² in central Santiago. */
export const SANTIAGO_3KM2: Bounds = { north: -33.43, south: -33.4466, east: -70.62, west: -70.64 }
/** 30 km² in Santiago: over a normal account's cap. */
export const SANTIAGO_30KM2: Bounds = { north: -33.415, south: -33.4645, east: -70.6, west: -70.6592 }
/** About 60 km² at Pichiquillaipe, sea included. */
export const PICHIQUILLAIPE_60KM2: Bounds = { north: -41.505, south: -41.5745, east: -72.72, west: -72.8 }
