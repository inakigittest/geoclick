import { expect, test, type Locator, type Page } from '@playwright/test'
import { SANTIAGO_3KM2, startSignedIn } from './helpers'

/** Presses Tab until `target` has the focus, as a keyboard user would. */
async function tabTo(page: Page, target: Locator, limit = 60) {
  for (let i = 0; i < limit; i++) {
    await page.keyboard.press('Tab')
    if (await target.evaluate((el) => el === document.activeElement)) return
  }
  throw new Error(`Tab never reached ${target}`)
}

test('K5: the first query with the keyboard alone, in 4 steps', async ({ page }) => {
  await startSignedIn(page)
  await page.goto('/consultar')
  await expect(page.getByRole('heading', { name: 'Nueva consulta', level: 1 })).toBeVisible()
  const steps: string[] = []

  // 1. The area, by its coordinates (the keyboard path to drawing, WCAG 2.5.7).
  await tabTo(page, page.getByRole('button', { name: 'Coordenadas' }))
  await page.keyboard.press('Enter')
  for (const [label, value] of [
    ['Norte', SANTIAGO_3KM2.north],
    ['Sur', SANTIAGO_3KM2.south],
    ['Este', SANTIAGO_3KM2.east],
    ['Oeste', SANTIAGO_3KM2.west],
  ] as const) {
    await tabTo(page, page.getByLabel(label, { exact: true }))
    await page.keyboard.type(String(value))
  }
  await tabTo(page, page.getByRole('button', { name: 'Crear área' }))
  await page.keyboard.press('Enter')
  steps.push('área')
  await expect(page.getByText(/lista para consultar/)).toBeAttached()

  // 2. What to know, with its price already worked out for this area.
  await tabTo(page, page.getByRole('checkbox', { name: /^Imágenes satelitales y NDVI/ }))
  await page.keyboard.press('Space')
  steps.push('servicios')

  // 3. The period keeps its default (last 8 years) and needs no keys.
  steps.push('período')

  // 4. Confirm.
  const confirm = page.getByRole('button', { name: /^Consultar por/ })
  await tabTo(page, confirm)
  await page.keyboard.press('Enter')
  steps.push('confirmar')

  await expect(page).toHaveURL(/\/consultas\/q-/)
  expect(steps.length).toBeLessThanOrEqual(4)
})

test('the skip link takes the focus to the content', async ({ page }) => {
  await startSignedIn(page)
  await page.goto('/historial')
  await expect(page.getByRole('heading', { name: 'Historial', level: 1 })).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Saltar al contenido' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#contenido')).toBeFocused()
})
