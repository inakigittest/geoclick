import { expect, test, type Page } from '@playwright/test'
import { enterBounds, PICHIQUILLAIPE_60KM2, SANTIAGO_3KM2, startSignedIn, viewAs } from './helpers'

const SIDEBAR = (page: Page) => page.locator('aside').first()

test.describe('organisation (CU-19)', () => {
  test.beforeEach(async ({ page }) => {
    await startSignedIn(page, 'admin_org')
    await page.goto('/organizacion')
    await expect(page.getByRole('heading', { name: 'Consultora Maullín SpA', level: 1 })).toBeVisible()
  })

  test('CP-16: 300 assigned with a cap of 200 blocks the member at the cap', async ({ page }) => {
    await expect(page.getByRole('definition').first()).toHaveText('550 créditos')

    const capForm = page.getByRole('form', { name: 'Tope mensual' })
    await capForm.getByLabel('Persona').selectOption({ label: 'Tomás Ilabaca' })
    await capForm.getByLabel('Créditos al mes').fill('200')
    await capForm.getByRole('button', { name: 'Guardar tope' }).click()
    await expect(page.getByRole('status')).toHaveText('El tope mensual de Tomás Ilabaca es ahora 200 créditos.')

    const assignForm = page.getByRole('form', { name: 'Asignar créditos' })
    await assignForm.getByLabel('Persona').selectOption({ label: 'Tomás Ilabaca' })
    await assignForm.getByLabel('Créditos').fill('300')
    await assignForm.getByRole('button', { name: 'Asignar' }).click()
    await expect(page.getByRole('status')).toHaveText('Asignaste 300 créditos a Tomás Ilabaca.')
    await expect(page.getByRole('definition').first()).toHaveText('250 créditos')
    const tomas = page.getByRole('region', { name: 'Personas' }).getByRole('row').filter({ hasText: 'Tomás Ilabaca' })
    await expect(tomas).toContainText('300')
    await expect(tomas).toContainText('0 de 200')

    // Tomás spends 160 of his 200, then a 60-credit query passes his cap.
    await SIDEBAR(page).getByRole('button', { name: 'Cerrar sesión' }).click()
    await page.getByRole('link', { name: 'Ingresar' }).click()
    await page.getByLabel('Correo').fill('tomas.ilabaca@consultoramaullin.example.cl')
    await page.getByLabel('Contraseña').fill('geoclick2026')
    await page.getByRole('button', { name: 'Ingresar', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Nueva consulta', level: 1 })).toBeVisible()

    await enterBounds(page, PICHIQUILLAIPE_60KM2)
    await page.getByRole('checkbox', { name: /^Informe completo/ }).check()
    await page.getByRole('button', { name: 'Consultar por 160 créditos' }).click()
    await expect(page).toHaveURL(/\/consultas\/q-\d{4}$/)

    await SIDEBAR(page).getByRole('link', { name: 'Nueva consulta', exact: true }).click()
    await page.getByRole('checkbox', { name: /^Imágenes satelitales/ }).check()
    await expect(page.getByText(/Supera el tope mensual que fijó tu organización: este mes te quedan 40 créditos/)).toBeVisible()
    await expect(page.getByRole('button', { name: /^Consultar por/ })).toBeDisabled()
  })

  test('a purchase for the pool goes through the gateway into the pool', async ({ page }) => {
    await page.getByRole('button', { name: 'Comprar Paquete x por $13.000' }).click()
    await expect(page.getByText(/en lugar de Khipu/)).toBeVisible()
    await page.getByRole('button', { name: 'Aprobar pago' }).click()
    await expect(page.getByRole('status')).toHaveText('Cargamos 100 créditos en la bolsa de tu organización.')
    await page.getByRole('link', { name: 'Asignar créditos' }).click()
    await expect(page.getByRole('definition').first()).toHaveText('650 créditos')
  })

  test('its administrator tops up through the organisation, not personally', async ({ page }) => {
    await SIDEBAR(page).getByRole('link', { name: 'Créditos', exact: true }).click()
    await expect(page.getByRole('link', { name: 'Ir a la organización' })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Comprar/ })).toHaveCount(0)
  })
})

test.describe('catalog (CU-09)', () => {
  test('CP-11: a user without the admin role cannot reach it', async ({ page }) => {
    await startSignedIn(page, 'usuario')
    await page.goto('/admin/catalogo')
    await expect(page.getByRole('heading', { name: 'Sin acceso' })).toBeVisible()
    await expect(SIDEBAR(page).getByRole('link', { name: 'Catálogo' })).toHaveCount(0)
  })

  test('a product switched off takes its service out of the query form', async ({ page }) => {
    await startSignedIn(page, 'admin')
    await page.goto('/admin/catalogo')
    await page.getByRole('switch', { name: 'Ofrecer NDVI' }).uncheck()
    await expect(page.getByRole('status')).toHaveText('NDVI deja de ofrecerse en las consultas nuevas.')
    await expect(page.getByText(/Sin ofrecer ahora: Imágenes satelitales y NDVI./)).toBeVisible()

    await viewAs(page, 'usuario')
    await SIDEBAR(page).getByRole('link', { name: 'Nueva consulta', exact: true }).click()
    await enterBounds(page, SANTIAGO_3KM2)
    const images = page.getByRole('checkbox', { name: /^Imágenes satelitales/ })
    await expect(images).toBeDisabled()
    await expect(page.getByText('No disponible por ahora').first()).toBeVisible()
  })
})

test.describe('support (CU-08)', () => {
  test.beforeEach(async ({ page }) => {
    await startSignedIn(page, 'usuario')
    await page.goto('/soporte')
    await expect(page.getByRole('heading', { name: 'Soporte', level: 1 })).toBeVisible()
  })

  test('confirms a resolved incident and reports a new one', async ({ page }) => {
    await page.getByRole('button', { name: 'Confirmar que está resuelto' }).click()
    await expect(page.getByRole('status')).toHaveText('Cerraste la incidencia inc-0004. Gracias por confirmarlo.')
    await expect(page.getByRole('listitem').filter({ hasText: 'inc-0004' })).toContainText('Cerrada')

    await page.getByLabel('Qué pasó').fill('Falla')
    await page.getByRole('button', { name: 'Enviar reporte' }).click()
    await expect(page.getByText('Cuéntanos qué pasó en al menos 10 caracteres.')).toBeVisible()

    await page.getByLabel('Qué pasó').fill('El reporte PDF de la consulta no se descarga.')
    await page.getByLabel('Consulta relacionada').selectOption({ label: 'q-0011 · 14-10-2026' })
    await page.getByRole('button', { name: 'Enviar reporte' }).click()
    await expect(page.getByRole('status')).toContainText('Recibimos tu reporte')
    const first = page.getByRole('listitem').first()
    await expect(first).toContainText('Abierta')
    await expect(first).toContainText('q-0011')
  })
})

test('statistics show the KPIs against their targets (CU-10)', async ({ page }) => {
  await startSignedIn(page, 'admin')
  await page.goto('/admin/estadisticas')
  await expect(page.getByRole('heading', { name: 'Estadísticas', level: 1 })).toBeVisible()
  for (const id of ['K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7', 'K8', 'K9']) {
    await expect(page.getByRole('row').filter({ hasText: id })).toHaveCount(1)
  }
  await expect(page.getByRole('row').filter({ hasText: 'K1' })).toContainText('Cumple')
  await expect(page.getByRole('row').filter({ hasText: 'K2' })).toContainText('Sin medir aquí')
})
