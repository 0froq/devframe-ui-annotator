import type { AnnotationTarget } from '../shared/types.ts'
import { captureTarget, type CaptureOptions } from './capture.ts'

export interface PickerOptions {
  /** Document to listen on. Defaults to the global one. */
  doc?: Document
  /** Fires on every hover update, with the element the ring should follow. */
  onHover?: (el: Element | null) => void
  /** Fires once, with the captured target and the element, when a click confirms the pick. */
  onPick?: (target: AnnotationTarget, el: Element) => void
  /** Fires when pick mode ends without a selection. */
  onCancel?: () => void
  /**
   * Stay in pick mode after a confirmed pick. The on-page annotation flow keeps
   * picking so the next click marks another element; the panel flow picks once.
   */
  keepActive?: boolean
  /** Test seam: resolve the element under a viewport point. */
  hitTest?: (x: number, y: number, deep: boolean) => Element | null
  /** Options passed through to `captureTarget`. */
  capture?: CaptureOptions
}

export interface Picker {
  start: () => void
  stop: () => void
  active: () => boolean
}

/** The deepest element at a point that is inside a child of `el`. */
function descend(el: Element, x: number, y: number): Element {
  let current = el
  for (;;) {
    const inner = Array.from(current.children).find((child) => {
      const rect = child.getBoundingClientRect()
      return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
    })
    if (!inner)
      return current
    current = inner
  }
}

/**
 * Default hit test. `elementsFromPoint` is the reliable one: it ignores the
 * overlay's `pointer-events: none` and the app's stacking, and it is ordered
 * topmost first, so entry zero is the element actually under the pointer.
 * `documentElement` and `body` are dropped: a pick of the page root has no
 * useful selector and the overlay cannot ring it.
 */
function hitTestDefault(doc: Document, x: number, y: number, deep: boolean): Element | null {
  const fromPoint = doc.elementsFromPoint?.(x, y)
  const candidates = fromPoint?.filter(el => el !== doc.documentElement && el !== doc.body) ?? []
  const target = candidates[0] ?? doc.elementFromPoint?.(x, y) ?? null
  if (!target)
    return null
  // Alt drills into the child under the pointer instead of the wrapper it sits in.
  return deep ? descend(target, x, y) : target
}

/**
 * Pick mode. Two things matter here and both are easy to get wrong: the click
 * that confirms a pick must never reach the app, and the element chosen must be
 * the one under the pointer rather than the one the event target names.
 */
export function createPicker(options: PickerOptions = {}): Picker {
  const doc = options.doc ?? document
  const hitTest = options.hitTest ?? ((x, y, deep) => hitTestDefault(doc, x, y, deep))

  let running = false
  let hovered: Element | null = null
  let altDown = false

  function updateHover(event: PointerEvent): void {
    const el = hitTest(event.clientX, event.clientY, altDown || event.altKey)
    if (el === hovered)
      return
    hovered = el
    options.onHover?.(el)
  }

  function onPointerMove(event: PointerEvent): void {
    if (!running)
      return
    updateHover(event)
  }

  function onPointerDown(event: PointerEvent): void {
    if (!running)
      return
    // Some apps act on pointerdown; the pick must not reach them either.
    event.preventDefault()
    event.stopImmediatePropagation()
  }

  function onClick(event: MouseEvent): void {
    if (!running)
      return
    event.preventDefault()
    event.stopImmediatePropagation()
    const el = hitTest(event.clientX, event.clientY, altDown || event.altKey)
    if (!options.keepActive)
      stop()
    if (!el)
      return
    options.onPick?.(captureTarget(el, options.capture), el)
  }

  function onContextMenu(event: MouseEvent): void {
    if (!running)
      return
    event.preventDefault()
    event.stopImmediatePropagation()
    cancel()
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (!running)
      return
    if (event.key === 'Alt') {
      altDown = true
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      cancel()
    }
  }

  function onKeyUp(event: KeyboardEvent): void {
    if (event.key === 'Alt')
      altDown = false
  }

  function cancel(): void {
    stop()
    options.onCancel?.()
  }

  const listeners: [string, EventListener, AddEventListenerOptions][] = [
    ['pointermove', onPointerMove as EventListener, { capture: true, passive: true }],
    ['pointerdown', onPointerDown as EventListener, { capture: true }],
    ['click', onClick as EventListener, { capture: true }],
    ['contextmenu', onContextMenu as EventListener, { capture: true }],
    ['keydown', onKeyDown as EventListener, { capture: true }],
    ['keyup', onKeyUp as EventListener, { capture: true }],
  ]

  function start(): void {
    if (running)
      return
    running = true
    for (const [type, handler, opts] of listeners)
      doc.addEventListener(type, handler, opts)
  }

  function stop(): void {
    if (!running)
      return
    running = false
    altDown = false
    for (const [type, handler, opts] of listeners)
      doc.removeEventListener(type, handler, { capture: opts.capture })
    if (hovered) {
      hovered = null
      options.onHover?.(null)
    }
  }

  return {
    start,
    stop,
    active: () => running,
  }
}
