import type { Annotation } from '../../shared/types.ts'

/**
 * An extra delivery target. Called after an annotation is stored, never before:
 * a sink that throws must not cost the user their comment.
 */
export interface DeliverySink {
  /** Stable id, shown in the panel and recorded on the annotation. */
  id: string
  deliver: (annotation: Annotation) => Promise<void>
}
