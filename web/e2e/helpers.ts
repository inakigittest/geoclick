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

type SampleRole = 'usuario' | 'admin_org' | 'admin'

const SAMPLE_EMAILS: Record<SampleRole, string> = {
  usuario: 'camila.fuentes@example.cl',
  admin_org: 'rvera@consultoramaullin.example.cl',
  admin: 'inaki.azua@example.cl',
}

const SAMPLE_LABELS: Record<SampleRole, string> = {
  usuario: 'Usuario',
  admin_org: 'Admin. de organización',
  admin: 'Admin. de GeoClick!',
}

/** Starts the page signed in as a sample account (mock data keeps it in sessionStorage). */
export async function startSignedIn(page: Page, role: SampleRole = 'usuario') {
  await page.addInitScript((email) => sessionStorage.setItem('geoclick:sesion-ejemplo', email), SAMPLE_EMAILS[role])
}

/** Switches to another sample account from the desktop sidebar (mock data only). */
export async function viewAs(page: Page, role: SampleRole) {
  await page.locator('aside').first().getByLabel('Datos de ejemplo · ver como').selectOption({ label: SAMPLE_LABELS[role] })
}

/** 3.4 km² in central Santiago. */
export const SANTIAGO_3KM2: Bounds = { north: -33.43, south: -33.4466, east: -70.62, west: -70.64 }
/** 30 km² in Santiago: over a normal account's cap. */
export const SANTIAGO_30KM2: Bounds = { north: -33.415, south: -33.4645, east: -70.6, west: -70.6592 }
/** About 60 km² at Pichiquillaipe, sea included. */
export const PICHIQUILLAIPE_60KM2: Bounds = { north: -41.505, south: -41.5745, east: -72.72, west: -72.8 }
