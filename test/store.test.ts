import { mkdtemp, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { AnnotationTarget } from '../src/shared/types.ts'
import { createAnnotationStore } from '../src/node/store.ts'

const target: AnnotationTarget = {
  selector: '#go',
  selectorChain: ['#go'],
  tagName: 'button',
  description: 'button',
  boundingBox: { x: 0, y: 0, width: 10, height: 10 },
  outerHTML: '<button id="go">Go</button>',
}

function input(comment = 'looks off') {
  return { comment, target, route: '/', url: 'http://localhost/' }
}

describe('in memory', () => {
  it('stores an annotation as open', () => {
    const store = createAnnotationStore()

    const created = store.add(input())

    expect(created.status).toBe('open')
    expect(created.id).toMatch(/^ann_/)
    expect(store.list()).toEqual([created])
    expect(store.get(created.id)).toEqual(created)
  })

  it('filters by status', () => {
    const store = createAnnotationStore()
    const first = store.add(input('one'))
    store.add(input('two'))
    store.update(first.id, { status: 'resolved' })

    expect(store.list({ status: 'open' })).toHaveLength(1)
    expect(store.list({ status: 'resolved' })).toHaveLength(1)
  })

  it('bumps updatedAt on update and keeps createdAt', () => {
    let clock = 1000
    const store = createAnnotationStore({ now: () => clock })
    const created = store.add(input())
    clock = 2000

    const updated = store.update(created.id, { comment: 'second try', status: 'delivered' })

    expect(updated?.createdAt).toBe(1000)
    expect(updated?.updatedAt).toBe(2000)
    expect(updated?.comment).toBe('second try')
    expect(updated?.status).toBe('delivered')
  })

  it('returns undefined when updating something gone', () => {
    const store = createAnnotationStore()
    expect(store.update('nope', { comment: 'x' })).toBeUndefined()
  })

  it('removes an annotation', () => {
    const store = createAnnotationStore()
    const created = store.add(input())

    expect(store.remove(created.id)).toBe(true)
    expect(store.remove(created.id)).toBe(false)
    expect(store.list()).toEqual([])
  })

  it('records delivery results', () => {
    const store = createAnnotationStore()
    const created = store.add(input())

    const updated = store.setDelivery(created.id, [{ sinkId: 'http', ok: false, error: 'ECONNREFUSED' }])

    expect(updated?.delivery).toEqual([{ sinkId: 'http', ok: false, error: 'ECONNREFUSED' }])
  })

  it('keeps the target session when the panel aimed an annotation', () => {
    const store = createAnnotationStore()
    const created = store.add({ ...input(), targetSession: 'pi@web' })

    expect(created.targetSession).toBe('pi@web')
  })
})

describe('persisted', () => {
  it('survives a restart through the file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ui-annotator-'))
    const path = join(dir, 'annotations.json')
    const first = createAnnotationStore({ persistTo: path })
    await first.ready
    const created = first.add(input('keep me'))
    await first.flush()

    const second = createAnnotationStore({ persistTo: path })
    await second.ready

    expect(second.list()).toEqual([created])
  })

  it('leaves no temp file behind', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ui-annotator-'))
    const path = join(dir, 'annotations.json')
    const store = createAnnotationStore({ persistTo: path })
    await store.ready
    store.add(input())
    await store.flush()

    const files = await readdir(dir)
    expect(files).toEqual(['annotations.json'])
    expect(JSON.parse(await readFile(path, 'utf8'))).toHaveLength(1)
  })

  it('starts empty when the file does not exist yet', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ui-annotator-'))
    const store = createAnnotationStore({ persistTo: join(dir, 'missing.json') })

    await store.ready

    expect(store.list()).toEqual([])
  })
})
