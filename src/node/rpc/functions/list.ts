import { defineRpcFunction } from 'devframe'
import { s } from 'devframe/utils/simple-schema'
import type { AnnotateRuntime } from '../../runtime.ts'
import type { AnnotationStatus } from '../../../shared/types.ts'
import { annotationSchema, statusSchema } from '../schemas.ts'

export function listAnnotations(runtime: AnnotateRuntime) {
  return defineRpcFunction({
    name: 'list',
    type: 'query',
    jsonSerializable: true,
    args: [s.object({ status: s.optional(statusSchema) })],
    returns: s.object({ annotations: s.array(annotationSchema) }),
    agent: {
      title: 'List DOM annotations',
      description: 'List annotations the user pinned in the running app: comment, element selector, component, and status.',
    },
    handler: (args?: { status?: AnnotationStatus }) => ({
      annotations: runtime.store.list(args?.status ? { status: args.status } : {}),
    }),
  })
}
