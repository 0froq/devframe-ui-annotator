// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPicker } from '../src/client-script/picker.ts'

function mountButton(id = 'target', label = 'Go'): HTMLButtonElement {
  const wrapper = document.createElement('div')
  wrapper.id = 'wrapper'
  const button = document.createElement('button')
  button.id = id
  button.textContent = label
  wrapper.appendChild(button)
  document.body.appendChild(wrapper)
  return button
}

function click(el: Element): MouseEvent {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 })
  el.dispatchEvent(event)
  return event
}

let cleanup: (() => void) | undefined

beforeEach(() => {
  document.body.replaceChildren()
})

afterEach(() => {
  cleanup?.()
  cleanup = undefined
})

describe('picking', () => {
  it('never lets the confirming click reach the app', () => {
    const button = mountButton()
    const appHandler = vi.fn()
    button.addEventListener('click', appHandler)
    document.getElementById('wrapper')!.addEventListener('click', appHandler)

    const picker = createPicker({ hitTest: () => button })
    cleanup = () => picker.stop()
    picker.start()
    click(button)

    expect(appHandler).not.toHaveBeenCalled()
  })

  it('picks the element under the pointer, not the event target', () => {
    const button = mountButton()
    const other = document.createElement('span')
    document.body.appendChild(other)
    const onPick = vi.fn()

    const picker = createPicker({ hitTest: () => button, onPick: () => onPick(button) })
    cleanup = () => picker.stop()
    picker.start()
    // The event is dispatched on a different node than the hit test returns.
    click(other)

    expect(onPick).toHaveBeenCalledOnce()
    expect(picker.active()).toBe(false)
  })

  it('reports the captured target, not the raw element', () => {
    const button = mountButton()
    const onPick = vi.fn()
    const picker = createPicker({ hitTest: () => button, onPick })
    cleanup = () => picker.stop()
    picker.start()

    click(button)

    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({
      selector: '#target',
      tagName: 'button',
      description: 'button',
    }), button)
  })

  it('stops picking and reports a cancellation on Escape', () => {
    const onCancel = vi.fn()
    const picker = createPicker({ hitTest: () => null, onCancel })
    cleanup = () => picker.stop()
    picker.start()

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))

    expect(onCancel).toHaveBeenCalledOnce()
    expect(picker.active()).toBe(false)
  })

  it('treats a right click as a cancellation', () => {
    const onCancel = vi.fn()
    const picker = createPicker({ hitTest: () => null, onCancel })
    cleanup = () => picker.stop()
    picker.start()

    document.body.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))

    expect(onCancel).toHaveBeenCalledOnce()
    expect(picker.active()).toBe(false)
  })

  it('walks into the deepest child while Alt is held', () => {
    const button = mountButton()
    const icon = document.createElement('svg')
    button.appendChild(icon)
    const requested: boolean[] = []

    const picker = createPicker({
      hitTest: (_x, _y, deep) => {
        requested.push(deep)
        return deep ? icon : button
      },
      onHover: () => {},
    })
    cleanup = () => picker.stop()
    picker.start()

    document.dispatchEvent(new PointerEvent('pointermove', { clientX: 5, clientY: 5, bubbles: true }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', bubbles: true }))
    document.dispatchEvent(new PointerEvent('pointermove', { clientX: 6, clientY: 6, bubbles: true }))

    expect(requested).toEqual([false, true])
  })

  it('leaves the app alone once picking stopped', () => {
    const button = mountButton()
    const appHandler = vi.fn()
    button.addEventListener('click', appHandler)

    const picker = createPicker({ hitTest: () => button })
    picker.start()
    picker.stop()
    click(button)

    expect(appHandler).toHaveBeenCalledOnce()
  })

  it('reports hover clearing when picking stops', () => {
    const button = mountButton()
    const onHover = vi.fn()
    const picker = createPicker({ hitTest: () => button, onHover })
    cleanup = () => picker.stop()
    picker.start()

    document.dispatchEvent(new PointerEvent('pointermove', { clientX: 3, clientY: 3, bubbles: true }))
    picker.stop()

    expect(onHover).toHaveBeenLastCalledWith(null)
  })
})
