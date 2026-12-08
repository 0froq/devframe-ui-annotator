import { defineRpcFunction } from 'devframe'
import { s } from 'devframe/utils/simple-schema'
import type { AnnotateRuntime } from '../../runtime.ts'
import type { AnnotationStatus } from '../../../shared/types.ts'
import { annotationSchema, statusSchema } from '../schemas.ts'

export interface UpdateArgs {
  id: string
  comment?: string
  status?: AnnotationStatus
  targetSession?: string
}

export function updateAnnotation(runtime: AnnotateRuntime) {
  return defineRpcFunction({
    name: 'update',
    type: 'action',
    jsonSerializable: true,
    args: [s.object({
      id: s.string(),
      comment: s.optional(s.string()),
      status: s.optional(statusSchema),
      targetSession: s.optional(s.string()),
    })],
    returns: s.nullable(annotationSchema),
    handler: (input: UpdateArgs) => {
      const { id, ...patch } = input
      const updated = runtime.store.update(id, patch)
      return runtime.store.flush().then(() => updated ?? null)
    },
  })
}
