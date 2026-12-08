import { defineRpcFunction } from 'devframe'
import { s } from 'devframe/utils/simple-schema'
import type { AnnotateRuntime } from '../../runtime.ts'
import { annotationSchema } from '../schemas.ts'

/** Re-run the extra sinks for one annotation, e.g. after the host came back. */
export function deliverAnnotation(runtime: AnnotateRuntime) {
  return defineRpcFunction({
    name: 'deliver',
    type: 'action',
    jsonSerializable: true,
    args: [s.object({ id: s.string() })],
    returns: s.nullable(annotationSchema),
    handler: async (input: { id: string }) => {
      const annotation = runtime.store.get(input.id)
      if (!annotation)
        return null
      const updated = await runtime.redeliver(annotation)
      await runtime.store.flush()
      return updated ?? null
    },
  })
}
