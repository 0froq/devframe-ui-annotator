import type { PinSpec } from '../shared/types.ts'

/** Marks the overlay host so a test, or the user, can find it in the page. */
export const OVERLAY_HOST_ATTR = 'data-ui-annotator-overlay'

export interface Overlay {
  /** Replace the whole pin set. */
  setPins: (pins: PinSpec[]) => void
  /** Ring the element under the pointer, or clear the ring with `null`. */
  showHover: (el: Element | null) => void
  /** Scroll to an element and flash a ring around it. */
  flash: (selector: string) => void
  /** Remove the flash ring. */
  clearFlash: () => void
  /** Ids whose element disappeared from the page. */
  staleIds: () => string[]
  destroy: () => void
}

export interface OverlayOptions {
  /** Document to draw into. Defaults to the global one. */
  doc?: Document
  /** Called whenever the stale set changes. */
  onStaleChange?: (id: string[]) => void
}

interface Pin {
  id: string
  selector: string
  number: number
  el: Element | null
  ring: Ring
  stale: boolean
}

interface Ring {
  root: HTMLDivElement
  box: HTMLDivElement
  label: HTMLDivElement
}

const RING_CSS = `
:host, .layer { position: fixed; inset: 0; pointer-events: none; }
.ring { position: absolute; box-sizing: border-box; border-radius: 3px;
  transition: opacity 120ms ease, border-color 120ms ease; }
.pin .ring { border: 2px solid #7c6bff; background: rgb(124 107 255 / 12%); }
.pin[data-stale='true'] .ring { border-style: dashed; border-color: #8a8a8a;
  background: rgb(138 138 138 / 8%); }
.flash .ring { border: 2px solid #ffb020; background: rgb(255 176 32 / 14%);
  opacity: 0; transition: opacity 200ms ease; }
.flash[data-on='true'] .ring { opacity: 1; }
.hover .ring { border: 2px solid #4dd4ac; background: rgb(77 212 172 / 10%); }
.label { position: absolute; font: 600 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace;
  padding: 2px 6px; border-radius: 4px; color: #0b0e13; background: #7c6bff;
  white-space: nowrap; transform: translateY(-100%); }
.hover .label { background: #4dd4ac; }
.flash .label { background: #ffb020; }
@media (prefers-reduced-motion: reduce) {
  .ring, .flash .ring { transition: none; }
}
`

function createRing(doc: Document): Ring {
  const root = doc.createElement('div')
  root.className = 'ring-root'
  const box = doc.createElement('div')
  box.className = 'ring'
  const label = doc.createElement('div')
  label.className = 'label'
  root.append(box, label)
  return { root, box, label }
}

function createLayer(doc: Document, kind: 'hover' | 'pins' | 'flash'): HTMLDivElement {
  const el = doc.createElement('div')
  el.className = `layer ${kind}`
  return el
}

function place(ring: Ring, el: Element, pad = 2): void {
  const rect = el.getBoundingClientRect()
  ring.box.style.top = `${rect.top - pad}px`
  ring.box.style.left = `${rect.left - pad}px`
  ring.box.style.width = `${rect.width + pad * 2}px`
  ring.box.style.height = `${rect.height + pad * 2}px`
  ring.label.style.top = `${rect.top - pad}px`
  ring.label.style.left = `${rect.left - pad}px`
}

function labelFor(el: Element): string {
  const tag = el.tagName.toLowerCase()
  const first = el.classList.item(0)
  return first ? `${tag}.${first}` : tag
}

/**
 * Shadow-root overlay: hover ring, numbered pins, one flash ring. Positions are
 * recomputed from the live layout on every tracking event rather than trusted
 * from pick time, so a page that reflows does not leave stale boxes behind.
 */
export function createOverlay(options: OverlayOptions = {}): Overlay {
  const doc = options.doc ?? document
  const view = doc.defaultView
  const host = doc.createElement('div')
  host.setAttribute(OVERLAY_HOST_ATTR, '')
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483646'

  const shadow = host.attachShadow({ mode: 'open' })
  const style = doc.createElement('style')
  style.textContent = RING_CSS
  const hoverLayer = createLayer(doc, 'hover')
  const pinLayer = createLayer(doc, 'pins')
  const flashLayer = createLayer(doc, 'flash')
  shadow.append(style, hoverLayer, pinLayer, flashLayer)
  doc.documentElement.appendChild(host)

  const hoverRing = createRing(doc)
  hoverLayer.appendChild(hoverRing.root)
  hoverRing.root.style.display = 'none'

  const flashRing = createRing(doc)
  flashLayer.appendChild(flashRing.root)
  flashLayer.style.display = 'none'

  const pins = new Map<string, Pin>()
  let flashSelector: string | undefined
  let flashTimer: ReturnType<typeof setTimeout> | undefined
  let staleSnapshot: string[] = []
  let rafId = 0
  let tracking = false
  let observer: MutationObserver | undefined
  let resizeObserver: ResizeObserver | undefined

  function repositionAll(): void {
    rafId = 0
    for (const pin of pins.values()) {
      if (pin.el && pin.el.isConnected)
        place(pin.ring, pin.el)
    }
    if (flashSelector) {
      const el = doc.querySelector(flashSelector)
      if (el)
        place(flashRing, el)
    }
  }

  function scheduleReposition(): void {
    if (rafId !== 0)
      return
    rafId = requestAnimationFrame(repositionAll)
  }

  function markStale(pin: Pin, stale: boolean): void {
    if (pin.stale === stale)
      return
    pin.stale = stale
    pin.ring.root.dataset.stale = String(stale)
    pin.ring.label.textContent = pin.number > 0 ? `${pin.number}` : ''
    publishStale()
  }

  function publishStale(): void {
    const next = [...pins.values()].filter(pin => pin.stale).map(pin => pin.id)
    const changed = next.length !== staleSnapshot.length || next.some((id, i) => id !== staleSnapshot[i])
    if (!changed)
      return
    staleSnapshot = next
    options.onStaleChange?.(next)
  }

  function revalidate(): void {
    scheduleReposition()
    for (const pin of pins.values()) {
      if (pin.el && pin.el.isConnected) {
        markStale(pin, false)
        continue
      }
      // The node may have been replaced by an identical one: try the selector
      // again before calling it gone.
      const found = pin.selector ? doc.querySelector(pin.selector) : null
      if (found) {
        pin.el = found
        place(pin.ring, found)
        markStale(pin, false)
      }
      else {
        markStale(pin, true)
      }
    }
  }

  function onViewportChange(): void {
    revalidate()
    scheduleReposition()
  }

  function attachTracking(): void {
    if (tracking || !view)
      return
    tracking = true
    view.addEventListener('scroll', onViewportChange, { capture: true, passive: true })
    view.addEventListener('resize', onViewportChange, { passive: true })
    resizeObserver = new ResizeObserver(scheduleReposition)
    resizeObserver.observe(doc.documentElement)
    observer = new MutationObserver(revalidate)
    if (doc.body)
      observer.observe(doc.body, { childList: true, subtree: true })
  }

  function detachTracking(): void {
    if (!tracking || !view)
      return
    tracking = false
    view.removeEventListener('scroll', onViewportChange, { capture: true } as EventListenerOptions)
    view.removeEventListener('resize', onViewportChange)
    resizeObserver?.disconnect()
    resizeObserver = undefined
    observer?.disconnect()
    observer = undefined
  }

  function syncTracking(): void {
    if (pins.size > 0 || flashSelector)
      attachTracking()
    else
      detachTracking()
  }

  function setPins(next: PinSpec[]): void {
    const keep = new Set(next.map(pin => pin.id))
    for (const [id, pin] of pins) {
      if (keep.has(id))
        continue
      pin.ring.root.remove()
      pins.delete(id)
    }

    for (const spec of next) {
      const el = doc.querySelector(spec.selector)
      const existing = pins.get(spec.id)
      if (existing) {
        existing.selector = spec.selector
        existing.number = spec.number
        existing.el = el
        existing.ring.label.textContent = String(spec.number)
        if (el)
          place(existing.ring, el)
        markStale(existing, el === null)
        continue
      }

      const ring = createRing(doc)
      ring.root.dataset.pinId = spec.id
      ring.root.dataset.stale = 'false'
      ring.label.textContent = String(spec.number)
      pinLayer.appendChild(ring.root)
      const pin: Pin = { id: spec.id, selector: spec.selector, number: spec.number, el, ring, stale: false }
      pins.set(spec.id, pin)
      if (el) {
        place(ring, el)
      }
      else {
        markStale(pin, true)
      }
    }

    publishStale()
    syncTracking()
    scheduleReposition()
  }

  function showHover(el: Element | null): void {
    if (!el) {
      hoverRing.root.style.display = 'none'
      return
    }
    hoverRing.root.style.display = ''
    hoverRing.label.textContent = labelFor(el)
    place(hoverRing, el)
  }

  function flash(selector: string): void {
    const el = doc.querySelector(selector)
    if (!el)
      return
    if (flashTimer)
      clearTimeout(flashTimer)
    flashLayer.style.display = ''
    flashSelector = selector
    flashLayer.dataset.on = 'true'
    place(flashRing, el)
    const reduced = view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    el.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' })
    // The ring is a pointer, not a state: it goes away on its own.
    flashTimer = setTimeout(clearFlash, 3000)
    syncTracking()
  }

  function clearFlash(): void {
    if (flashTimer) {
      clearTimeout(flashTimer)
      flashTimer = undefined
    }
    flashLayer.style.display = 'none'
    flashSelector = undefined
    flashLayer.dataset.on = 'false'
    syncTracking()
  }

  function destroy(): void {
    detachTracking()
    if (rafId !== 0)
      cancelAnimationFrame(rafId)
    host.remove()
  }

  return {
    setPins,
    showHover,
    flash,
    clearFlash,
    staleIds: () => [...staleSnapshot],
    destroy,
  }
}
