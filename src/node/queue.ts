import type { Annotation } from '../shared/types.ts'

/** What a `wait` call resolves with. */
export interface WaitResult {
  annotations: Annotation[]
  timedOut: boolean
}

export interface WaitRequest {
  /** Seconds to hold the call open. Callers cap this before handing it over. */
  timeoutSec: number
  /** Waiter label. An annotation aimed at another label is not delivered here. */
  session?: string
}

export interface WaiterInfo {
  session?: string
  since: number
}

export interface WaitQueue {
  /** Hold until an annotation arrives or the deadline passes. Never rejects. */
  wait: (request: WaitRequest) => Promise<WaitResult>
  /** Offer an annotation to whoever is waiting. Returns true when it was taken. */
  push: (annotation: Annotation) => boolean
  /** Annotations nobody has taken yet — the same list a late `wait` drains. */
  pending: () => Annotation[]
  /** Who is waiting right now, for the panel. */
  waiters: () => WaiterInfo[]
  /** Resolve every outstanding wait as timed out (shutdown, tests). */
  close: () => void
}

interface Waiter {
  session?: string
  since: number
  settle: (result: WaitResult) => void
  timer: ReturnType<typeof setTimeout>
}

export interface WaitQueueOptions {
  now?: () => number
}

/**
 * The blocking half of the product. An annotation goes to the first waiter whose
 * label matches (an unlabelled annotation matches anyone), and an annotation
 * nobody is waiting for stays here so the next `wait` returns immediately.
 */
export function createWaitQueue(options: WaitQueueOptions = {}): WaitQueue {
  const now = options.now ?? Date.now
  const waiting: Waiter[] = []
  const held: Annotation[] = []

  function matches(waiter: Waiter, annotation: Annotation): boolean {
    if (!annotation.targetSession)
      return true
    return waiter.session === annotation.targetSession
  }

  function take(index: number): Waiter {
    const [waiter] = waiting.splice(index, 1)
    if (!waiter)
      throw new Error('ui-annotator: no waiter at that position')
    clearTimeout(waiter.timer)
    return waiter
  }

  function wait(request: WaitRequest): Promise<WaitResult> {
    const immediate: Annotation[] = []
    for (let i = held.length - 1; i >= 0; i--) {
      const annotation = held[i]
      if (!annotation)
        continue
      const target = request.session
      if (!annotation.targetSession || annotation.targetSession === target) {
        immediate.unshift(annotation)
        held.splice(i, 1)
      }
    }
    if (immediate.length > 0)
      return Promise.resolve({ annotations: immediate, timedOut: false })

    return new Promise<WaitResult>((resolve) => {
      const waiter: Waiter = {
        session: request.session,
        since: now(),
        settle: resolve,
        timer: setTimeout(() => {
          const index = waiting.indexOf(waiter)
          if (index === -1)
            return
          waiting.splice(index, 1)
          resolve({ annotations: [], timedOut: true })
        }, Math.max(0, request.timeoutSec) * 1000),
      }
      waiting.push(waiter)
    })
  }

  function push(annotation: Annotation): boolean {
    const index = waiting.findIndex(waiter => matches(waiter, annotation))
    if (index === -1) {
      held.push(annotation)
      return false
    }
    const waiter = take(index)
    waiter.settle({ annotations: [annotation], timedOut: false })
    return true
  }

  function close(): void {
    while (waiting.length > 0) {
      const waiter = take(0)
      waiter.settle({ annotations: [], timedOut: true })
    }
  }

  return {
    wait,
    push,
    pending: () => [...held],
    waiters: () => waiting.map(waiter => ({ session: waiter.session, since: waiter.since })),
    close,
  }
}
