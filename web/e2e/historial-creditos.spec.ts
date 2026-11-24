import { expect, test, type Page } from '@playwright/test'
import { enterBounds, SANTIAGO_30KM2, startSignedIn } from './helpers'

const SIDEBAR = (page: Page) => page.locator('aside').first()
const rowOf = (page: Page, text: string) => page.getByRole('row').filter({ hasText: text })

test.describe('history (CU-07)', () => {
  test.beforeEach(async ({ page }) => {
    await startSignedIn(page)
    await page.goto('/historial')
    await expect(page.getByRole('heading', { name: 'Historial', level: 1 })).toBeVisible()
  })

  test('lists the account’s queries, newest first, with what each cost', async ({ page }) => {
    await expect(page.getByText('2 consultas · 50 créditos cobrados')).toBeVisible()
    const ids = page.getByRole('row').getByRole('link')
    await expect(ids).toHaveText(['q-0011', 'q-0007'])
    await expect(rowOf(page, 'q-0011')).toContainText('Completada')
    await expect(rowOf(page, 'q-0011')).toContainText('20')
  })

  test('opens a past query with its layers', async ({ page }) => {
    await page.getByRole('link', { name: 'q-0011' }).click()
    await expect(page.getByRole('heading', { name: 'Consulta q-0011' })).toBeVisible()
    await expect(page.locator('h1 + span')).toHaveText('Completada')
    await expect(page.getByRole('radio', { name: 'Elevación' })).toBeVisible()
  })
})

test.describe('credits (CU-15, CU-16)', () => {
  test.beforeEach(async ({ page }) => {
    await startSignedIn(page)
    await page.goto('/creditos')
    await expect(page.getByRole('heading', { name: 'Créditos', level: 1 })).toBeVisible()
  })

  test('shows the balance and the movements that make it', async ({ page }) => {
    await expect(page.getByRole('definition').first()).toHaveText('50 créditos')
    await expect(rowOf(page, 'Paquete x')).toContainText('+100')
    await expect(rowOf(page, 'q-0007')).toContainText('-30')
    await expect(rowOf(page, 'q-0011')).toContainText('-20')
    // The newest movement's balance is the account's balance.
    await expect(page.getByRole('row').nth(1)).toContainText('50')
  })

  test('CU-15: a top-up goes through the gateway and lands in the balance', async ({ page }) => {
    // While the gateways are not in production, the page says no money is charged.
    await expect(page.getByText('Pagos de prueba: no se cobra dinero.')).toBeVisible()
    await expect(page.getByText('Flow y Khipu se simulan dentro del sitio.')).toBeVisible()
    await page.getByRole('button', { name: 'Comprar Paquete 10x por $130.000' }).click()
    await expect(page.getByRole('heading', { name: 'Pasarela de pago simulada' })).toBeVisible()
    await page.getByRole('button', { name: 'Aprobar pago' }).click()

    await expect(page.getByRole('heading', { name: 'Pago recibido' })).toBeVisible()
    await expect(page.getByRole('status')).toContainText('Cargamos 1.000 créditos. Tu saldo es de 1.050 créditos.')

    await page.getByRole('link', { name: 'Ver mis créditos' }).click()
    await expect(page.getByRole('definition').first()).toHaveText('1.050 créditos')
    await expect(rowOf(page, 'Paquete 10x')).toContainText('+1.000')
  })

  test('CP-04: the offer to become advanced lets a 30 km² area through', async ({ page }) => {
    await page.goto('/consultar')
    await enterBounds(page, SANTIAGO_30KM2)
    await page.getByRole('link', { name: 'Pasar a avanzado' }).click()

    await expect(page).toHaveURL(/\/creditos#tipo-usuario$/)
    await page.getByRole('button', { name: 'Pasar a avanzado' }).click()
    await expect(page.getByRole('heading', { name: 'Tipo de usuario: avanzado' })).toBeVisible()
    await expect(SIDEBAR(page).getByText('Avanzado · hasta 81 km²')).toBeVisible()

    await SIDEBAR(page).getByRole('link', { name: 'Nueva consulta', exact: true }).click()
    await expect(page.getByRole('group', { name: 'Qué quieres saber' })).toBeVisible()
    await expect(page.getByText('Entre 25 y 81 km² cada servicio cuesta el doble.')).toBeVisible()
  })
})

test('an organisation member sees the monthly cap', async ({ page }) => {
  // The sample movements are October 2026's: "this month" is read on the sample data's own last day.
  await page.clock.setFixedTime(new Date('2026-10-31T12:00:00-03:00'))
  await startSignedIn(page, 'admin_org')
  await page.goto('/creditos')
  await expect(page.getByText('Tope mensual de tu organización')).toBeVisible()
  await expect(page.locator('main').getByText('159 de 200')).toBeVisible()
})
