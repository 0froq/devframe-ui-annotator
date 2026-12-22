// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { dragBounds, elementsInRegion } from '../src/client-script/region.ts'

const boxes = new Map<Element, DOMRect>()

function box(id: string, rect: { left: number, top: number, width: number, height: number }): HTMLElement {
  const el = document.createElement('div')
  el.id = id
  boxes.set(el, {
    x: rect.left,
    y: rect.top,
    left: rect.left,
    top: rect.top,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    width: rect.width,
    height: rect.height,
    toJSON: () => ({}),
  })
  document.body.appendChild(el)
  return el
}

function measure(el: Element): DOMRect {
  return boxes.get(el) ?? new DOMRect()
}

describe('a dragged rectangle', () => {
  it('is a click when the pointer barely moves', () => {
    expect(dragBounds({ x: 10, y: 10 }, { x: 12, y: 11 })).toBeUndefined()
  })

  it('normalises a drag that runs up and to the left', () => {
    expect(dragBounds({ x: 100, y: 80 }, { x: 40, y: 20 })).toEqual({
      x: 40,
      y: 20,
      width: 60,
      height: 60,
    })
  })

  it('keeps an element that is at least half inside and drops one only clipped', () => {
    const inside = box('inside', { left: 10, top: 10, width: 40, height: 40 })
    box('clipped', { left: 0, top: 0, width: 200, height: 80 })

    const found = elementsInRegion(document, { x: 0, y: 0, width: 100, height: 100 }, measure)

    expect(found).toContain(inside)
    expect(found.map(el => el.id)).not.toContain('clipped')
  })

  it('falls back to the smallest element containing the centre when nothing is half covered', () => {
    box('page', { left: 0, top: 0, width: 400, height: 400 })
    const card = box('card', { left: 50, top: 50, width: 200, height: 200 })

    const found = elementsInRegion(document, { x: 100, y: 100, width: 20, height: 20 }, measure)

    expect(found).toEqual([card])
  })
})
