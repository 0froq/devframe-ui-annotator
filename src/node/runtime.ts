import type { Annotation, DeliveryResult } from '../shared/types.ts'
import { createAnnotationStore, type AnnotationStore } from './store.ts'
import { createWaitQueue, type WaitQueue } from './queue.ts'
import type { OpenSession } from './sessions.ts'
import type { DeliverySink } from './sinks/types.ts'

export interface AnnotateRuntimeOptions {
  /** Persist annotations to this JSON file. In memory when omitted. */
  persistTo?: string
  /** Extra delivery targets beyond the wait queue. */
  sinks?: DeliverySink[]
  /** Agent sessions open in this dev server's directory. Empty when unset. */
  sessions?: () => Promise<OpenSession[]>
}

export interface AnnotateRuntime {
  store: AnnotationStore
  queue: WaitQueue
  sinks: DeliverySink[]
  /** Agent sessions open in this dev server's directory. */
  sessions: () => Promise<OpenSession[]>
  /** Store the annotation, wake a waiter, then run the extra sinks. */
  publish: (annotation: Annotation) => Promise<Annotation>
  /** Re-run the extra sinks for one annotation. */
  redeliver: (annotation: Annotation) => Promise<Annotation | undefined>
  close: () => void
}

/**
 * Everything the node side shares: the store, the blocking queue and the sinks.
 * RPC handlers and the agent tools read from this one object, so a `wait` and an
 * `add` cannot drift apart.
 */
export function createRuntime(options: AnnotateRuntimeOptions = {}): AnnotateRuntime {
  const store = createAnnotationStore({ persistTo: options.persistTo })
  const queue = createWaitQueue()
  const sinks = options.sinks ?? []
  const sessions = options.sessions ?? (() => Promise.resolve([]))

  async function runSinks(annotation: Annotation): Promise<DeliveryResult[]> {
    const results: DeliveryResult[] = []
    for (const sink of sinks) {
      try {
        await sink.deliver(annotation)
        results.push({ sinkId: sink.id, ok: true })
      }
      catch (error) {
        results.push({
          sinkId: sink.id,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }
    return results
  }

  async function publish(annotation: Annotation): Promise<Annotation> {
    // Hand it to a waiter before the sinks run: the agent should not wait on a
    // webhook.
    queue.push(annotation)
    const updated = sinks.length === 0
      ? annotation
      : store.setDelivery(annotation.id, await runSinks(annotation)) ?? annotation
    // Persist before returning: with `persistTo` set, an attached comment must
    // survive a dev server restart, and nothing else would write it out.
    await store.flush()
    return updated
  }

  async function redeliver(annotation: Annotation): Promise<Annotation | undefined> {
    const results = await runSinks(annotation)
    return store.setDelivery(annotation.id, results)
  }

  return {
    store,
    queue,
    sinks,
    sessions,
    publish,
    redeliver,
    close: () => queue.close(),
  }
}
