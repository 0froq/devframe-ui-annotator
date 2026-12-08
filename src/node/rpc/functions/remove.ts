import { defineRpcFunction } from 'devframe'
import { s } from 'devframe/utils/simple-schema'
import type { AnnotateRuntime } from '../../runtime.ts'

export function removeAnnotation(runtime: AnnotateRuntime) {
  return defineRpcFunction({
    name: 'remove',
    type: 'action',
    jsonSerializable: true,
    args: [s.object({ id: s.string() })],
    returns: s.object({ removed: s.boolean() }),
    handler: async (input: { id: string }) => {
      const removed = runtime.store.remove(input.id)
      await runtime.store.flush()
      return { removed }
    },
  })
}
