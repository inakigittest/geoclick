import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { enterBounds, SANTIAGO_3KM2, startSignedIn, type Bounds } from './helpers'

/** Cochrane, Aysén: south of 46° S the mock finds no clear optical scene. */
const COCHRANE: Bounds = { north: -47.24, south: -47.258, east: -72.555, west: -72.582 }

async function createQuery(page: Page, bounds: Bounds, services: string[]) {
  await enterBounds(page, bounds)
  for (const name of services) await page.getByRole('checkbox', { name: new RegExp(`^${name}`) }).check()
  await page.getByRole('button', { name: /^Consultar por/ }).click()
  await expect(page).toHaveURL(/\/consultas\/q-\d{4}$/)
}

const queryStatus = (page: Page) => page.locator('h1 + span')

test.beforeEach(async ({ page }) => {
  await startSignedIn(page)
  await page.goto('/consultar')
  await expect(page.getByRole('heading', { name: 'Nueva consulta', level: 1 })).toBeVisible()
})

test('the query advances live until it is completed', async ({ page }) => {
  await createQuery(page, SANTIAGO_3KM2, ['Imágenes satelitales y NDVI'])

  await expect(queryStatus(page)).toHaveText(/En cola|Procesando/)
  await expect(queryStatus(page)).toHaveText('Completada', { timeout: 15_000 })
  await expect(page.getByRole('status').filter({ hasText: 'Se cobraron' })).toHaveText('Se cobraron 30 créditos.')
})

test('CP-06: the satellite image shows its capture date and source', async ({ page }) => {
  await createQuery(page, SANTIAGO_3KM2, ['Imágenes satelitales y NDVI'])
  await page.getByRole('radio', { name: 'Color real' }).check({ timeout: 15_000 })

  const legend = page.getByRole('region', { name: 'Leyenda: Color real' })
  await expect(legend).toContainText(/Sentinel-2 L2A · Planetary Computer · captura del \d{2}-\d{2}-\d{4} · 10 m/)
})

test('CP-07: NDVI has its date and a legend from −1 to 1', async ({ page }) => {
  await createQuery(page, SANTIAGO_3KM2, ['Imágenes satelitales y NDVI'])
  await page.getByRole('radio', { name: 'NDVI' }).check({ timeout: 15_000 })

  const legend = page.getByRole('region', { name: 'Leyenda: NDVI' })
  await expect(legend).toContainText(/captura del \d{2}-\d{2}-\d{4}/)
  const ticks = legend.locator('.num span')
  await expect(ticks.first()).toHaveText('-1')
  await expect(ticks.last()).toHaveText('1')
})

test('CP-10: the PDF report states the area, products, sources and date', async ({ page }) => {
  await createQuery(page, SANTIAGO_3KM2, ['Terreno'])
  await expect(queryStatus(page)).toHaveText('Completada', { timeout: 15_000 })

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Descargar reporte PDF' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/^geoclick_q-\d{4}\.pdf$/)

  const pdf = (await readFile((await download.path())!)).toString('latin1')
  expect(pdf.startsWith('%PDF-1.4')).toBe(true)
  expect(pdf).toContain('Área: 3,4 km²')
  expect(pdf).toContain('Elevación y pendiente: entregado')
  expect(pdf).toContain('Fuente: Copernicus DEM GLO-30')
  expect(pdf).toMatch(/emitido el \d{2}-\d{2}-\d{4}/)
})

test('a partial delivery charges only what arrived and gives the rest back', async ({ page }) => {
  await createQuery(page, COCHRANE, ['Imágenes satelitales y NDVI', 'Clima'])
  await expect(queryStatus(page)).toHaveText('Parcial', { timeout: 15_000 })

  await expect(page.getByText(/Se cobraron 10 créditos de 40 reservados; se devolvieron 30/)).toBeVisible()
  await expect(page.getByText(/Sin escenas Sentinel-2 despejadas/).first()).toBeVisible()
  // 50 − 40 reserved + 30 back.
  await expect(page.locator('aside').first().getByText('40 créditos')).toBeVisible()
})

test('the same area again comes from the cache at the same price', async ({ page }) => {
  await createQuery(page, SANTIAGO_3KM2, ['Clima'])
  await expect(queryStatus(page)).toHaveText('Completada', { timeout: 15_000 })

  await page.getByRole('link', { name: 'Nueva consulta' }).first().click()
  await page.getByRole('checkbox', { name: /^Clima/ }).check()
  await page.getByRole('button', { name: /^Consultar por/ }).click()

  await expect(queryStatus(page)).toHaveText('Completada', { timeout: 15_000 })
  await expect(page.getByText('Listo, desde la caché').first()).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'Se cobraron' })).toHaveText('Se cobraron 10 créditos.')
})

test('a screen that fails to draw shows a notice to reload, not a blank page', async ({ page }) => {
  // Seen on 01-11-2026: a page open across an update met a layer it didn't know and went blank.
  await createQuery(page, SANTIAGO_3KM2, ['Imágenes satelitales y NDVI'])
  await page.getByRole('radio', { name: 'Color real' }).check({ timeout: 15_000 })

  // Number formatting breaks, as an unknown legend did: the NDVI legend can no longer draw its ticks.
  await page.evaluate(() => {
    const proto = Intl.NumberFormat.prototype as unknown as Record<string, unknown>
    ;(window as unknown as Record<string, unknown>).formatOriginal = Object.getOwnPropertyDescriptor(Intl.NumberFormat.prototype, 'format')
    Object.defineProperty(proto, 'format', { configurable: true, get: () => { throw new Error('falla de prueba') } })
  })
  await page.getByRole('radio', { name: 'NDVI' }).click()
  await expect(page.getByRole('alert')).toContainText('Algo falló al mostrar esta página')
  await expect(page.getByRole('button', { name: 'Recargar la página' })).toBeVisible()

  // Moving to another page tries again.
  await page.evaluate(() => {
    const original = (window as unknown as Record<string, PropertyDescriptor>).formatOriginal
    Object.defineProperty(Intl.NumberFormat.prototype, 'format', original)
  })
  await page.getByRole('link', { name: 'Ir al inicio' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
})
