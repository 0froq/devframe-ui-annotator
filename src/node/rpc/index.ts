import type { AnnotateRuntime } from '../runtime.ts'
import { addAnnotation } from './functions/add.ts'
import { deliverAnnotation } from './functions/deliver.ts'
import { listAnnotations } from './functions/list.ts'
import { removeAnnotation } from './functions/remove.ts'
import { updateAnnotation } from './functions/update.ts'

/** RPC namespace every id is registered under: `<namespace>:<fn>`. */
export const RPC_NAMESPACE = 'ui-annotator'

/** Every function the panel can call, built against one runtime. */
export function buildServerFunctions(runtime: AnnotateRuntime) {
  return [
    listAnnotations(runtime),
    addAnnotation(runtime),
    updateAnnotation(runtime),
    removeAnnotation(runtime),
    deliverAnnotation(runtime),
  ]
}

export { addAnnotation, deliverAnnotation, listAnnotations, removeAnnotation, updateAnnotation }
