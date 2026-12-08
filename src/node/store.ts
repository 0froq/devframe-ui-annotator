import type { Annotation, AnnotationStatus, DeliveryResult } from '../shared/types.ts'

export interface ListFilter {
  status?: AnnotationStatus
}

export interface AddInput {
  comment: string
  target: Annotation['target']
  route: string
  url: string
  status?: AnnotationStatus
  /** Waiter label this annotation is meant for, when the panel picked one. */
  targetSession?: string
}

export interface UpdateInput {
  comment?: string
  status?: AnnotationStatus
  targetSession?: string
}

export interface AnnotationStore {
  /** Reads the persisted file, when `persistTo` is set, before first use. */
  ready: Promise<void>
  list: (filter?: ListFilter) => Annotation[]
  get: (id: string) => Annotation | undefined
  add: (input: AddInput) => Annotation
  update: (id: string, patch: UpdateInput) => Annotation | undefined
  remove: (id: string) => boolean
  setDelivery: (id: string, results: DeliveryResult[]) => Annotation | undefined
  /** Resolves once the latest mutation is on disk. No-op without `persistTo`. */
  flush: () => Promise<void>
  /** Called after every mutation, so a live view can re-read the list. */
  subscribe: (listener: () => void) => () => void
  size: () => number
}

export interface StoreOptions {
  /** Where to persist. In memory when omitted. */
  persistTo?: string
  /** Clock, for tests. Defaults to `Date.now`. */
  now?: () => number
  /** Id source, for tests. */
  newId?: () => string
}

function defaultId(): string {
  return `ann_${Math.random().toString(36).slice(2, 10)}`
}

/**
 * Annotations in memory, with an optional JSON file that survives a dev server
 * restart. Every mutation rewrites the whole file through a temp file and a
 * rename, so a crash mid-write cannot leave a half-valid store behind.
 */
export function createAnnotationStore(options: StoreOptions = {}): AnnotationStore {
  const now = options.now ?? Date.now
  const newId = options.newId ?? defaultId
  const persistTo = options.persistTo
  const items = new Map<string, Annotation>()

  let dirty = false
  let writing: Promise<void> | undefined
  const listeners = new Set<() => void>()

  function changed(): void {
    toDisk()
    for (const listener of listeners)
      listener()
  }

  function toDisk(): void {
    if (!persistTo)
      return
    dirty = true
  }

  function flush(): Promise<void> {
    if (!persistTo || !dirty)
      return writing ?? Promise.resolve()
    dirty = false
    const snapshot = JSON.stringify([...items.values()], null, 2)
    const writes = (writing ?? Promise.resolve()).then(async () => {
      const { writeFile, rename } = await import('node:fs/promises')
      const temp = `${persistTo}.tmp`
      await writeFile(temp, snapshot, 'utf8')
      await rename(temp, persistTo)
    })
    writing = writes.catch(() => {})
    return writes
  }

  async function load(): Promise<void> {
    if (!persistTo)
      return
    const { readFile } = await import('node:fs/promises')
    try {
      const raw = await readFile(persistTo, 'utf8')
      const parsed: unknown = JSON.parse(raw)
      if (!Array.isArray(parsed))
        return
      for (const entry of parsed as Annotation[]) {
        if (entry && typeof entry.id === 'string')
          items.set(entry.id, entry)
      }
    }
    catch {
      // A missing or unreadable file is an empty store, not an error: the first
      // run of a fresh checkout has no file yet.
    }
  }

  function list(filter: ListFilter = {}): Annotation[] {
    const all = [...items.values()].sort((a, b) => a.createdAt - b.createdAt)
    return filter.status ? all.filter(item => item.status === filter.status) : all
  }

  function add(input: AddInput): Annotation {
    const stamp = now()
    const annotation: Annotation = {
      id: newId(),
      comment: input.comment,
      createdAt: stamp,
      updatedAt: stamp,
      status: input.status ?? 'open',
      target: input.target,
      route: input.route,
      url: input.url,
    }
    if (input.targetSession)
      annotation.targetSession = input.targetSession
    items.set(annotation.id, annotation)
    changed()
    return annotation
  }

  function update(id: string, patch: UpdateInput): Annotation | undefined {
    const current = items.get(id)
    if (!current)
      return undefined
    const next: Annotation = { ...current, updatedAt: now() }
    if (patch.comment !== undefined)
      next.comment = patch.comment
    if (patch.status !== undefined)
      next.status = patch.status
    if (patch.targetSession !== undefined)
      next.targetSession = patch.targetSession
    items.set(id, next)
    changed()
    return next
  }

  function remove(id: string): boolean {
    const removed = items.delete(id)
    if (removed)
      changed()
    return removed
  }

  function setDelivery(id: string, results: DeliveryResult[]): Annotation | undefined {
    const current = items.get(id)
    if (!current)
      return undefined
    const next: Annotation = { ...current, updatedAt: now(), delivery: results }
    items.set(id, next)
    changed()
    return next
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  return {
    ready: load(),
    list,
    get: id => items.get(id),
    add,
    update,
    remove,
    setDelivery,
    flush,
    subscribe,
    size: () => items.size,
  }
}
