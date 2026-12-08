import { defineRpcFunction } from 'devframe'
import type { AnnotateRuntime } from '../../runtime.ts'

/**
 * Who is holding a `wait` call right now. The panel shows this so the user can
 * aim an annotation at one waiting agent, and see that nothing is listening
 * before they bother writing a comment.
 */
export function listWaiters(runtime: AnnotateRuntime) {
  return defineRpcFunction({
    name: 'waiters',
    type: 'query',
    jsonSerializable: true,
    handler: () => ({ waiters: runtime.queue.waiters() }),
  })
}
