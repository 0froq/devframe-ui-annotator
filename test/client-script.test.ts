// @vitest-environment happy-dom
import type { PageScript } from '../src/client-script/page-script.ts'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AnnotationTarget, PinSpec } from '../src/shared/types.ts'
import type { Overlay } from '../src/client-script/overlay.ts'
import type { Picker, PickerOptions } from '../src/client-script/picker.ts'
import { createAnnotatePageScript } from '../src/client-script/page-script.ts'

interface Emitted {
  name: string
  args: unknown[]
}

function makeChannel(): { emit: (name: string, ...args: unknown[]) => void, emitted: Emitted[] } {
  const emitted: Emitted[] = []
  return {
    emitted,
    emit: (name, ...args) => {
      emitted.push({ name, args })
    },
  }
}

function makeOverlay(): Overlay & { calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    setPins: (pins: PinSpec[]) => calls.push(`setPins:${pins.length}`),
    showHover: () => calls.push('showHover'),
    flash: (selector: string) => calls.push(`flash:${selector}`),
    clearFlash: () => calls.push('clearFlash'),
    staleIds: () => [],
    destroy: () => calls.push('destroy'),
  }
}

function makePickerFactory() {
  const state: { options?: PickerOptions, started: number, stopped: number } = { started: 0, stopped: 0 }
  const factory = (options: PickerOptions): Picker => {
    state.options = options
    return {
      start: () => {
        state.started++
      },
      stop: () => {
        state.stopped++
      },
      active: () => state.started > state.stopped,
    }
  }
  return { factory, state }
}

const target: AnnotationTarget = {
  selector: '#go',
  selectorChain: ['#go'],
  tagName: 'button',
  description: 'button',
  boundingBox: { x: 0, y: 0, width: 10, height: 10 },
  outerHTML: '<button id="go">Go</button>',
}

const open: PageScript[] = []

/** Every script this file builds is disposed, so no listener outlives its test. */
function pageScript(options: Parameters<typeof createAnnotatePageScript>[0]): PageScript {
  const script = createAnnotatePageScript(options)
  open.push(script)
  return script
}

beforeEach(() => {
  document.body.replaceChildren()
  document.querySelector('[data-ui-annotator-status]')?.remove()
})

afterEach(() => {
  while (open.length > 0)
    open.pop()!.dispose()
  document.body.replaceChildren()
})

describe('channel wiring', () => {
  it('starts the picker and announces the mode', () => {
    const picker = makePickerFactory()
    const script = pageScript({ overlay: makeOverlay(), pickerFactory: picker.factory })

    script.startPick()

    expect(picker.state.started).toBe(1)
    expect(document.querySelector('[data-ui-annotator-status]')?.textContent)
      .toBe('Picking an element, press Escape to cancel')
  })

  it('forwards the pin set and the highlight calls to the overlay', () => {
    const overlay = makeOverlay()
    const script = pageScript({ overlay, pickerFactory: makePickerFactory().factory })

    script.setPins([{ id: 'a', selector: '#go', number: 1 }])
    script.highlight('#go')
    script.clearHighlight()

    expect(overlay.calls).toEqual(['setPins:1', 'flash:#go', 'clearFlash'])
  })

  it('emits the picked target with its component attached', () => {
    const channel = makeChannel()
    const picker = makePickerFactory()
    pageScript({ channel, overlay: makeOverlay(), pickerFactory: picker.factory })

    const el = document.createElement('button')
    Object.assign(el, { __vueParentComponent: { type: { __name: 'SubmitButton' }, parent: null } })
    picker.state.options!.onPick!(target, el)

    expect(channel.emitted).toEqual([
      { name: 'picked', args: [{ ...target, component: { name: 'SubmitButton' } }] },
    ])
    expect(document.querySelector('[data-ui-annotator-status]')?.textContent).toBe('')
  })

  it('emits a cancellation and clears the announcement', () => {
    const channel = makeChannel()
    const picker = makePickerFactory()
    const script = pageScript({ channel, overlay: makeOverlay(), pickerFactory: picker.factory })
    script.startPick()

    picker.state.options!.onCancel!()

    expect(channel.emitted.map(event => event.name)).toEqual(['pick-cancelled'])
    expect(document.querySelector('[data-ui-annotator-status]')?.textContent).toBe('')
  })

  it('reports a route change once per navigation', () => {
    const channel = makeChannel()
    pageScript({ channel, overlay: makeOverlay(), pickerFactory: makePickerFactory().factory })

    window.history.pushState({}, '', '/second')
    window.history.pushState({}, '', '/second')

    expect(channel.emitted).toEqual([{ name: 'route-changed', args: ['/second'] }])
  })

  it('hands hover updates to the overlay', () => {
    const overlay = makeOverlay()
    const picker = makePickerFactory()
    createAnnotatePageScript({ overlay, pickerFactory: picker.factory })
    const el = document.createElement('div')

    picker.state.options!.onHover!(el)

    expect(overlay.calls).toContain('showHover')
  })

  it('picks elements itself when the page has no Vue inspect', async () => {
    const starts: Array<{ pick?: boolean } | undefined> = []
    pageScript({
      overlay: makeOverlay(),
      pickerFactory: makePickerFactory().factory,
      ui: {
        start: mode => starts.push(mode),
        compose: () => {},
        stop: () => {},
        active: () => false,
        drafts: () => [],
        copyAll: () => Promise.resolve(),
        keep: () => {},
        copyCurrent: () => {},
        destroy: () => {},
      },
    }).startAnnotating()

    await new Promise(resolve => setTimeout(resolve, 0))

    expect(starts).toEqual([undefined])
  })
})
