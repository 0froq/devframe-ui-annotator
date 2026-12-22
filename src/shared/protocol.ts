import type { InPageChannelProtocol } from 'devframe/in-page-channel'
import type { AnnotationTarget, PinSpec } from './types.ts'

export { ANNOTATE_CHANNEL } from './base-path.ts'

/**
 * The contract both sides of the channel import. Direction is decided by the
 * side named inside `functions` / `events`:
 *
 * - `functions.pageScript` is implemented by the page script, called by panels.
 * - `events.panel` is emitted by the page script, listened to by panels.
 */
export interface AnnotateProtocol extends InPageChannelProtocol {
  functions: {
    pageScript: {
      /** Enter annotation mode: click elements, write notes, send them together. */
      'start-annotating': () => void
      /** Leave annotation mode without sending. */
      'stop-annotating': () => void
      /** Enter pick mode. */
      'start-pick': () => void
      /** Leave pick mode. */
      'stop-pick': () => void
      /** Replace the pinned ring set. */
      'set-pins': (pins: PinSpec[]) => void
      /** Scroll to and flash a ring around one element. */
      'highlight': (selector: string) => void
      /** Remove the flash ring. */
      'clear-highlight': () => void
      /** The page's own location: the panel is an iframe and cannot read it. */
      'location': () => { pathname: string, href: string }
    }
  }
  events: {
    panel: {
      /** A click confirmed a pick. */
      'picked': (target: AnnotationTarget) => void
      /** Pick mode ended without a selection (Esc, right click). */
      'pick-cancelled': () => void
      /** The page navigated; the panel clears route-bound state. */
      'route-changed': (route: string) => void
    }
  }
}
