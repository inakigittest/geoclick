import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { enterBounds, SANTIAGO_3KM2, startSignedIn } from './helpers'

/**
 * WCAG 2.2 AA with axe on every screen and on the states that are not a route
 * of their own (area drawn, gateway, comparison, phone menu). Axe catches about
 * a third of the criteria; keyboard and focus are covered by the flow tests.
 */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze()
  const found = violations.flatMap((v) => v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')}`))
  expect(found).toEqual([])
}

const PHONE = { width: 390, height: 844 }

// Without motion the landing shows every part at once, as axe needs.
test.use({ reducedMotion: 'reduce' })

const SCREENS: { role: 'usuario' | 'admin_org' | 'admin' | null; routes: string[] }[] = [
  { role: null, routes: ['/', '/faq', '/politicas-de-uso', '/ingresar', '/crear-cuenta', '/recuperar-clave', '/restablecer-clave', '/confirmar-cuenta', '/no-existe'] },
  { role: 'usuario', routes: ['/consultar', '/historial', '/creditos', '/soporte', '/consultas/q-0011', '/consultas/q-0007'] },
  { role: 'admin_org', routes: ['/organizacion', '/creditos'] },
  { role: 'admin', routes: ['/admin/catalogo', '/admin/estadisticas', '/admin/estadisticas?vista=ganancias', '/admin/incidencias', '/admin/cuentas'] },
]

for (const { role, routes } of SCREENS) {
  for (const route of routes) {
    for (const [size, viewport] of [['escritorio', null], ['teléfono', PHONE]] as const) {
      test(`${route} ${role ?? 'público'} en ${size}`, async ({ page }) => {
        if (viewport) await page.setViewportSize(viewport)
        if (role) await startSignedIn(page, role)
        await page.goto(route)
        await expect(page.locator('h1')).toBeVisible()
        await expectAccessible(page)
      })
    }
  }
}

test('a drawn area with its price and a query with comparison', async ({ page }) => {
  await startSignedIn(page)
  await page.goto('/consultar')
  await enterBounds(page, SANTIAGO_3KM2)
  await page.getByRole('checkbox', { name: /^Imágenes satelitales y NDVI/ }).check()
  await page.getByRole('checkbox', { name: /^Comparar con otro período/ }).check()
  await page.getByText('Cómo se calcula').click()
  await expectAccessible(page)

  await page.getByRole('button', { name: /^Consultar por/ }).click()
  await expect(page.locator('h1 + span')).toHaveText('Completada', { timeout: 15_000 })
  await expectAccessible(page)

  await page.getByRole('link', { name: 'Comparar períodos' }).click()
  await expect(page.getByRole('heading', { name: 'Comparar períodos', level: 1 })).toBeVisible()
  await expectAccessible(page)
})

test('the simulated gateway and the payment return', async ({ page }) => {
  await page.goto('/crear-cuenta')
  await page.getByLabel('Nombre', { exact: true }).fill('Valentina Soto')
  await page.getByLabel('Correo').fill('valentina.a11y@example.cl')
  await page.getByLabel('Contraseña').fill('unaclavelarga')
  await page.getByRole('button', { name: /^Continuar al pago/ }).click()
  await expect(page.getByRole('heading', { name: 'Pasarela de pago simulada' })).toBeVisible()
  await expectAccessible(page)

  await page.getByRole('button', { name: 'Aprobar pago' }).click()
  await expect(page.getByRole('heading', { name: 'Tu cuenta está activa' })).toBeVisible()
  await expectAccessible(page)
})

test('the phone menu', async ({ page }) => {
  await page.setViewportSize(PHONE)
  await startSignedIn(page, 'admin_org')
  await page.goto('/historial')
  await page.getByRole('button', { name: 'Abrir menú' }).click()
  await expect(page.getByRole('button', { name: 'Cerrar menú' })).toBeVisible()
  await expectAccessible(page)
})
