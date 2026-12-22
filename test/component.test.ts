// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import type { ComponentInfo } from '../src/shared/types.ts'
import { resolveComponent } from '../src/client-script/component.ts'

function button(): HTMLElement {
  const el = document.createElement('button')
  el.textContent = 'Go'
  document.body.appendChild(el)
  return el
}

function attach(el: Element, key: string, value: unknown): void {
  Object.assign(el, { [key]: value })
}

beforeEach(() => {
  document.body.replaceChildren()
})

describe('Vue', () => {
  it('reads the component name and source file from the instance type', () => {
    const el = button()
    attach(el, '__vueParentComponent', {
      type: { __name: 'SubmitButton', __file: 'src/components/SubmitButton.vue' },
      parent: null,
    })

    expect(resolveComponent(el)).toEqual<ComponentInfo>({
      name: 'SubmitButton',
      file: 'src/components/SubmitButton.vue',
    })
  })

  it('drops the pnpm store prefix from a dependency path', () => {
    const el = button()
    const store = '/Users/oQ/code/0froq/nuxt-devtools/node_modules/.pnpm/nuxt-nightly@5.0.0/node_modules/nuxt-nightly/dist/app/components/nuxt-root.vue'
    attach(el, '__vueParentComponent', {
      type: { __name: 'nuxt-root', __file: store },
      parent: null,
    })

    expect(resolveComponent(el)).toEqual({
      name: 'nuxt-root',
      file: 'nuxt-nightly/dist/app/components/nuxt-root.vue',
    })
  })

  it('names a component from its file when the type has no name', () => {
    const el = button()
    attach(el, '__vueParentComponent', {
      type: { __file: '/Users/oQ/code/0froq/nuxt-devtools/packages/devtools/playground/app.vue' },
      parent: { type: { __name: 'nuxt-root', __file: '/x/node_modules/nuxt/dist/app/components/nuxt-root.vue' }, parent: null },
    })

    expect(resolveComponent(el)).toEqual({
      name: 'app.vue',
      file: 'devtools/playground/app.vue',
    })
  })

  it('walks up past an unnamed wrapper component', () => {
    const el = button()
    attach(el, '__vueParentComponent', {
      type: { __name: undefined },
      parent: { type: { __name: 'PrimaryButton' }, parent: null },
    })

    expect(resolveComponent(el)).toEqual({ name: 'PrimaryButton' })
  })

  it('supports the Vue 2 instance shape', () => {
    const el = button()
    attach(el, '__vue__', { $options: { name: 'LegacyButton' } })

    expect(resolveComponent(el)).toEqual({ name: 'LegacyButton' })
  })
})

describe('React', () => {
  it('takes the nearest function component and its dev source', () => {
    const el = button()
    const inner = { type: 'div', return: null }
    const host = {
      type: 'button',
      return: {
        type: function PrimaryButton() {},
        _debugSource: { fileName: 'src/PrimaryButton.tsx', lineNumber: 42 },
        return: inner,
      },
    }
    attach(el, '__reactFiber$abc123', host)

    expect(resolveComponent(el)).toEqual<ComponentInfo>({
      name: 'PrimaryButton',
      file: 'src/PrimaryButton.tsx',
      line: 42,
    })
  })

  it('returns the name alone in a production build without debug source', () => {
    const el = button()
    attach(el, '__reactFiber$abc123', {
      type: 'button',
      return: { type: function PlainButton() {}, return: null },
    })

    expect(resolveComponent(el)).toEqual({ name: 'PlainButton' })
  })
})

describe('nothing to read', () => {
  it('returns undefined for a plain element', () => {
    expect(resolveComponent(button())).toBeUndefined()
  })

  it('returns undefined when the instance has no name to give', () => {
    const el = button()
    attach(el, '__vueParentComponent', { type: {}, parent: null })

    expect(resolveComponent(el)).toBeUndefined()
  })
})
