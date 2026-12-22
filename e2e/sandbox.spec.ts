import { expect, test, type Page } from '@playwright/test'

const SANDBOX = 'http://localhost:5180/'

/**
 * The plugin path: a Vite app whose dock button turns annotation mode on,
 * on the page itself. There is no second button and no panel iframe.
 */
async function clickAnnotate(page: Page): Promise<void> {
  // The hub dock stays collapsed until the pointer is on the button. While
  // collapsed the button is aria-hidden, so the role query cannot see it.
  const button = page.locator('devframes-dock-embedded button[aria-label="Annotate"]')
  await button.waitFor({ state: 'attached' })
  const box = await button.boundingBox()
  if (!box)
    throw new Error('Annotate button has no box')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.getByRole('button', { name: 'Annotate', exact: true }).click()
}

test.describe('sandbox app', () => {
  test('annotating on the page leaves the app untouched', async ({ page }) => {
    await page.goto(SANDBOX)
    const counter = page.locator('.counter')

    await expect(counter).toHaveText('clicked 0×')
    await clickAnnotate(page)
    await expect(page.locator('[data-ui-annotator-status]'))
      .toHaveText(/Annotating/)

    await page.locator('[data-testid=save]').click()

    await expect(counter).toHaveText('clicked 0×')
    await expect(page.locator('[data-ui-annotator-ui]')).toHaveCount(1)
  })

  test('a note is written on the page and copied from the page', async ({ page }) => {
    await page.goto(SANDBOX)

    await clickAnnotate(page)
    await expect(page.locator('[data-ui-annotator-status]')).not.toBeEmpty()
    await page.locator('[data-testid=save]').click()

    const ui = page.locator('[data-ui-annotator-ui]')
    await ui.locator('textarea').fill('sandbox pick works')
    await ui.getByRole('button', { name: 'Keep' }).click()

    await expect(ui.locator('.mark')).toHaveCount(1)
    await page.evaluate(() => (window as Window & { __uiAnnotator?: { copyAll: () => Promise<void> } }).__uiAnnotator?.copyAll())

    // Copied notes leave the page. Nothing is handed to a waiting agent.
    await expect(ui.locator('.mark')).toHaveCount(0)
  })
})
