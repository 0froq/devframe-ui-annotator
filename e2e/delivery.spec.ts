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

test('a pending wait is fulfilled the moment the user attaches a comment', async ({ page }) => {
  await page.goto('/react/')

  // The agent side: one blocking call, nothing else.
  const startedAt = Date.now()
  const waiting = mcp({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'ui-annotator_wait', arguments: { arg0: { timeoutSec: 30 } } },
  })

  const frame = page.frameLocator('iframe.dock')
  await frame.getByRole('button', { name: 'Start picking' }).click()
  await expect(page.locator('[data-ui-annotator-status]')).toHaveText('Picking an element, press Escape to cancel')

  await page.locator('#cta').click()
  await frame.getByPlaceholder('What is wrong with this element?').fill('the agent should get this')
  await frame.getByRole('button', { name: 'Attach' }).click()

  const answer = await waiting
  const elapsed = Date.now() - startedAt

  expect(answer.error).toBeUndefined()
  const payload = JSON.parse(answer.result?.content?.[0]?.text ?? '{}') as {
    annotations: { comment: string, status: string, route: string, url: string }[]
    timedOut: boolean
  }
  expect(payload.timedOut).toBe(false)
  expect(payload.annotations[0]?.comment).toBe('the agent should get this')
  expect(payload.annotations[0]?.status).toBe('delivered')
  // The annotation belongs to the app page, not to the panel's own iframe URL.
  expect(payload.annotations[0]?.route).toBe('/react/')
  expect(payload.annotations[0]?.url).toContain('/react/')
  // The attach click is what woke it; anything near the 30s budget means it did not.
  expect(elapsed).toBeLessThan(10_000)
})
