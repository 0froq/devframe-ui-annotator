// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { buildSelectorChain, captureTarget, describeElement, isStableId, trimmedHtml } from '../src/client-script/capture.ts'

function mount(html: string): void {
  // Parsed rather than assigned to innerHTML: a fixture string is still a string
  // assignment the XSS rule cannot tell apart from production code.
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  document.body.replaceChildren(...Array.from(parsed.body.childNodes))
}

beforeEach(() => {
  mount('')
})

describe('selector chain', () => {
  it('prefers a test attribute over everything else', () => {
    mount('<div id="root"><button id="submit" data-testid="submit-btn" class="primary">Go</button></div>')
    const button = document.querySelector('button')!

    expect(buildSelectorChain(button)[0]).toBe('[data-testid="submit-btn"]')
  })

  it('rejects a generated id and keeps going', () => {
    mount('<div id="root"><input id=":r1:" class="field"></div>')
    const input = document.querySelector('input')!

    expect(isStableId(':r1:')).toBe(false)
    expect(buildSelectorChain(input)).not.toContain('#:r1:')
    expect(buildSelectorChain(input)[0]?.startsWith('#root')).toBe(true)
  })

  it('falls back to a scoped nth-of-type path when nothing is labelled', () => {
    mount('<main><ul><li>one</li><li>two</li></ul></main>')
    const second = document.querySelectorAll('li')[1]!

    const chain = buildSelectorChain(second)
    expect(chain[0]).toBe('li:nth-of-type(2)')
    expect(document.querySelector(chain[0]!)).toBe(second)
  })

  it('keeps a candidate that still resolves after the node is replaced', () => {
    mount('<div id="root"><section><p data-slot="a">first</p><p data-slot="b">second</p></section></div>')
    const before = document.querySelector('p[data-slot="b"]')!
    const chain = buildSelectorChain(before)

    // A re-render swaps the node but keeps the markup.
    const replacement = document.createElement('p')
    replacement.setAttribute('data-slot', 'b')
    replacement.textContent = 'second again'
    before.replaceWith(replacement)

    const survivors = chain.filter(selector => document.querySelector(selector) === replacement)
    expect(survivors.length).toBeGreaterThan(0)
    expect(survivors[0]).toBe(chain[0])
  })

  it('never returns an empty chain', () => {
    mount('<div><span>bare</span></div>')
    expect(buildSelectorChain(document.querySelector('span')!).length).toBeGreaterThan(0)
  })
})

describe('captureTarget', () => {
  it('captures the selector, label, box and capped markup', () => {
    mount('<div id="root"><button class="primary wide" data-testid="go">Go <b>now</b></button></div>')
    const target = captureTarget(document.querySelector('button')!, { maxHtmlChars: 24 })

    expect(target.selector).toBe('[data-testid="go"]')
    expect(target.selectorChain[0]).toBe(target.selector)
    expect(target.tagName).toBe('button')
    expect(target.description).toBe('button.primary.wide')
    expect(target.boundingBox).toEqual({ x: 0, y: 0, width: 0, height: 0 })
    expect(target.outerHTML.length).toBe(25)
    expect(target.outerHTML.endsWith('…')).toBe(true)
  })

  it('collapses whitespace in the captured markup', () => {
    mount(`<div id="root">
      <p>one   two</p>
    </div>`)
    const target = captureTarget(document.querySelector('p')!, { maxHtmlChars: 200 })

    expect(target.outerHTML).toBe('<p>one two</p>')
  })
})

describe('describeElement', () => {
  it('shows the tag alone when there are no classes', () => {
    mount('<div><span>x</span></div>')
    expect(describeElement(document.querySelector('span')!)).toBe('span')
  })

  it('keeps the label short', () => {
    mount('<div><button class="a b c d">x</button></div>')
    expect(describeElement(document.querySelector('button')!)).toBe('button.a.b')
  })
})

describe('trimmedHtml', () => {
  it('leaves short markup alone', () => {
    mount('<div><i>x</i></div>')
    expect(trimmedHtml(document.querySelector('i')!)).toBe('<i>x</i>')
  })
})
