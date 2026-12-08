import type { FrameLocator, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const fixtures = ['react', 'vue'] as const

function panel(page: Page): FrameLocator {
  return page.frameLocator('iframe.dock')
}

async function startPicking(page: Page): Promise<void> {
  const frame = panel(page)
  const start = frame.getByRole('button', { name: 'Pick' })
  await expect(start).toBeEnabled()
  await start.click()
  // The live region only appears once the page script itself is in pick mode,
  // so this waits for the real handshake instead of the panel's optimistic label.
  await expect(page.locator('[data-ui-annotator-status]')).toHaveText('Picking an element, press Escape to cancel')
}

for (const fixture of fixtures) {
  test.describe(`${fixture} fixture`, () => {
    test('picks an element without the app seeing the click', async ({ page }) => {
      await page.goto(`/${fixture}/`)
      const cta = page.locator('#cta')
      await expect(cta).toHaveText('Clicks: 0')

      await startPicking(page)
      await cta.hover()
      await cta.click()

      // The one assertion the whole design rests on: the app's own handler never ran.
      await expect(cta).toHaveText('Clicks: 0')
    })

    test('attaches a comment and lists it', async ({ page }) => {
      await page.goto(`/${fixture}/`)
      await startPicking(page)
      await page.locator('#cta').click()

      const frame = panel(page)
      await frame.getByPlaceholder('What should change?').fill('this jumps on hover')
      await frame.getByRole('button', { name: 'Attach' }).click()

      await expect(frame.getByText('this jumps on hover')).toBeVisible()
    })

    test('resolves an annotation and drops its pin', async ({ page }) => {
      await page.goto(`/${fixture}/`)
      await startPicking(page)
      await page.locator('#cta').click()

      const frame = panel(page)
      await frame.getByPlaceholder('What should change?').fill('resolve me')
      await frame.getByRole('button', { name: 'Attach' }).click()

      // Annotations survive across tests on one server, so address the row by its
      // still-open Resolve button rather than by text (a resolved row keeps the text).
      const row = frame.locator('li').filter({ has: frame.getByRole('button', { name: 'Resolve', exact: true }) }).filter({ hasText: 'resolve me' }).first()
      await row.getByRole('button', { name: 'Resolve', exact: true }).click()

      // Once resolved the row loses its Resolve button and dims. The design
      // system owns the markup, so the signal is the missing button, not a class.
      await expect(frame.locator('li').filter({ hasText: 'resolve me' }).filter({ has: frame.getByRole('button', { name: 'Resolve', exact: true }) })).toHaveCount(0)
    })
  })
}
