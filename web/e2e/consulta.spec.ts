import { expect, test, type Page } from '@playwright/test'
import { enterBounds, PICHIQUILLAIPE_60KM2, SANTIAGO_3KM2, startSignedIn, viewAs } from './helpers'

const service = (page: Page, name: string) => page.getByRole('checkbox', { name: new RegExp(`^${name}`) })
const submit = (page: Page) => page.getByRole('button', { name: /^Consultar/ })

test.beforeEach(async ({ page }) => {
  await startSignedIn(page)
  await page.goto('/consultar')
  await expect(page.getByRole('heading', { name: 'Nueva consulta', level: 1 })).toBeVisible()
})

test('CP-03: a 3 km² query is accepted as pending and reserves its credits', async ({ page }) => {
  await enterBounds(page, SANTIAGO_3KM2)
  await service(page, 'Terreno').check()

  await expect(submit(page)).toHaveText('Consultar por 20 créditos')
  await expect(page.getByText('Saldo después')).toBeVisible()
  await submit(page).click()

  await expect(page).toHaveURL(/\/consultas\/q-\d{4}$/)
  // `pendiente` reads "En cola"; the mock moves it to processing half a second later.
  await expect(page.locator('h1 + span')).toHaveText(/En cola|Procesando/)
  await expect(page.locator('aside').first().getByText('30 créditos')).toBeVisible()
})

test('CP-15: an advanced user is charged 40 credits for Terreno on about 60 km²', async ({ page }) => {
  await viewAs(page, 'admin')
  await expect(page.locator('aside').first().getByText('950 créditos')).toBeVisible()
  await enterBounds(page, PICHIQUILLAIPE_60KM2)
  await service(page, 'Terreno').check()

  await expect(submit(page)).toHaveText('Consultar por 40 créditos')
  await page.getByText('Cómo se calcula').click()
  await expect(page.getByText('× 2 por área sobre 25 km²')).toBeVisible()
})

test('a short balance offers to top up instead of querying', async ({ page }) => {
  await enterBounds(page, SANTIAGO_3KM2)
  await service(page, 'Informe completo').check()

  await expect(page.getByText('Te faltan 30 créditos para esta consulta.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Recargar créditos' })).toHaveAttribute('href', '/creditos')
  await expect(submit(page)).toBeDisabled()
})

test('the full report includes every service', async ({ page }) => {
  await enterBounds(page, SANTIAGO_3KM2)
  await service(page, 'Informe completo').check()

  for (const name of ['Imágenes satelitales y NDVI', 'Terreno', 'Clima', 'Eventos']) {
    await expect(service(page, name)).toBeChecked()
    await expect(service(page, name)).toBeDisabled()
  }
  await expect(submit(page)).toHaveText('Consultar por 80 créditos')
})

test('historical services ask for at least one year', async ({ page }) => {
  await enterBounds(page, SANTIAGO_3KM2)
  await service(page, 'Eventos').check()
  await page.getByText('Otro', { exact: true }).click()
  await page.getByLabel('Desde').fill('2026-03-01')

  await expect(page.getByText(/necesitan al menos 1 año/)).toBeVisible()
  await expect(submit(page)).toBeDisabled()
})
