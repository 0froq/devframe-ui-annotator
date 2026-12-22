import { expect, test } from '@playwright/test'

const MCP_ENDPOINT = 'http://localhost:4478/__ui-annotator/__mcp'

interface SseResult {
  result?: { content?: { type: string, text?: string }[] }
  error?: { message?: string }
}

/** One JSON-RPC call against the devframe MCP endpoint, reading the SSE reply. */
async function mcp(body: unknown): Promise<SseResult> {
  const response = await fetch(MCP_ENDPOINT, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'accept': 'application/json, text/event-stream',
      'origin': 'http://localhost:4478',
    },
    body: JSON.stringify(body),
  })
  const text = await response.text()
  const line = text.split('\n').find(row => row.startsWith('data: '))
  if (!line)
    throw new Error(`no data frame in MCP response: ${text.slice(0, 200)}`)
  return JSON.parse(line.slice(6)) as SseResult
}

test('copying a note does not wake an agent waiting on the page', async ({ page }) => {
  await page.goto('/react/')

  const startedAt = Date.now()
  const waiting = mcp({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'ui-annotator_wait', arguments: { arg0: { timeoutSec: 2 } } },
  })

  await page.getByRole('button', { name: 'Annotate' }).click()
  await expect(page.locator('[data-ui-annotator-status]')).toHaveText(/Annotating/)

  await page.locator('#cta').click()
  const ui = page.locator('[data-ui-annotator-ui]')
  await ui.locator('textarea').fill('the agent should not get this')
  await ui.getByRole('button', { name: 'Copy', exact: true }).click()

  const pasted = await page.evaluate(() => navigator.clipboard.readText())
  expect(pasted).toContain('批注: the agent should not get this')
  expect(pasted).toContain('路由: /react/')

  const answer = await waiting
  const elapsed = Date.now() - startedAt
  const payload = JSON.parse(answer.result?.content?.[0]?.text ?? '{}') as {
    annotations: unknown[]
    timedOut: boolean
  }
  expect(payload.timedOut).toBe(true)
  expect(payload.annotations).toHaveLength(0)
  // The wait ran out on its own. A copy that woke it would return at once.
  expect(elapsed).toBeGreaterThan(1500)
})
