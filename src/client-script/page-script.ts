import type { AnnotateProtocol } from '../shared/protocol.ts'
import { createPageScriptChannel } from 'devframe/in-page-channel'
import type { AnnotationTarget, PinSpec } from '../shared/types.ts'
import { ANNOTATE_CHANNEL } from '../shared/protocol.ts'
import { DEFAULT_MAX_HTML_CHARS } from '../shared/base-path.ts'
import { resolveComponent } from './component.ts'
import { createAnnotateUi, type AnnotateUi } from './annotate-ui.ts'
import { writeNotes } from './clipboard-text.ts'
import { createOverlay, type Overlay } from './overlay.ts'
import { createPicker, type Picker, type PickerOptions } from './picker.ts'

/**
 * The slice of the channel endpoint the page script uses. `any[]` on purpose:
 * the real endpoint narrows each event to its own payload, and a structural
 * test double only needs to record the name and the arguments.
 */
export interface ChannelEmitter {
  emit: (name: 'picked' | 'pick-cancelled' | 'route-changed', ...args: any[]) => void
}

export interface PageScriptOptions {
  /** Document the overlay and the listeners live in. */
  doc?: Document
  /** Channel endpoint. Left unset until the real channel is created. */
  channel?: ChannelEmitter
  /** Overlay to draw into, or one is created. */
  overlay?: Overlay
  /** Test seam: build the picker, so a test can capture its callbacks. */
  pickerFactory?: (options: PickerOptions) => Picker
  /** Characters of `outerHTML` kept per target. */
  maxHtmlChars?: number
  /** The on-page annotation surface. One is created when omitted. */
  ui?: AnnotateUi
  /** Called with how many notes are kept, so a host dock can badge itself. */
  onDraftsChange?: (count: number) => void
}

export interface PageScript {
  location: () => { pathname: string, href: string }
  startPick: () => void
  stopPick: () => void
  setPins: (pins: PinSpec[]) => void
  highlight: (selector: string) => void
  clearHighlight: () => void
  attachChannel: (channel: ChannelEmitter) => void
  /** Turn annotation mode on. Notes are written on the page, then copied. */
  startAnnotating: () => void
  /** Turn it off. Notes already kept stay until the page reloads. */
  stopAnnotating: () => void
  /** Copy every kept note, then drop them. */
  copyAll: () => Promise<void>
  /** Keep the note in the open box. */
  keep: () => void
  /** Copy the note in the open box. */
  copyCurrent: () => void
  overlay: Overlay
  picker: Picker
  dispose: () => void
}

/** Live region outside the overlay, since the overlay root is `aria-hidden`. */
function announce(doc: Document, text: string): void {
  const attr = 'data-ui-annotator-status'
  let region = doc.querySelector<HTMLElement>(`[${attr}]`)
  if (!region) {
    region = doc.createElement('div')
    region.setAttribute(attr, '')
    region.setAttribute('role', 'status')
    region.setAttribute('aria-live', 'polite')
    region.style.cssText = 'position:fixed;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap'
    doc.body.appendChild(region)
  }
  region.textContent = text
}

/**
 * Page-side state machine: pick mode, pins and highlighting, plus the three
 * events the panel listens to. Built without a channel so it can be exercised
 * in a document-only test; `boot()` attaches the real one.
 */
export function createAnnotatePageScript(options: PageScriptOptions = {}): PageScript {
  const doc = options.doc ?? document
  const overlay = options.overlay ?? createOverlay({ doc })
  let channel: ChannelEmitter | undefined = options.channel
  let lastRoute = doc.location?.pathname ?? '/'

  const ui = options.ui ?? createAnnotateUi({
    doc,
    copy: drafts => writeNotes(doc, drafts, doc.location?.pathname ?? '/'),
    onComposer: () => {},
    onBadge: () => {},
    onDraftsChange: (count) => {
      options.onDraftsChange?.(count)
      const view = doc.defaultView as (Window & { __uiAnnotator?: { onCount?: (count: number) => void } }) | null
      view?.__uiAnnotator?.onCount?.(count)
    },
  })

  const makePicker = options.pickerFactory ?? createPicker
  const picker = makePicker({
    doc,
    capture: { maxHtmlChars: options.maxHtmlChars ?? DEFAULT_MAX_HTML_CHARS },
    onHover: el => overlay.showHover(el),
    onPick: (target, el) => {
      const withComponent: AnnotationTarget = { ...target }
      const component = resolveComponent(el)
      if (component)
        withComponent.component = component
      announce(doc, '')
      channel?.emit('picked', withComponent)
    },
    onCancel: () => {
      announce(doc, '')
      channel?.emit('pick-cancelled')
    },
  })

  function location(): { pathname: string, href: string } {
    return {
      pathname: doc.location?.pathname ?? '/',
      href: doc.location?.href ?? '',
    }
  }

  function startAnnotating(): void {
    announce(doc, 'Annotating. Click an element, write a note, then copy it.')
    ui.start()
  }

  function stopAnnotating(): void {
    announce(doc, '')
    ui.stop()
  }

  function startPick(): void {
    announce(doc, 'Picking an element, press Escape to cancel')
    picker.start()
  }

  function stopPick(): void {
    announce(doc, '')
    picker.stop()
  }

  function setPins(pins: PinSpec[]): void {
    overlay.setPins(pins)
  }

  function highlight(selector: string): void {
    overlay.flash(selector)
  }

  function clearHighlight(): void {
    overlay.clearFlash()
  }

  function attachChannel(next: ChannelEmitter): void {
    channel = next
  }

  // Route changes reach the panel so it can fold pins from another page.
  const originalPush = doc.defaultView?.history?.pushState
  const originalReplace = doc.defaultView?.history?.replaceState

  function notifyRoute(): void {
    const next = doc.location?.pathname ?? '/'
    if (next === lastRoute)
      return
    lastRoute = next
    channel?.emit('route-changed', next)
  }

  function wrapHistory(kind: 'push' | 'replace', original: History['pushState'] | undefined): void {
    const history = doc.defaultView?.history
    if (!history || !original)
      return
    history[kind === 'push' ? 'pushState' : 'replaceState'] = function patched(this: History, ...args: unknown[]) {
      const result = (original as (...a: unknown[]) => unknown).apply(this, args)
      notifyRoute()
      return result
    } as History['pushState']
  }

  wrapHistory('push', originalPush)
  wrapHistory('replace', originalReplace)
  doc.defaultView?.addEventListener('popstate', notifyRoute)

  function dispose(): void {
    picker.stop()
    ui.destroy()
    overlay.destroy()
    doc.defaultView?.removeEventListener('popstate', notifyRoute)
    if (originalPush && doc.defaultView?.history)
      doc.defaultView.history.pushState = originalPush
    if (originalReplace && doc.defaultView?.history)
      doc.defaultView.history.replaceState = originalReplace
  }

  return { location, startAnnotating, stopAnnotating, copyAll: () => ui.copyAll(), keep: () => ui.keep(), copyCurrent: () => ui.copyCurrent(), startPick, stopPick, setPins, highlight, clearHighlight, attachChannel, overlay, picker, dispose }
}

/**
 * Entry the dock imports: create the page script and hand it the real
 * in-page channel endpoint.
 */
let instance: PageScript | undefined

/**
 * Boot once per page. The hub calls the module's default export and a host that
 * merely imports the module triggers the side effect too; running twice would
 * open two channels and the panel would bounce between them.
 */
export function boot(): PageScript {
  if (instance)
    return instance
  const script = createAnnotatePageScript()
  const channel = createPageScriptChannel<AnnotateProtocol>({
    name: ANNOTATE_CHANNEL,
    functions: {
      'start-annotating': { type: 'action', handler: () => script.startAnnotating() },
      'stop-annotating': { type: 'action', handler: () => script.stopAnnotating() },
      'start-pick': { type: 'action', handler: () => script.startPick() },
      'stop-pick': { type: 'action', handler: () => script.stopPick() },
      'set-pins': { type: 'action', jsonSerializable: true, handler: pins => script.setPins(pins) },
      'highlight': { type: 'action', handler: selector => script.highlight(selector) },
      'clear-highlight': { type: 'action', handler: () => script.clearHighlight() },
      'location': { type: 'query', jsonSerializable: true, handler: () => script.location() },
    },
    events: {},
  })
  script.attachChannel(channel)
  instance = script
  // The sandbox button, and any host without the hub dock, reaches the page
  // script through this. The hub dock uses the channel instead.
  const view = document.defaultView as (Window & { __uiAnnotator?: { start: () => void, stop: () => void, copyAll: () => Promise<void>, onCount?: (count: number) => void } }) | null
  if (view)
    view.__uiAnnotator = { ...view.__uiAnnotator, start: () => script.startAnnotating(), stop: () => script.stopAnnotating(), copyAll: () => script.copyAll() }
  return script
}
