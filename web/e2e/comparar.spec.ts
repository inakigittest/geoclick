import { expect, test, type Page } from '@playwright/test'
import { enterBounds, SANTIAGO_3KM2, startSignedIn } from './helpers'

const service = (page: Page, name: string) => page.getByRole('checkbox', { name: new RegExp(`^${name}`) })
const compareBox = (page: Page) => page.getByRole('checkbox', { name: /^Comparar con otro período/ })

async function queryWithComparison(page: Page) {
  await enterBounds(page, SANTIAGO_3KM2)
  await service(page, 'Imágenes satelitales y NDVI').check()
  await compareBox(page).check()
  await page.getByText('3 años antes', { exact: true }).click()
  await page.getByText('Cómo se calcula').click()
  await expect(page.getByText('Comparación con otro período')).toBeVisible()
  // The comparison is included in the images' price.
  await expect(page.getByRole('button', { name: /^Consultar por/ })).toHaveText('Consultar por 30 créditos')
  await page.getByRole('button', { name: /^Consultar por/ }).click()
  await expect(page.locator('h1 + span')).toHaveText('Completada', { timeout: 15_000 })
}

test.beforeEach(async ({ page }) => {
  await startSignedIn(page)
  await page.goto('/consultar')
  await expect(page.getByRole('heading', { name: 'Nueva consulta', level: 1 })).toBeVisible()
})

test('the comparison is offered only with the images', async ({ page }) => {
  await enterBounds(page, SANTIAGO_3KM2)
  await service(page, 'Terreno').check()
  await expect(compareBox(page)).toBeHidden()
  await service(page, 'Imágenes satelitales y NDVI').check()
  await expect(compareBox(page)).toBeVisible()
})

test('CP-09: two periods side by side with the same scale and legend', async ({ page }) => {
  await queryWithComparison(page)
  await page.getByRole('link', { name: 'Comparar períodos' }).click()

  await expect(page.getByRole('heading', { name: 'Comparar períodos', level: 1 })).toBeVisible()
  const before = page.locator('figcaption').filter({ hasText: 'Antes' })
  const after = page.locator('figcaption').filter({ hasText: 'Después' })
  await expect(before).toContainText(/captura del \d{2}-\d{2}-\d{4} · Sentinel-2 L2A/)
  await expect(after).toContainText(/captura del \d{2}-\d{2}-\d{4} · Sentinel-2 L2A/)
  expect(await before.textContent()).not.toEqual(await after.textContent())

  // Two maps, each with its scene, under one shared legend.
  await expect(page.locator('.leaflet-container')).toHaveCount(2)
  await expect(page.locator('img.leaflet-image-layer')).toHaveCount(2)
  await expect(page.getByRole('region', { name: /^Leyenda/ })).toHaveCount(1)
  const ticks = page.getByRole('region', { name: 'Leyenda: NDVI' }).locator('.num span')
  await expect(ticks.first()).toHaveText('-1')
  await expect(ticks.last()).toHaveText('1')

  await expect(page.getByRole('status')).toContainText('En tierra, el NDVI medio pasó de')

  await page.getByText('Color real', { exact: true }).click()
  await expect(page.getByRole('region', { name: 'Leyenda: Color real' })).toBeVisible()
})

test('a query without comparison says how to ask for one', async ({ page }) => {
  // q-0011 is a sample query (Terreno) that asked for no comparison.
  await page.goto('/consultas/q-0011')
  await expect(page.getByRole('heading', { name: 'Consulta q-0011' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Comparar períodos' })).toBeHidden()

  await page.goto('/consultas/q-0011/comparar')
  await expect(page.getByText(/no pidió comparación/)).toBeVisible()
})
