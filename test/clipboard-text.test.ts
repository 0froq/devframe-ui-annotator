// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import type { Draft } from '../src/client-script/annotate-ui.ts'
import { formatDrafts } from '../src/client-script/clipboard-text.ts'

function draft(overrides: Partial<Draft> = {}): Draft {
  return {
    id: 'd1',
    number: 1,
    comment: '这个按钮悬停时会跳',
    target: {
      selector: '[data-testid="save"]',
      selectorChain: ['[data-testid="save"]'],
      tagName: 'button',
      description: 'button',
      boundingBox: { x: 0, y: 0, width: 10, height: 10 },
      outerHTML: '<button data-testid="save">Save</button>',
      component: { name: 'SaveButton', file: 'src/components/SaveButton.vue', line: 12 },
    },
    ...overrides,
  }
}

describe('copied annotation text', () => {
  it('writes one note as the plain text a person pastes to an agent', () => {
    expect(formatDrafts([draft()], '/settings')).toBe([
      '批注: 这个按钮悬停时会跳',
      'selector: [data-testid="save"]',
      '组件: SaveButton src/components/SaveButton.vue:12',
      '路由: /settings',
      'outerHTML: <button data-testid="save">Save</button>',
    ].join('\n'))
  })

  it('drops the component line when the element has no component', () => {
    const note = draft()
    delete note.target.component
    const text = formatDrafts([note], '/')
    expect(text).not.toContain('组件:')
    expect(text).toContain('outerHTML: <button data-testid="save">Save</button>')
  })

  it('separates several notes with a line of dashes', () => {
    const second = draft({
      id: 'd2',
      number: 2,
      comment: '标题太小',
    })
    delete second.target.component
    const text = formatDrafts([draft(), second], '/settings')
    const blocks = text.split('\n---\n')
    expect(blocks).toHaveLength(2)
    expect(blocks[1]).toContain('批注: 标题太小')
  })
})
