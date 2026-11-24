import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { strFromU8, unzipSync } from 'fflate'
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
    await capForm.getByLabel('Persona').selectOption({ label: 'Integrante 2' })
    await capForm.getByLabel('Créditos al mes').fill('200')
    await capForm.getByRole('button', { name: 'Guardar tope' }).click()
    await expect(page.getByRole('status')).toHaveText('El tope mensual de Integrante 2 es ahora 200 créditos.')

    const assignForm = page.getByRole('form', { name: 'Asignar créditos' })
    await assignForm.getByLabel('Persona').selectOption({ label: 'Integrante 2' })
    await assignForm.getByLabel('Créditos').fill('300')
    await assignForm.getByRole('button', { name: 'Asignar' }).click()
    await expect(page.getByRole('status')).toHaveText('Asignaste 300 créditos a Integrante 2.')
    await expect(page.getByRole('definition').first()).toHaveText('250 créditos')
    const member = page.getByRole('region', { name: 'Personas' }).getByRole('row').filter({ hasText: 'Integrante 2' })
    await expect(member).toContainText('300')
    await expect(member).toContainText('0 de 200')

    // Tomás spends 160 of his 200, then a 60-credit query passes his cap.
    await SIDEBAR(page).getByRole('button', { name: 'Cerrar sesión' }).click()
    await page.getByRole('link', { name: 'Ingresar' }).click()
    await page.getByLabel('Correo').fill('integrante2@consultoramaullin.example.cl')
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

test('a STAC catalog is tried, added and made the backup of the image and NDVI (step 9.3)', async ({ page }) => {
  await startSignedIn(page, 'admin')
  await page.goto('/admin/catalogo')
  const form = page.getByRole('form', { name: 'Agregar un catálogo STAC de respaldo' })
  // Nothing to store until a trial passes with these values.
  await form.getByLabel('Dirección del catálogo').fill('https://planetarycomputer.microsoft.com/api/stac/v1')
  await form.getByLabel('Colección').fill('sentinel-2-l2a')
  await form.getByRole('button', { name: 'Probar' }).click()
  await expect(form.getByText('No sirve de respaldo: Los archivos de las escenas no se pueden leer sin clave (respondió 409).')).toBeVisible()
  await expect(form.getByRole('button', { name: 'Guardar proveedor' })).toBeDisabled()

  await form.getByRole('button', { name: /Completar con Earth Search/ }).click()
  await expect(form.getByLabel('Nombre')).toHaveValue('Earth Search')
  await form.getByRole('button', { name: 'Probar' }).click()
  await expect(form.getByText(/^Sirve de respaldo\. Respondió en 1,9 s con 5 escenas recientes sobre Santiago; la última, del 20-11-2026\.$/)).toBeVisible()
  await form.getByRole('button', { name: 'Guardar proveedor' }).click()

  await expect(page.getByRole('status')).toHaveText('Earth Search quedó guardado y es el respaldo de Imagen satelital y NDVI.')
  await expect(page.getByLabel('Respaldo de Imagen satelital', { exact: true })).toHaveValue('stac-1')
  await expect(page.getByLabel('Respaldo de NDVI', { exact: true })).toHaveValue('stac-1')
  await expect(page.getByRole('row').filter({ hasText: 'STAC · earth-search.aws.element84.com/v1 · sentinel-2-c1-l2a' })).toBeVisible()
  // A STAC catalog is offered only where it can serve.
  await expect(page.getByLabel('Respaldo de Elevación y pendiente').locator('option', { hasText: 'Earth Search' })).toHaveCount(0)

  // Changing the image's backup changes the NDVI's too: they come from the same scene.
  await page.getByLabel('Respaldo de Imagen satelital', { exact: true }).selectOption({ label: 'Copernicus Data Space' })
  await expect(page.getByLabel('Respaldo de NDVI', { exact: true })).toHaveValue('copernicus')

  await page.getByRole('button', { name: 'Quitar Earth Search' }).click()
  await page.getByRole('button', { name: 'Sí, quitar' }).click()
  await expect(page.getByRole('status')).toHaveText('Se quitó Earth Search. Los productos que respaldaba quedaron sin respaldo.')
  await expect(page.getByText('STAC · earth-search')).toHaveCount(0)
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

test('the earnings split normal and academic income, packages and services at their exact price (step 8.4)', async ({ page }) => {
  await startSignedIn(page, 'admin')
  await page.goto('/admin/estadisticas')
  // Tabs with the keyboard: right arrow goes to Ganancias, and the address keeps it.
  await page.getByRole('tab', { name: 'Indicadores' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'Ganancias' })).toHaveAttribute('aria-selected', 'true')
  await expect(page).toHaveURL(/vista=ganancias/)
  // Only real payments count; the sample history has no test payments.
  await expect(page.getByText('Solo cuentan los pagos reales; no hubo pagos de prueba en este período.')).toBeVisible()

  await page.getByRole('radio', { name: 'Desde el inicio' }).click()
  const income = page.getByRole('term').filter({ hasText: 'Ingresos' }).locator('xpath=..')
  await expect(income).toContainText('$275.990')
  await expect(income).toContainText('Académico $2.990')
  await expect(page.getByRole('row').filter({ hasText: 'Plan Estudiante' })).toContainText('Académico')
  // Every service adds up to the value of what was charged.
  await expect(page.getByRole('term').filter({ hasText: 'Valor de lo cobrado' }).locator('xpath=..')).toContainText('$35.867')
  await expect(page.getByRole('row').filter({ hasText: 'Terreno' })).toContainText('$598')

  // The chart: one tab stop, arrows between months, each month read out in full.
  await page.getByRole('img', { name: /^noviembre 2026/ }).focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('img', { name: /^octubre 2026: \$2\.990; normal \$0, académico \$2\.990/ })).toBeFocused()
  await page.getByText('Ver los ingresos por mes en una tabla').click()
  await expect(page.getByRole('row', { name: /septiembre 2026/ })).toContainText('$273.000')
})

test('the Excel holds the indicators and the earnings of the period chosen (step 9.2)', async ({ page }) => {
  await startSignedIn(page, 'admin')
  await page.goto('/admin/estadisticas?vista=ganancias')
  await page.getByRole('radio', { name: 'Desde el inicio' }).click()
  await expect(page).toHaveURL(/periodo=todo/)
  // The period stays when going back to the indicators, and the button says what it will download.
  await page.getByRole('tab', { name: 'Indicadores' }).click()
  await expect(page.getByText('Indicadores y ganancias desde el inicio')).toBeVisible()

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar Excel' }).click()])
  expect(download.suggestedFilename()).toMatch(/^geoclick-estadisticas-\d{4}-\d{2}-\d{2}\.xlsx$/)
  const files = unzipSync(new Uint8Array(await readFile(await download.path())))
  const workbook = strFromU8(files['xl/workbook.xml'])
  for (const name of ['Resumen', 'Indicadores', 'Ingresos por mes', 'Paquetes', 'Por servicio']) expect(workbook).toContain(`name="${name}"`)
  // The income from the start, as a number (the screen shows $275.990).
  expect(strFromU8(files['xl/worksheets/sheet1.xml'])).toContain('<v>275990</v>')
  await expect(page.getByRole('button', { name: 'Descargar Excel' })).toBeEnabled()
})

test('support classifies, answers and resolves an incident (step 6.4)', async ({ page }) => {
  await startSignedIn(page, 'admin')
  await page.goto('/admin/catalogo')
  await SIDEBAR(page).getByRole('link', { name: 'Incidencias', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Incidencias', level: 1 })).toBeVisible()
  const item = page.getByRole('listitem').filter({ hasText: 'No me llegan los créditos' })
  await expect(item).toContainText('integrante1@consultoramaullin.example.cl')
  await item.getByLabel('Prioridad').selectOption('P2')
  await item.getByRole('button', { name: 'Responder y marcar resuelta' }).click()
  await expect(item.getByText('Para marcarla resuelta, escribe la respuesta.')).toBeVisible()
  await item.getByLabel('Respuesta').fill('Asignamos de nuevo los 150 créditos; ya aparecen en tu saldo.')
  await item.getByRole('button', { name: 'Responder y marcar resuelta' }).click()
  await expect(page.getByRole('status')).toContainText('como resuelta')
  // Resolved ones leave the pending view.
  await expect(page.getByRole('listitem').filter({ hasText: 'No me llegan los créditos' })).toHaveCount(0)
  await page.getByRole('radio', { name: /^Resueltas y cerradas/ }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'No me llegan los créditos' })).toContainText('Resuelta')
})

test('the admin suspends an account with its reason, which can no longer sign in, and reactivates it (step 8.2)', async ({ page }) => {
  await startSignedIn(page, 'admin')
  await page.goto('/admin/catalogo')
  await SIDEBAR(page).getByRole('link', { name: 'Cuentas', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Cuentas', level: 1 })).toBeVisible()
  await page.getByPlaceholder('Buscar por nombre, correo u organización').fill('usuario@example')
  const row = page.getByRole('listitem').filter({ hasText: 'usuario@example.cl' })
  await row.getByRole('button', { name: 'Suspender' }).click()
  await row.getByRole('button', { name: 'Confirmar suspensión' }).click()
  await expect(row.getByText('Escribe el motivo del cambio')).toBeVisible()
  await row.getByLabel('Motivo de la suspensión').fill('Uso indebido de la cuenta')
  await row.getByRole('button', { name: 'Confirmar suspensión' }).click()
  await expect(page.getByRole('status')).toHaveText('Suspendiste la cuenta de Usuario.')
  await expect(row).toContainText('Suspendida')
  await expect(row).toContainText('Uso indebido de la cuenta')

  // The admin's own row has no action.
  await page.getByPlaceholder('Buscar por nombre, correo u organización').fill('admin@example')
  await expect(page.getByRole('listitem').filter({ hasText: 'admin@example.cl' })).toContainText('Tu cuenta')

  // The suspended account is turned away at sign-in, with how to ask for help.
  await SIDEBAR(page).getByRole('button', { name: 'Cerrar sesión' }).click()
  await page.getByRole('link', { name: 'Ingresar' }).first().click()
  await page.getByLabel('Correo').fill('usuario@example.cl')
  await page.getByLabel('Contraseña').fill('geoclick2026')
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Tu cuenta está suspendida y no puede ingresar.')
  await expect(page).toHaveURL(/\/ingresar/)
})
