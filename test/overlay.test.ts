// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createOverlay, OVERLAY_HOST_ATTR } from '../src/client-script/overlay.ts'

class NoopResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

function host(): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[${OVERLAY_HOST_ATTR}]`)
  if (!el)
    throw new Error('overlay host missing')
  return el
}

function shadow(): ShadowRoot {
  const root = host().shadowRoot
  if (!root)
    throw new Error('overlay shadow root missing')
  return root
}

function pinsIn(root: ShadowRoot): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('[data-pin-id]'))
}

function settle(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0))
}

function addBadge(id: string): HTMLElement {
  const el = document.createElement('button')
  el.id = id
  el.textContent = id
  document.body.appendChild(el)
  return el
}

beforeEach(() => {
  document.body.replaceChildren()
  vi.stubGlobal('ResizeObserver', NoopResizeObserver)
  Element.prototype.scrollIntoView = vi.fn()
})

afterEach(() => {
  document.querySelector(`[${OVERLAY_HOST_ATTR}]`)?.remove()
  vi.unstubAllGlobals()
})

describe('structure', () => {
  it('mounts one host with a shadow root and three layers', () => {
    createOverlay()

    expect(document.querySelectorAll(`[${OVERLAY_HOST_ATTR}]`).length).toBe(1)
    expect(host().getAttribute('aria-hidden')).toBe('true')
    expect(shadow().querySelectorAll('.layer').length).toBe(3)
  })

  it('ships a reduced-motion rule inside the shadow root', () => {
    createOverlay()

    expect(shadow().querySelector('style')?.textContent).toContain('prefers-reduced-motion: reduce')
  })
})

describe('pins', () => {
  it('draws one numbered ring per pin', () => {
    addBadge('one')
    addBadge('two')
    const overlay = createOverlay()

    overlay.setPins([
      { id: 'a', selector: '#one', number: 1 },
      { id: 'b', selector: '#two', number: 2 },
    ])

    const rings = pinsIn(shadow())
    expect(rings.length).toBe(2)
    expect(rings.map(ring => ring.querySelector('.label')?.textContent)).toEqual(['1', '2'])
  })

  it('replaces the whole set on the next call', () => {
    addBadge('one')
    addBadge('two')
    const overlay = createOverlay()

    overlay.setPins([{ id: 'a', selector: '#one', number: 1 }])
    overlay.setPins([{ id: 'b', selector: '#two', number: 2 }])

    expect(pinsIn(shadow()).map(ring => ring.dataset.pinId)).toEqual(['b'])
  })

  it('marks a pin stale once its element leaves the page', async () => {
    const badge = addBadge('gone')
    const onStaleChange = vi.fn()
    const overlay = createOverlay({ onStaleChange })
    overlay.setPins([{ id: 'a', selector: '#gone', number: 1 }])

    badge.remove()
    await settle()

    expect(pinsIn(shadow())[0]?.dataset.stale).toBe('true')
    expect(overlay.staleIds()).toEqual(['a'])
    expect(onStaleChange).toHaveBeenLastCalledWith(['a'])
  })

  it('rebinds instead of going stale when the selector matches a new node', async () => {
    const badge = addBadge('swap')
    const overlay = createOverlay()
    overlay.setPins([{ id: 'a', selector: '#swap', number: 1 }])

    badge.remove()
    addBadge('swap')
    await settle()

    expect(overlay.staleIds()).toEqual([])
    expect(pinsIn(shadow())[0]?.dataset.stale).toBe('false')
  })

  it('starts a pin stale when the selector matches nothing', () => {
    const overlay = createOverlay()

    overlay.setPins([{ id: 'a', selector: '#missing', number: 1 }])

    expect(overlay.staleIds()).toEqual(['a'])
  })

  it('detaches tracking when the pin set empties', () => {
    addBadge('one')
    const remove = vi.spyOn(window, 'removeEventListener')
    const overlay = createOverlay()

    overlay.setPins([{ id: 'a', selector: '#one', number: 1 }])
    overlay.setPins([])

    expect(remove.mock.calls.some(([type]) => type === 'scroll')).toBe(true)
  })
})

describe('hover and flash', () => {
  it('labels the hover ring with the element tag and first class', () => {
    const el = document.createElement('button')
    el.className = 'primary wide'
    document.body.appendChild(el)
    const overlay = createOverlay()

    overlay.showHover(el)

    expect(shadow().querySelector('.hover .label')?.textContent).toBe('button.primary')
  })

  it('hides the hover ring when the pointer leaves the page', () => {
    const overlay = createOverlay()
    const ring = shadow().querySelector<HTMLElement>('.hover .ring-root')!

    overlay.showHover(null)

    expect(ring.style.display).toBe('none')
  })

  it('scrolls to the flashed element with reduced motion respected', () => {
    const el = addBadge('target')
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced-motion'), media: query }))
    const overlay = createOverlay()

    overlay.flash('#target')

    expect(el.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'auto' })
  })

  it('clears the flash ring on its own after three seconds', () => {
    vi.useFakeTimers()
    addBadge('target')
    const overlay = createOverlay()

    overlay.flash('#target')
    expect(shadow().querySelector<HTMLElement>('.flash')?.style.display).toBe('')

    vi.advanceTimersByTime(3000)
    expect(shadow().querySelector<HTMLElement>('.flash')?.style.display).toBe('none')
    vi.useRealTimers()
  })

  it('clears the flash ring', () => {
    addBadge('target')
    const overlay = createOverlay()

    overlay.flash('#target')
    overlay.clearFlash()

    expect(shadow().querySelector<HTMLElement>('.flash')?.style.display).toBe('none')
  })
})
