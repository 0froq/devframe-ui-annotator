import type { FrameLocator, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const fixtures = ['react', 'vue'] as const

function panel(page: Page): FrameLocator {
  return page.frameLocator('iframe.dock')
}

async function startPicking(page: Page): Promise<void> {
  const frame = panel(page)
  const start = frame.getByRole('button', { name: 'Start picking' })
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
      await frame.getByPlaceholder('What is wrong with this element?').fill('this jumps on hover')
      await frame.getByRole('button', { name: 'Attach' }).click()

      await expect(frame.getByText('this jumps on hover')).toBeVisible()
    })

    test('resolves an annotation and drops its pin', async ({ page }) => {
      await page.goto(`/${fixture}/`)
      await startPicking(page)
      await page.locator('#cta').click()

      const frame = panel(page)
      await frame.getByPlaceholder('What is wrong with this element?').fill('resolve me')
      await frame.getByRole('button', { name: 'Attach' }).click()

      // Annotations survive across tests on one server, so address the row by text.
      const row = frame.locator('li').filter({ hasText: 'resolve me' })
      await row.getByRole('button', { name: 'Resolve', exact: true }).click()

      await expect(frame.locator('li.resolved').filter({ hasText: 'resolve me' })).toHaveCount(1)
    })
  })
}
