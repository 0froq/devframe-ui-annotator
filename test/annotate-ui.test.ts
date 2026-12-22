// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clickOnDock, createAnnotateUi } from '../src/client-script/annotate-ui.ts'

const open: { destroy: () => void }[] = []

function button(id = 'save'): HTMLButtonElement {
  const el = document.createElement('button')
  el.id = id
  el.textContent = 'Save'
  document.body.appendChild(el)
  return el
}

function click(el: Element, x = 10, y = 10): void {
  // happy-dom's elementFromPoint returns the last body child, which is the
  // element just clicked, so the dock check would read it as the dock.
  vi.spyOn(document, 'elementFromPoint').mockReturnValue(el)
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y }))
}

/** happy-dom has no layout, so elementFromPoint cannot answer. Return the topmost body child. */
function hitTest(): Element | null {
  return document.body.lastElementChild
}

afterEach(() => {
  while (open.length > 0)
    open.pop()!.destroy()
  document.body.replaceChildren()
})

describe('a click over the dock', () => {
  it('is the dock when the event path reaches the dock, and the page otherwise', () => {
    const dock = document.createElement('div')
    dock.id = 'devframes-anchor'
    const page = document.createElement('section')

    expect(clickOnDock([page, dock])).toBe(true)
    expect(clickOnDock([page, document.body])).toBe(false)
  })
})

describe('annotation mode', () => {
  it('does nothing to the page until it starts', () => {
    const ui = createAnnotateUi({ hitTest })
    open.push(ui)

    expect(document.querySelector('[data-ui-annotator-ui]')).toBeNull()
    expect(ui.active()).toBe(false)
  })

  it('draws on the page and stays out of the layout', () => {
    const ui = createAnnotateUi({ hitTest })
    open.push(ui)
    ui.start()

    const host = document.querySelector('[data-ui-annotator-ui]')
    expect(host).not.toBeNull()
    expect(host?.shadowRoot?.querySelector('.bar')).toBeNull()
  })

  it('lets a click mark an element and keeps the app from seeing it', () => {
    const seen = vi.fn()
    const el = button()
    el.addEventListener('click', seen)
    const ui = createAnnotateUi({ hitTest })
    open.push(ui)
    ui.start()

    click(el)

    expect(seen).not.toHaveBeenCalled()
    expect(ui.active()).toBe(true)
    const root = document.querySelector('[data-ui-annotator-ui]')!.shadowRoot!
    expect(root.querySelector('textarea')).not.toBeNull()
    expect((root.querySelector('.picked') as HTMLElement).style.display).not.toBe('none')

    document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 40, clientY: 40 }))

    expect((root.querySelector('.hover') as HTMLElement).style.display).toBe('none')
  })

  it('steps badges apart when marked elements share a corner', () => {
    const corner = { x: 0, y: 0, top: 0, left: 0, right: 40, bottom: 20, width: 40, height: 20, toJSON() { return {} } } as DOMRect
    const boxes = [button('a'), button('b'), button('c')]
    for (const box of boxes)
      box.getBoundingClientRect = () => corner
    let next = 0
    const ui = createAnnotateUi({ hitTest: () => boxes[next] ?? null })
    open.push(ui)
    ui.start()

    const root = document.querySelector('[data-ui-annotator-ui]')!.shadowRoot!
    for (const box of boxes) {
      click(box)
      const input = root.querySelector('textarea')!
      input.value = box.id
      input.dispatchEvent(new Event('input'))
      ;[...root.querySelectorAll('button')].find(item => item.textContent === 'Keep')!.click()
      next += 1
    }

    // The shared corner sits above the viewport, so the three badges would be
    // cut off. One arrow at that edge stands in for all of them.
    const shown = [...root.querySelectorAll('.num')].filter(num => (num as HTMLElement).style.display !== 'none')
    expect(shown).toHaveLength(0)
    expect(root.querySelectorAll('.edge')).toHaveLength(1)
  })

  it('points at a note that scrolled off the top instead of pinning its badge', () => {
    const el = button()
    el.getBoundingClientRect = () => ({ x: 40, y: -80, top: -80, left: 40, right: 120, bottom: -40, width: 80, height: 40, toJSON() { return {} } })
    const ui = createAnnotateUi({ hitTest: () => el })
    open.push(ui)
    ui.start()

    const root = document.querySelector('[data-ui-annotator-ui]')!.shadowRoot!
    click(el)
    const input = root.querySelector('textarea')!
    input.value = 'off the top'
    input.dispatchEvent(new Event('input'))
    ;[...root.querySelectorAll('button')].find(item => item.textContent === 'Keep')!.click()

    const badge = root.querySelector('.num') as HTMLElement
    expect(badge.style.display).toBe('none')
    const edge = root.querySelector('.edge') as HTMLElement
    expect(edge).not.toBeNull()
    expect(edge.classList.contains('up')).toBe(true)
    expect(Number.parseFloat(edge.style.top)).toBe(0)

    edge.click()
    expect(root.querySelector('.notes .text')?.textContent).toBe('off the top')
  })

  it('steps a second badge on the same element aside from the first', () => {
    const el = button()
    el.getBoundingClientRect = () => ({ x: 30, y: 30, top: 30, left: 30, right: 90, bottom: 60, width: 60, height: 30, toJSON() { return {} } })
    const ui = createAnnotateUi({ hitTest: () => el })
    open.push(ui)
    ui.start()

    const root = document.querySelector('[data-ui-annotator-ui]')!.shadowRoot!
    for (const text of ['first', 'second']) {
      click(el)
      const input = root.querySelector('textarea')!
      input.value = text
      input.dispatchEvent(new Event('input'))
      ;[...root.querySelectorAll('button')].find(item => item.textContent === 'Keep')!.click()
    }

    // Both notes stay visible. The second badge sits to the right of the first.
    const nums = [...root.querySelectorAll('.num')] as HTMLElement[]
    expect(nums.map(num => num.textContent)).toEqual(['1', '2'])
    expect(Number.parseFloat(nums[1]?.style.left ?? '0')).toBeGreaterThan(Number.parseFloat(nums[0]?.style.left ?? '0'))
  })

  it('deletes one note from the badge tooltip and leaves the other numbered as it was', () => {
    const el = button()
    const ui = createAnnotateUi({ hitTest: () => el })
    open.push(ui)
    ui.start()

    const root = document.querySelector('[data-ui-annotator-ui]')!.shadowRoot!
    for (const text of ['first', 'second']) {
      click(el)
      const input = root.querySelector('textarea')!
      input.value = text
      input.dispatchEvent(new Event('input'))
      ;[...root.querySelectorAll('button')].find(item => item.textContent === 'Keep')!.click()
    }

    root.querySelector('.num')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    const rows = [...root.querySelectorAll('.notes li')]
    expect(rows.map(row => row.querySelector('span')?.textContent)).toEqual(['1', '2'])
    rows[0]?.querySelector('button')?.click()

    expect(ui.drafts().map(draft => draft.comment)).toEqual(['second'])
    expect([...root.querySelectorAll('.num')].map(num => num.textContent)).toEqual(['2'])
  })

  it('closes the note list when the page is clicked outside it', () => {
    const el = button()
    const ui = createAnnotateUi({ hitTest: () => el })
    open.push(ui)
    ui.start()

    const root = document.querySelector('[data-ui-annotator-ui]')!.shadowRoot!
    click(el)
    const input = root.querySelector('textarea')!
    input.value = 'keep me'
    input.dispatchEvent(new Event('input'))
    ;[...root.querySelectorAll('button')].find(item => item.textContent === 'Keep')!.click()

    root.querySelector('.num')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(root.querySelector('.notes')).not.toBeNull()

    root.querySelector('.notes')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(root.querySelector('.notes')).not.toBeNull()

    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }))
    expect(root.querySelector('.notes')).toBeNull()
    expect(root.querySelector('textarea')).toBeNull()
  })

  it('closes the note list on an outside click after annotation mode ends', () => {
    const el = button()
    const ui = createAnnotateUi({ hitTest: () => el })
    open.push(ui)
    ui.start()

    const root = document.querySelector('[data-ui-annotator-ui]')!.shadowRoot!
    click(el)
    const input = root.querySelector('textarea')!
    input.value = 'keep me'
    input.dispatchEvent(new Event('input'))
    ;[...root.querySelectorAll('button')].find(item => item.textContent === 'Keep')!.click()

    ui.stop()
    root.querySelector('.num')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(root.querySelector('.notes')).not.toBeNull()

    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }))
    expect(root.querySelector('.notes')).toBeNull()
  })

  it('keeps a note on the page, then copies every kept note', async () => {
    let resolveCopy: () => void = () => {}
    const copied = vi.fn((_drafts: { comment: string }[]) => new Promise<void>((resolve) => {
      resolveCopy = resolve
    }))
    const el = button()
    const other = button('other')
    const ui = createAnnotateUi({
      copy: copied,
      hitTest: (_x, y) => y > 20 ? other : el,
    })
    open.push(ui)
    ui.start()
    click(el)

    const root = document.querySelector('[data-ui-annotator-ui]')!.shadowRoot!
    const input = root.querySelector('textarea')!
    input.value = 'make this quieter'
    input.dispatchEvent(new Event('input'))
    const keep = [...root.querySelectorAll('button')].find(b => b.textContent === 'Keep')!
    keep.click()

    expect(ui.drafts()).toHaveLength(1)
    expect(ui.drafts()[0]?.comment).toBe('make this quieter')
    const mark = root.querySelector('.mark') as HTMLElement
    expect(mark.querySelector('.num')?.textContent).toBe('1')
    expect(mark.classList.contains('lit')).toBe(false)
    mark.querySelector('.num')!.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }))
    expect(mark.classList.contains('lit')).toBe(true)
    mark.querySelector('.num')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(root.querySelector('.notes .text')?.textContent).toBe('make this quieter')
    // The next click is for another element. The open list would swallow it.
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }))

    other.getBoundingClientRect = () => ({ x: 0, y: 40, top: 40, left: 0, right: 80, bottom: 60, width: 80, height: 20, toJSON() { return {} } }) as DOMRect
    other.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 10, clientY: 50 }))
    const again = root.querySelector('textarea')!
    again.value = 'the next one'
    again.dispatchEvent(new Event('input'))
    ;[...root.querySelectorAll('button')].find(item => item.textContent === 'Keep')!.click()
    const nums = [...root.querySelectorAll('.num')] as HTMLElement[]
    // Each badge is placed in viewport coordinates, and the two do not overlap.
    expect(`${nums[0]?.style.left},${nums[0]?.style.top}`).not.toBe(`${nums[1]?.style.left},${nums[1]?.style.top}`)
    expect(nums[1]?.style.top).not.toBe('')

    await ui.copyAll()

    expect(copied).toHaveBeenCalledOnce()
    const copiedDrafts = copied.mock.calls[0]?.[0] ?? []
    expect(copiedDrafts[0]?.comment).toBe('make this quieter')
    // A copy still in flight keeps the notes. They go once it resolves.
    expect(ui.drafts()).toHaveLength(2)
    resolveCopy()
    await Promise.resolve()
    expect(ui.drafts()).toHaveLength(0)
    expect(ui.active()).toBe(true)
  })

  it('copies one note straight away and closes the box', async () => {
    const copied = vi.fn((_drafts: { comment: string }[]) => Promise.resolve())
    const ui = createAnnotateUi({ copy: copied, hitTest })
    open.push(ui)
    ui.start()
    click(button())

    const root = document.querySelector('[data-ui-annotator-ui]')!.shadowRoot!
    const input = root.querySelector('textarea')!
    input.value = 'copy this one'
    input.dispatchEvent(new Event('input'))
    ;[...root.querySelectorAll('button')].find(item => item.textContent === 'Copy')!.click()
    await Promise.resolve()

    expect(copied.mock.calls[0]?.[0]).toMatchObject([{ comment: 'copy this one' }])
    expect(root.querySelector('textarea')).toBeNull()
    expect(ui.drafts()).toHaveLength(0)
  })

  it('keeps the text in the box when the clipboard refuses', async () => {
    const ui = createAnnotateUi({
      copy: () => Promise.reject(new Error('denied')),
      hitTest,
    })
    open.push(ui)
    ui.start()
    click(button())

    const root = document.querySelector('[data-ui-annotator-ui]')!.shadowRoot!
    const input = root.querySelector('textarea')!
    input.value = 'try again'
    input.dispatchEvent(new Event('input'))
    ;[...root.querySelectorAll('button')].find(item => item.textContent === 'Copy')!.click()
    await Promise.resolve()
    await Promise.resolve()

    expect(input.value).toBe('try again')
    expect(root.querySelector('textarea')).toBe(input)
  })

  it('keeps the open note on its shortcut', () => {
    const ui = createAnnotateUi({ hitTest })
    open.push(ui)
    ui.start()
    click(button())

    const root = document.querySelector('[data-ui-annotator-ui]')!.shadowRoot!
    const input = root.querySelector('textarea')!
    input.value = 'kept by key'
    input.dispatchEvent(new Event('input'))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true }))

    expect(ui.drafts()[0]?.comment).toBe('kept by key')
    expect(root.querySelector('textarea')).toBeNull()
  })

  it('drops a composer without saving when cancelled', () => {
    const ui = createAnnotateUi({ hitTest })
    open.push(ui)
    ui.start()
    click(button())

    const root = document.querySelector('[data-ui-annotator-ui]')!.shadowRoot!
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))

    expect(root.querySelector('textarea')).toBeNull()
    expect(ui.drafts()).toHaveLength(0)
  })

  it('leaves on Escape when no composer is open', () => {
    const ui = createAnnotateUi({ hitTest })
    open.push(ui)
    ui.start()

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))

    expect(ui.active()).toBe(false)
  })
})
