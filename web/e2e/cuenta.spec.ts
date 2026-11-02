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

  // Signing in later takes the account to pay package x.
  await page.getByRole('link', { name: 'Ingresar', exact: true }).first().click()
  await page.getByLabel('Correo').fill('otra.persona@example.cl')
  await page.getByLabel('Contraseña').fill('unaclavelarga')
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Tu cuenta aún no está activa: falta pagar el paquete x.')
  await page.getByRole('button', { name: 'Pagar el paquete x' }).click()
  await page.getByRole('button', { name: 'Aprobar pago' }).click()
  await expect(page.getByRole('heading', { name: 'Tu cuenta está activa' })).toBeVisible()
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

test('a forgotten password: the link, a new password, and in with it', async ({ page }) => {
  await page.goto('/ingresar')
  await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click()
  await expect(page.getByRole('heading', { name: 'Recuperar contraseña', level: 1 })).toBeVisible()
  await page.getByLabel('Correo').fill('usuario@example.cl')
  await page.getByRole('button', { name: 'Enviar enlace' }).click()
  await expect(page.getByRole('status')).toContainText('te llegará un correo con el enlace')

  await page.getByRole('link', { name: 'Abrir el enlace del correo (datos de ejemplo)' }).click()
  await page.getByLabel('Contraseña nueva').fill('unaclavenueva')
  await page.getByLabel('Repite la contraseña').fill('otraclavedistinta')
  await page.getByRole('button', { name: 'Guardar contraseña' }).click()
  await expect(page.getByRole('alert')).toHaveText('Las dos contraseñas no coinciden.')
  await page.getByLabel('Repite la contraseña').fill('unaclavenueva')
  await page.getByRole('button', { name: 'Guardar contraseña' }).click()

  await expect(page).toHaveURL(/\/ingresar\?clave=actualizada$/)
  await expect(page.getByRole('status')).toHaveText('Guardamos tu contraseña nueva. Ingresa con ella.')
  await page.getByLabel('Correo').fill('usuario@example.cl')
  await page.getByLabel('Contraseña').fill('unaclavenueva')
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click()
  await expect(page).toHaveURL(/\/consultar$/)
})

test('a used or expired reset link says so and offers a new one', async ({ page }) => {
  await page.goto('/restablecer-clave')
  await expect(page.getByRole('alert')).toContainText('Este enlace venció o ya se usó')
  await expect(page.getByRole('link', { name: 'Pide un enlace nuevo' })).toBeVisible()
})

test('a sign-in link in the address (#access_token=…) does not break the page', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/restablecer-clave#access_token=abc.def&type=recovery')
  await expect(page.getByRole('heading', { name: 'Contraseña nueva', level: 1 })).toBeVisible()
  expect(errors).toEqual([])
})

test('the confirmation link of an account, once used or expired, says what to do', async ({ page }) => {
  await page.goto('/confirmar-cuenta')
  await expect(page.getByRole('alert')).toHaveText('Este enlace venció o ya se usó.')
  await expect(page.getByRole('link', { name: 'Ingresa con tu correo y contraseña' })).toBeVisible()
})
