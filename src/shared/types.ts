/** Lifecycle of one annotation. */
export type AnnotationStatus = 'open' | 'delivered' | 'resolved'

export interface BoundingBox {
  x: number
  y: number
  width: number
  height: number
}

export interface ComponentInfo {
  /** Framework component name, e.g. `SubmitButton`. */
  name: string
  /** Source file, when the framework exposes one. */
  file?: string
  /** 1-based line, when the framework exposes one. */
  line?: number
}

export interface AnnotationTarget {
  /** Primary CSS selector, the most stable one found. */
  selector: string
  /** Ordered fallbacks, tried in order when `selector` misses. */
  selectorChain: string[]
  tagName: string
  /** Short human label, e.g. `button.label-primary`. */
  description: string
  boundingBox: BoundingBox
  /** Trimmed `outerHTML`, capped at `maxHtmlChars`. */
  outerHTML: string
  component?: ComponentInfo
  /** Png of the area, when the note was dragged rather than clicked. */
  image?: Blob
}

/** Outcome of one delivery sink for one annotation. Sinks never fail an add. */
export interface DeliveryResult {
  sinkId: string
  ok: boolean
  error?: string
}

export interface Annotation {
  id: string
  comment: string
  createdAt: number
  updatedAt: number
  status: AnnotationStatus
  target: AnnotationTarget
  /** `location.pathname` at pick time. */
  route: string
  /** `location.href` at pick time. */
  url: string
  /** Waiter label this annotation is meant for, when the panel picked one. */
  targetSession?: string
  /** Last delivery attempt per sink. */
  delivery?: DeliveryResult[]
}

/** What a sink receives. Same shape as the stored annotation. */
export type DeliverySinkInput = Annotation

/**
 * One pin as the panel sends it to the page. `selector` is the primary
 * selector only; the page resolves through its own chain when it has one.
 */
export interface PinSpec {
  id: string
  selector: string
  number: number
}
