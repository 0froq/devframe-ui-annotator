import { expect, test, type Page } from '@playwright/test'

const fixtures = ['react', 'vue'] as const

/** Turn annotation mode on and wait until the page script itself confirms it. */
async function startAnnotating(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Annotate' }).click()
  await expect(page.locator('[data-ui-annotator-status]')).toHaveText(/Annotating/)
}

for (const fixture of fixtures) {
  test.describe(`${fixture} fixture`, () => {
    test('marks an element without the app seeing the click', async ({ page }) => {
      await page.goto(`/${fixture}/`)
      const cta = page.locator('#cta')
      await expect(cta).toHaveText('Clicks: 0')

      await startAnnotating(page)
      await cta.hover()
      await cta.click()

      // The one assertion the whole design rests on: the app's own handler never ran.
      await expect(cta).toHaveText('Clicks: 0')
      await expect(page.locator('[data-ui-annotator-ui] textarea')).toBeVisible()
    })

    test('a note stays on the element until it is sent', async ({ page }) => {
      await page.goto(`/${fixture}/`)
      await startAnnotating(page)
      await page.locator('#cta').click()

      const ui = page.locator('[data-ui-annotator-ui]')
      await ui.locator('textarea').fill('this jumps on hover')
      await ui.getByRole('button', { name: 'Keep' }).click()

      await expect(ui.locator('.mark')).toHaveCount(1)
      await page.evaluate(() => (window as Window & { __uiAnnotator?: { copyAll: () => Promise<void> } }).__uiAnnotator?.copyAll())
      await expect(ui.locator('.mark')).toHaveCount(0)
    })
  })
}
