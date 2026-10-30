import { expect, test, type Page } from '@playwright/test'

/** Enters a rectangle by its bounds: the keyboard path to an area (WCAG 2.5.7). */
async function enterBounds(page: Page, bounds: { north: number; south: number; east: number; west: number }) {
  await page.getByRole('button', { name: 'Coordenadas' }).click()
  await page.getByLabel('Norte', { exact: true }).fill(String(bounds.north))
  await page.getByLabel('Sur', { exact: true }).fill(String(bounds.south))
  await page.getByLabel('Este', { exact: true }).fill(String(bounds.east))
  await page.getByLabel('Oeste', { exact: true }).fill(String(bounds.west))
  await page.getByRole('button', { name: 'Crear área' }).click()
}

const analyze = (page: Page) => page.getByRole('button', { name: 'Analizar área' })
const meter = (page: Page) => page.getByRole('meter', { name: 'Superficie del área' })

test.beforeEach(async ({ page }) => {
  await page.goto('/consultar')
  await expect(page.getByRole('heading', { name: 'Nueva consulta', level: 1 })).toBeVisible()
})

test('CP-03: a 3 km² area in Santiago can be queried', async ({ page }) => {
  await enterBounds(page, { north: -33.43, south: -33.4466, east: -70.62, west: -70.64 })

  await expect(meter(page)).toHaveAttribute('aria-valuetext', /^3,4 km²/)
  await expect(page.getByRole('status')).toHaveText(/lista para consultar/)
  await expect(analyze(page)).toBeEnabled()
})

test('CP-04: a normal user with 30 km² is offered the advanced type', async ({ page }) => {
  await enterBounds(page, { north: -33.415, south: -33.4645, east: -70.6, west: -70.6592 })

  await expect(page.getByText(/pasa a usuario avanzado/)).toBeVisible()
  await expect(analyze(page)).toBeDisabled()
})

test('CP-05: an area outside continental Chile is rejected', async ({ page }) => {
  await enterBounds(page, { north: -32.87, south: -32.9, east: -68.82, west: -68.86 })

  await expect(page.getByText(/fuera de Chile continental/)).toBeVisible()
  await expect(analyze(page)).toBeDisabled()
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
