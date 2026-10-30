import { expect, test, type Page } from '@playwright/test'
import { startSignedIn } from './helpers'

const SIDEBAR = (page: Page) => page.locator('aside').first()

async function fillPerson(page: Page, email: string) {
  await page.getByLabel('Nombre', { exact: true }).fill('Valentina Soto')
  await page.getByLabel('Correo').fill(email)
  await page.getByLabel('Contraseña').fill('unaclavelarga')
}

test('the app asks to sign in and comes back afterwards', async ({ page }) => {
  await page.goto('/historial')
  await expect(page).toHaveURL(/\/ingresar\?volver=%2Fhistorial$/)

  await page.getByLabel('Correo').fill('usuario@example.cl')
  await page.getByLabel('Contraseña').fill('geoclick2026')
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click()

  await expect(page).toHaveURL(/\/historial$/)
  await expect(SIDEBAR(page).locator('p').getByText('Usuario', { exact: true })).toBeVisible()
})

test('CP-02: a wrong password gives an error and no session', async ({ page }) => {
  await page.goto('/ingresar')
  await page.getByLabel('Correo').fill('usuario@example.cl')
  await page.getByLabel('Contraseña').fill('equivocada')
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click()

  await expect(page.getByRole('alert')).toHaveText('Correo o contraseña incorrectos.')
  await page.goto('/consultar')
  await expect(page).toHaveURL(/\/ingresar/)
})

test('CP-01: a new account pays package x, gets 100 credits and a welcome e-mail', async ({ page }) => {
  await page.goto('/crear-cuenta')
  await fillPerson(page, 'valentina.soto@example.cl')
  await page.getByRole('button', { name: 'Continuar al pago de $13.000' }).click()

  await expect(page.getByRole('heading', { name: 'Pasarela de pago simulada' })).toBeVisible()
  await expect(page.getByText('$13.000')).toBeVisible()
  await page.getByRole('button', { name: 'Aprobar pago' }).click()

  await expect(page.getByRole('heading', { name: 'Tu cuenta está activa' })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('Cargamos 100 créditos')
  await expect(page.getByRole('status')).toContainText('correo de bienvenida a valentina.soto@example.cl')

  await page.getByRole('link', { name: 'Hacer tu primera consulta' }).click()
  await expect(page.getByRole('heading', { name: 'Nueva consulta', level: 1 })).toBeVisible()
  await expect(SIDEBAR(page).getByText('100 créditos')).toBeVisible()
})

test('a rejected payment leaves the account inactive', async ({ page }) => {
  await page.goto('/crear-cuenta')
  await fillPerson(page, 'otra.persona@example.cl')
  await page.getByRole('button', { name: /^Continuar al pago/ }).click()
  await page.getByRole('button', { name: 'Rechazar pago' }).click()

  await expect(page.getByRole('heading', { name: 'El pago fue rechazado' })).toBeVisible()
  await expect(page.getByText('la cuenta no se activó')).toBeVisible()
})

test('CU-14: an organisation needs a valid RUT', async ({ page }) => {
  await page.goto('/crear-cuenta')
  await page.getByText('Organización', { exact: true }).click()
  await page.getByLabel('Nombre de la organización').fill('Municipalidad de Ejemplo')
  await page.getByLabel('RUT de la organización').fill('76.123.456-1')
  await fillPerson(page, 'municipio@example.cl')
  await page.getByRole('button', { name: /^Continuar al pago/ }).click()

  await expect(page.getByText('El RUT no es válido.', { exact: false })).toBeVisible()
  await expect(page.getByLabel('RUT de la organización')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByText('Khipu (transferencia)', { exact: false })).toBeVisible()
})

test('signing out closes the session', async ({ page }) => {
  await startSignedIn(page)
  await page.goto('/consultar')
  await SIDEBAR(page).getByRole('button', { name: 'Cerrar sesión' }).click()

  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('banner').getByRole('link', { name: 'Crear cuenta' })).toBeVisible()
})
