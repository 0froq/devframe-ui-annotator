import type { ComponentInfo } from '../shared/types.ts'

/** Keys frameworks attach to a DOM node: Vue 3, Vue 2, React 17/18, React 19. */
const VUE_INSTANCE_KEYS = ['__vueParentComponent', '__vue__'] as const
const REACT_FIBER_PATTERN = /^__(?:reactFiber|reactInternalInstance)\$/

interface VueTypeShape {
  __name?: string
  name?: string
  __file?: string
  displayName?: string
}

interface VueInstanceShape {
  type?: VueTypeShape
  parent?: VueInstanceShape | null
  $options?: VueTypeShape
}

interface ReactFiberShape {
  type?: unknown
  return?: ReactFiberShape | null
  _debugSource?: { fileName?: string, lineNumber?: number }
  _debugOwner?: { _debugSource?: { fileName?: string, lineNumber?: number } } | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/**
 * A path short enough to read. A dev server reports the file it compiled.
 * For a dependency that is an absolute path through pnpm's virtual store, and
 * the package name is the part worth showing. For the app itself it is an
 * absolute path too, and the last few segments name the file.
 */
function sourcePath(file: string | undefined): string | undefined {
  if (!file)
    return undefined
  const marker = '/node_modules/'
  const at = file.lastIndexOf(marker)
  if (at !== -1)
    return file.slice(at + marker.length)
  const parts = file.split('/')
  return parts.length > 3 ? parts.slice(-3).join('/') : file
}

/** Name and source file a Vue component type exposes in a dev build. */
function fromVueType(type: VueTypeShape | undefined): ComponentInfo | undefined {
  const named = type?.__name ?? type?.name ?? type?.displayName
  const file = typeof type?.__file === 'string' ? sourcePath(type.__file) : undefined
  // A single-file component often carries only its path. The file name is the
  // name a person recognises it by, so it stands in when the type is unnamed.
  const fromFile = file?.split('/').pop()
  const name = (typeof named === 'string' && named.length > 0) ? named : fromFile
  if (!name)
    return undefined
  return file ? { name, file } : { name }
}

function resolveVue(el: Element): ComponentInfo | undefined {
  for (const key of VUE_INSTANCE_KEYS) {
    // SAFETY: Vue installs these keys on real DOM nodes at runtime; TypeScript
    // has no declaration for them anywhere, so the read is unchecked by design.
    let instance = (el as unknown as Record<string, unknown>)[key]
    while (isRecord(instance)) {
      const shape = instance as VueInstanceShape
      const found = fromVueType(shape.type) ?? fromVueType(shape.$options)
      if (found)
        return found
      instance = shape.parent
    }
  }
  return undefined
}

/** Nearest function or class component up the fiber tree. */
function resolveReact(el: Element): ComponentInfo | undefined {
  const keys = Object.keys(el)
  const fiberKey = keys.find(key => REACT_FIBER_PATTERN.test(key))
  if (!fiberKey)
    return undefined

  // SAFETY: React attaches a fiber under a randomly suffixed key found above;
  // the shape is ours to keep in sync with React's debug fields, not the DOM's.
  let fiber: ReactFiberShape | null | undefined = (el as unknown as Record<string, ReactFiberShape>)[fiberKey]
  while (fiber) {
    const type = fiber.type
    if (typeof type === 'function') {
      const named = type as { displayName?: string, name?: string }
      const name = named.displayName || named.name
      if (name) {
        // Only dev builds carry `_debugSource`; a production fiber has neither.
        const source = fiber._debugSource ?? fiber._debugOwner?._debugSource
        const file = sourcePath(source?.fileName)
        const line = source?.lineNumber
        if (file && typeof line === 'number')
          return { name, file, line }
        return file ? { name, file } : { name }
      }
    }
    fiber = fiber.return ?? undefined
  }
  return undefined
}

/**
 * Component identity for a picked element. Both frameworks attach debug state
 * to the DOM node in dev builds only; in production this returns `undefined`
 * rather than guessing from the tag name.
 */
export function resolveComponent(el: Element): ComponentInfo | undefined {
  return resolveVue(el) ?? resolveReact(el)
}
