import { expect, test, type Page } from '@playwright/test'
import { enterBounds, SANTIAGO_30KM2, SANTIAGO_3KM2, startSignedIn } from './helpers'

const meter = (page: Page) => page.getByRole('meter', { name: 'Superficie del área' })

test.beforeEach(async ({ page }) => {
  await startSignedIn(page)
  await page.goto('/consultar')
  await expect(page.getByRole('heading', { name: 'Nueva consulta', level: 1 })).toBeVisible()
})

test('CP-03: a 3 km² area in Santiago can be queried', async ({ page }) => {
  await enterBounds(page, SANTIAGO_3KM2)

  await expect(meter(page)).toHaveAttribute('aria-valuetext', /^3,4 km²/)
  await expect(page.getByRole('status')).toHaveText(/lista para consultar/)
  await expect(page.getByRole('group', { name: 'Qué quieres saber' })).toBeVisible()
})

test('CP-04: a normal user with 30 km² is offered the advanced type', async ({ page }) => {
  await enterBounds(page, SANTIAGO_30KM2)

  await expect(page.getByText(/pasa a usuario avanzado/)).toBeVisible()
  await expect(page.getByRole('group', { name: 'Qué quieres saber' })).toBeHidden()
})

test('CP-05: an area outside continental Chile is rejected', async ({ page }) => {
  await enterBounds(page, { north: -32.87, south: -32.9, east: -68.82, west: -68.86 })

  await expect(page.getByText(/fuera de Chile continental/)).toBeVisible()
  await expect(page.getByRole('group', { name: 'Qué quieres saber' })).toBeHidden()
})

test('a rectangle drawn with the mouse becomes the area', async ({ page }) => {
  await page.getByRole('button', { name: 'Rectángulo' }).click()
  await expect(page.getByRole('status')).toHaveText(/Dibujando/)

  const map = page.locator('.leaflet-container')
  const box = (await map.boundingBox())!
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.4)
  await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.55)

  await expect(meter(page)).toBeVisible()
  await expect(page.getByText('Rectángulo de 4 vértices')).toBeVisible()
})

test('Escape cancels drawing', async ({ page }) => {
  await page.getByRole('button', { name: 'Polígono' }).click()
  await expect(page.getByRole('button', { name: 'Polígono' })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Polígono' })).toHaveAttribute('aria-pressed', 'false')
})

test('the search finds a commune without accents and the map fits it, by keyboard alone (step 8.1)', async ({ page }) => {
  const search = page.getByRole('combobox', { name: 'Buscar región, comuna o lago' })
  await search.fill('nunoa')
  const option = page.getByRole('option', { name: /Ñuñoa/ })
  await expect(option).toContainText('Comuna · Provincia de Santiago · Región Metropolitana de Santiago')
  await expect(search).toHaveAttribute('aria-expanded', 'true')

  await search.press('ArrowDown')
  await search.press('ArrowUp')
  await search.press('Enter')
  await expect(search).toHaveValue('Ñuñoa')
  await expect(page.getByRole('listbox', { includeHidden: true })).toBeHidden()
  // The map flew to the commune's extent: its tiles are now at street level, not the whole country.
  await expect
    .poll(async () => page.locator('img.leaflet-tile').evaluateAll((tiles) => Math.max(...tiles.map((t) => Number((t as HTMLImageElement).src.match(/\/tile\/(\d+)\//)?.[1] ?? 0)))), { timeout: 10_000 })
    .toBeGreaterThanOrEqual(12)
})

test('a place outside what GeoClick! can query is not offered', async ({ page }) => {
  const search = page.getByRole('combobox', { name: 'Buscar región, comuna o lago' })
  await search.fill('isla de pascua')
  await expect(page.getByText(/^Sin lugares para «isla de pascua»\. Prueba con/)).toBeVisible()
})
