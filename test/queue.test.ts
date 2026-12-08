import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Annotation, AnnotationTarget } from '../src/shared/types.ts'
import { createWaitQueue } from '../src/node/queue.ts'

const target: AnnotationTarget = {
  selector: '#go',
  selectorChain: ['#go'],
  tagName: 'button',
  description: 'button',
  boundingBox: { x: 0, y: 0, width: 10, height: 10 },
  outerHTML: '<button id="go">Go</button>',
}

function annotation(id = 'a1', targetSession?: string): Annotation {
  return {
    id,
    comment: 'move this',
    createdAt: 1,
    updatedAt: 1,
    status: 'open',
    target,
    route: '/',
    url: 'http://localhost/',
    ...targetSession ? { targetSession } : {},
  }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('wait', () => {
  it('returns right away when an annotation is already held', async () => {
    const queue = createWaitQueue()
    queue.push(annotation())

    const result = await queue.wait({ timeoutSec: 60 })

    expect(result.timedOut).toBe(false)
    expect(result.annotations.map(a => a.id)).toEqual(['a1'])
    expect(queue.pending()).toEqual([])
  })

  it('resolves the moment an annotation arrives', async () => {
    const queue = createWaitQueue()
    const pendingResult = queue.wait({ timeoutSec: 60 })
    let settled = false
    void pendingResult.then(() => {
      settled = true
    })

    queue.push(annotation())
    await vi.advanceTimersByTimeAsync(0)

    expect(settled).toBe(true)
    await expect(pendingResult).resolves.toMatchObject({ timedOut: false })
  })

  it('gives up at the deadline without throwing', async () => {
    const queue = createWaitQueue()
    const pendingResult = queue.wait({ timeoutSec: 2 })

    await vi.advanceTimersByTimeAsync(1999)
    expect(queue.waiters()).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)

    await expect(pendingResult).resolves.toEqual({ annotations: [], timedOut: true })
    expect(queue.waiters()).toHaveLength(0)
  })

  it('holds an annotation nobody is waiting for', () => {
    const queue = createWaitQueue()

    expect(queue.push(annotation())).toBe(false)
    expect(queue.pending()).toHaveLength(1)
  })
})

describe('sessions', () => {
  it('keeps two labelled waiters apart', async () => {
    const queue = createWaitQueue()
    const first = queue.wait({ timeoutSec: 60, session: 'pi@web' })
    const second = queue.wait({ timeoutSec: 60, session: 'codex@api' })

    queue.push(annotation('for-codex', 'codex@api'))

    await expect(second).resolves.toMatchObject({
      annotations: [expect.objectContaining({ id: 'for-codex' })],
    })
    expect(queue.waiters()).toEqual([{ session: 'pi@web', since: expect.any(Number) }])
    queue.close()
    await expect(first).resolves.toMatchObject({ timedOut: true })
  })

  it('gives an unlabelled annotation to whoever waits', async () => {
    const queue = createWaitQueue()
    const pendingResult = queue.wait({ timeoutSec: 60, session: 'pi@web' })

    queue.push(annotation('any'))

    await expect(pendingResult).resolves.toMatchObject({
      annotations: [expect.objectContaining({ id: 'any' })],
    })
  })

  it('does not hand a labelled annotation to a different waiter', async () => {
    const queue = createWaitQueue()
    const pendingResult = queue.wait({ timeoutSec: 60, session: 'codex@api' })

    expect(queue.push(annotation('for-pi', 'pi@web'))).toBe(false)

    expect(queue.pending().map(a => a.id)).toEqual(['for-pi'])
    queue.close()
    await expect(pendingResult).resolves.toMatchObject({ timedOut: true })
  })

  it('drains only its own held annotations', async () => {
    const queue = createWaitQueue()
    queue.push(annotation('for-pi', 'pi@web'))
    queue.push(annotation('plain'))

    const result = await queue.wait({ timeoutSec: 1, session: 'codex@api' })

    expect(result.annotations.map(a => a.id)).toEqual(['plain'])
    expect(queue.pending().map(a => a.id)).toEqual(['for-pi'])
  })
})

describe('shutdown', () => {
  it('settles every waiter as timed out', async () => {
    const queue = createWaitQueue()
    const first = queue.wait({ timeoutSec: 60 })
    const second = queue.wait({ timeoutSec: 60 })

    queue.close()

    await expect(Promise.all([first, second])).resolves.toEqual([
      { annotations: [], timedOut: true },
      { annotations: [], timedOut: true },
    ])
  })
})
