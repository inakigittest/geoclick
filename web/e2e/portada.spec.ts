import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Lo que pasó en tu terreno', level: 1 })).toBeVisible()
})

test('the hero fragment measures the area and the prices follow it', async ({ page }) => {
  const meter = page.getByRole('meter', { name: 'Superficie del área' })
  const total = page.getByRole('region', { name: 'Precio' }).getByText(/^Total para/).locator('xpath=..')
  await expect(meter).toHaveAttribute('aria-valuetext', '18,0 km² de 81 km²')
  await expect(total).toContainText('50 créditos')

  // Past 25 km² every service costs double.
  await page.getByLabel('Cambia el tamaño del área').fill('30')
  await expect(meter).toHaveAttribute('aria-valuetext', '30,0 km² de 81 km²')
  await expect(page.getByText('Entre 25 y 81 km² cada servicio cuesta el doble.')).toBeVisible()
  await expect(total).toContainText('100 créditos')
  await expect(total).toContainText('$13.000 con el paquete x')
})

test('shows the real Pichiquillaipe outputs with their sources', async ({ page }) => {
  await expect(page.getByRole('img', { name: /Sentinel-2 en color real de la costa de Pichiquillaipe/ })).toBeVisible()
  const caseStudy = page.getByRole('region', { name: 'Caso real' })
  await expect(caseStudy.getByText('18,5 ha')).toBeVisible()
  await expect(caseStudy.getByText('316, sin inundaciones')).toBeVisible()
  await expect(page.getByText(/Imágenes: procesamiento de GeoClick! sobre datos Copernicus Sentinel-2/)).toBeVisible()
})

test('states what it does not do', async ({ page }) => {
  const limits = page.getByRole('region', { name: 'Límites' })
  await expect(limits.getByRole('heading', { name: 'Lo que no hace' })).toBeVisible()
  await expect(limits.getByText('No predice')).toBeVisible()
})

test('the main action leads to creating an account', async ({ page }) => {
  await page.getByRole('region', { name: 'Inicio' }).getByRole('link', { name: 'Crear cuenta' }).click()
  await expect(page.getByRole('heading', { name: 'Crear cuenta', level: 1 })).toBeVisible()
})
