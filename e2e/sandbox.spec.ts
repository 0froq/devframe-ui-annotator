import { expect, test } from '@playwright/test'

const SANDBOX = 'http://localhost:5180/'

/**
 * The plugin path, not the fixture path: a normal Vite app with the annotator
 * mounted as a floating dock, exactly as `sandbox/` wires it.
 */
test.describe('sandbox app', () => {
  test('the dock floats over the app and picking leaves the app untouched', async ({ page }) => {
    await page.goto(SANDBOX)
    const frame = page.frameLocator('iframe.ui-annotator-dock')
    const counter = page.locator('.counter')

    await expect(counter).toHaveText('clicked 0×')
    await frame.getByRole('button', { name: 'Start picking' }).click()
    await expect(page.locator('[data-ui-annotator-status]'))
      .toHaveText('Picking an element, press Escape to cancel')

    await page.locator('[data-testid=save]').click()

    await expect(counter).toHaveText('clicked 0×')
    await expect(frame.getByPlaceholder('What is wrong with this element?')).toBeVisible()
  })

  test('an attached comment lands in the list and draws a pin', async ({ page }) => {
    await page.goto(SANDBOX)
    const frame = page.frameLocator('iframe.ui-annotator-dock')

    await frame.getByRole('button', { name: 'Start picking' }).click()
    await expect(page.locator('[data-ui-annotator-status]')).not.toBeEmpty()
    await page.locator('[data-testid=save]').click()

    await frame.getByPlaceholder('What is wrong with this element?').fill('sandbox pick works')
    await frame.getByRole('button', { name: 'Attach' }).click()

    await expect(frame.getByText('sandbox pick works')).toBeVisible()
    await expect(page.locator('[data-ui-annotator-overlay]')).toHaveCount(1)
  })
})
