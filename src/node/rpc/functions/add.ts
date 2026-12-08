import { defineRpcFunction } from 'devframe'
import { s } from 'devframe/utils/simple-schema'
import type { AnnotateRuntime } from '../../runtime.ts'
import type { Annotation } from '../../../shared/types.ts'
import { annotationSchema, targetSchema } from '../schemas.ts'

export interface AddArgs {
  comment: string
  target: Annotation['target']
  route: string
  url: string
  targetSession?: string
}

export function addAnnotation(runtime: AnnotateRuntime) {
  return defineRpcFunction({
    name: 'add',
    type: 'action',
    jsonSerializable: true,
    args: [s.object({
      comment: s.string(),
      target: targetSchema,
      route: s.string(),
      url: s.string(),
      targetSession: s.optional(s.string()),
    })],
    returns: annotationSchema,
    handler: async (input: AddArgs) => {
      const created = runtime.store.add(input)
      return runtime.publish(created)
    },
  })
}
