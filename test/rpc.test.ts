import { describe, expect, it, vi } from 'vitest'
import type { Annotation, AnnotationTarget } from '../src/shared/types.ts'
import { createRuntime } from '../src/node/runtime.ts'
import { buildServerFunctions } from '../src/node/rpc/index.ts'

const target: AnnotationTarget = {
  selector: '#go',
  selectorChain: ['#go', '#wrapper > button:nth-of-type(1)'],
  tagName: 'button',
  description: 'button.primary',
  boundingBox: { x: 1, y: 2, width: 30, height: 40 },
  outerHTML: '<button id="go">Go</button>',
}

interface HandlerMap {
  [name: string]: (args?: unknown) => unknown
}

function handlers() {
  const runtime = createRuntime()
  const functions = buildServerFunctions(runtime)
  const map: HandlerMap = {}
  for (const fn of functions)
    map[fn.name] = fn.handler as unknown as HandlerMap[string]
  return { runtime, map, functions }
}

describe('list', () => {
  it('returns everything and filters by status', async () => {
    const { map } = handlers()
    const added = await map.add!({ comment: 'one', target, route: '/', url: 'http://x/' }) as Annotation
    await map.add!({ comment: 'two', target, route: '/', url: 'http://x/' })
    await map.update!({ id: added.id, status: 'resolved' })

    const all = await map.list!() as { annotations: Annotation[] }
    const open = await map.list!({ status: 'open' }) as { annotations: Annotation[] }

    expect(all.annotations).toHaveLength(2)
    expect(open.annotations.map(item => item.comment)).toEqual(['two'])
  })
})

describe('add', () => {
  it('stores an annotation and hands it to a waiting agent', async () => {
    const { runtime, map } = handlers()
    const waiting = runtime.queue.wait({ timeoutSec: 60 })

    const created = await map.add!({ comment: 'this button jumps', target, route: '/checkout', url: 'http://x/checkout' }) as Annotation

    await expect(waiting).resolves.toMatchObject({
      timedOut: false,
      annotations: [expect.objectContaining({ id: created.id, comment: 'this button jumps' })],
    })
    expect(created.route).toBe('/checkout')
    expect(created.target.selectorChain).toHaveLength(2)
  })

  it('records a failing sink without losing the annotation', async () => {
    const runtime = createRuntime({
      sinks: [{ id: 'http', deliver: () => Promise.reject(new Error('ECONNREFUSED')) }],
    })
    const add = buildServerFunctions(runtime).find(fn => fn.name === 'add')!

    const created = await (add.handler as unknown as HandlerMap[string])({
      comment: 'still here',
      target,
      route: '/',
      url: 'http://x/',
    }) as Annotation

    expect(created.comment).toBe('still here')
    expect(created.delivery).toEqual([{ sinkId: 'http', ok: false, error: 'ECONNREFUSED' }])
  })

  it('aims an annotation at one waiter label', async () => {
    const { runtime, map } = handlers()
    const pi = runtime.queue.wait({ timeoutSec: 60, session: 'pi' })
    const codex = runtime.queue.wait({ timeoutSec: 60, session: 'codex' })

    await map.add!({ comment: 'for codex', target, route: '/', url: 'http://x/', targetSession: 'codex' })

    await expect(codex).resolves.toMatchObject({ timedOut: false })
    runtime.queue.close()
    await expect(pi).resolves.toMatchObject({ timedOut: true })
  })
})

describe('update and remove', () => {
  it('edits a comment and a status', async () => {
    const { map } = handlers()
    const created = await map.add!({ comment: 'draft', target, route: '/', url: 'http://x/' }) as Annotation

    const updated = await map.update!({ id: created.id, comment: 'final', status: 'resolved' }) as Annotation

    expect(updated.comment).toBe('final')
    expect(updated.status).toBe('resolved')
  })

  it('returns null for a missing annotation', async () => {
    const { map } = handlers()

    await expect(map.update!({ id: 'nope', comment: 'x' })).resolves.toBeNull()
    await expect(map.deliver!({ id: 'nope' })).resolves.toBeNull()
  })

  it('removes one and reports whether it was there', async () => {
    const { map, runtime } = handlers()
    const created = await map.add!({ comment: 'x', target, route: '/', url: 'http://x/' }) as Annotation

    await expect(map.remove!({ id: created.id })).resolves.toEqual({ removed: true })
    await expect(map.remove!({ id: created.id })).resolves.toEqual({ removed: false })
    expect(runtime.store.size()).toBe(0)
  })
})

describe('waiters', () => {
  it('lists who is holding a wait right now', async () => {
    const { runtime, map } = handlers()
    const waiting = runtime.queue.wait({ timeoutSec: 60, session: 'pi@web' })

    const listed = await map.waiters!() as { waiters: { session?: string }[] }

    expect(listed.waiters.map(waiter => waiter.session)).toEqual(['pi@web'])
    runtime.queue.close()
    await waiting
  })
})

describe('deliver', () => {
  it('re-runs the sinks and stores the result', async () => {
    const deliver = vi.fn(() => Promise.resolve())
    const runtime = createRuntime({ sinks: [{ id: 'file', deliver }] })
    const map: HandlerMap = {}
    for (const fn of buildServerFunctions(runtime))
      map[fn.name] = fn.handler as unknown as HandlerMap[string]

    const created = await map.add!({ comment: 'x', target, route: '/', url: 'http://x/' }) as Annotation
    deliver.mockClear()
    const redelivered = await map.deliver!({ id: created.id }) as Annotation

    expect(deliver).toHaveBeenCalledOnce()
    expect(redelivered.delivery).toEqual([{ sinkId: 'file', ok: true }])
  })
})
