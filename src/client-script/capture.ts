import type { AnnotationTarget, BoundingBox } from '../shared/types.ts'
import { DEFAULT_MAX_HTML_CHARS } from '../shared/base-path.ts'

/** Attributes whose value is a deliberate test hook. */
const STABLE_ATTRS = ['data-testid', 'data-test', 'data-cy']

/** How many class names the short label shows. */
const MAX_LABEL_CLASSES = 2

/**
 * Ids a framework or a build generates per render: `:r1:`, `headlessui-menu-3`,
 * `el-id-1234`, `ember1234`, or anything ending in a long run of digits.
 */
const GENERATED_ID = /^(?:[a-z]*-?\d{3,}|:r[0-9a-z]+:|headlessui-|radix-|mantine-|el-id-|rc_)/i

export interface CaptureOptions {
  /** Characters of `outerHTML` kept. Default `DEFAULT_MAX_HTML_CHARS`. */
  maxHtmlChars?: number
}

/** Quote one attribute value for a `[...]` selector. */
function quote(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

/** True when an id looks hand-written rather than generated per render. */
export function isStableId(id: string): boolean {
  return id.length > 0 && !GENERATED_ID.test(id)
}

/** Selector from a stable attribute, if the element carries one. */
function attrSelector(el: Element): string | undefined {
  for (const name of STABLE_ATTRS) {
    const value = el.getAttribute(name)
    if (value)
      return `[${name}=${quote(value)}]`
  }
  for (const { name, value } of Array.from(el.attributes)) {
    if (!name.startsWith('data-') || STABLE_ATTRS.includes(name))
      continue
    // Numeric values are usually generated indices, not author-chosen hooks.
    if (!value || /^\d+$/.test(value))
      continue
    return `[${name}=${quote(value)}]`
  }
  return undefined
}

/** `tag` plus up to two class names, for the hover chip and the pin list. */
export function describeElement(el: Element): string {
  const tag = el.tagName.toLowerCase()
  const classes = Array.from(el.classList).slice(0, MAX_LABEL_CLASSES)
  return classes.length > 0 ? `${tag}.${classes.join('.')}` : tag
}

/** Element's box in viewport coordinates. Not live: captured at pick time. */
export function boundingBoxOf(el: Element): BoundingBox {
  const rect = el.getBoundingClientRect()
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
}

/** `outerHTML`, whitespace-collapsed and capped. */
export function trimmedHtml(el: Element, maxChars: number = DEFAULT_MAX_HTML_CHARS): string {
  const html = el.outerHTML.replace(/\s+/g, ' ').trim()
  return html.length <= maxChars ? html : `${html.slice(0, maxChars)}…`
}

/**
 * One `tag:nth-of-type(n)` step per level, walking up to the nearest ancestor
 * that has an id or a stable attribute.
 */
/** True when the selector matches exactly one element. */
function isUnique(selector: string): boolean {
  try {
    return document.querySelectorAll(selector).length === 1
  }
  catch {
    return false
  }
}

/** Position of `el` among its siblings of the same tag. */
function stepOf(el: Element): string {
  const parent = el.parentElement
  if (!parent)
    return el.tagName.toLowerCase()
  const index = Array.from(parent.children).filter(child => child.tagName === el.tagName).indexOf(el) + 1
  return `${el.tagName.toLowerCase()}:nth-of-type(${index})`
}

/**
 * An `nth-of-type` path. When an ancestor carries an id or a stable attribute
 * the path is anchored to it. With nothing to anchor to, the shortest unique
 * suffix wins — a long path that is unique today breaks the moment the page
 * grows, so there is no point writing more of it than the page needs.
 */
function pathSelector(el: Element): string | undefined {
  const steps: string[] = []
  let current: Element | null = el

  while (current && current !== document.documentElement) {
    steps.unshift(stepOf(current))
    const parent: Element | null = current.parentElement
    if (!parent)
      break

    const parentId = parent.getAttribute('id')
    if (parentId && isStableId(parentId))
      return [`#${parentId}`, ...steps].join(' > ')

    const parentAttr = attrSelector(parent)
    if (parentAttr)
      return [parentAttr, ...steps].join(' > ')

    if (parent === document.body)
      break
    current = parent
  }

  // Nothing labelled above: shortest unique suffix, measured now.
  for (let start = steps.length - 1; start >= 0; start--) {
    const candidate = steps.slice(start).join(' > ')
    if (isUnique(candidate))
      return candidate
  }
  return steps.length > 0 ? steps.join(' > ') : undefined
}

/**
 * Ordered candidates, best first: stable attribute, hand-written id, a path
 * scoped to the nearest labelled ancestor, then the bare tag path.
 */
export function buildSelectorChain(el: Element): string[] {
  const chain: string[] = []
  const push = (selector: string | undefined) => {
    if (selector && !chain.includes(selector))
      chain.push(selector)
  }

  const attr = attrSelector(el)
  if (attr && isUnique(attr))
    push(attr)

  const id = el.getAttribute('id')
  if (id && isStableId(id) && isUnique(`#${id}`))
    push(`#${id}`)

  push(pathSelector(el))
  push(attr)

  return chain
}

/**
 * Everything the node side stores about a picked element. Boxes and markup are
 * snapshots: re-reading them later would show a different app state.
 */
export function captureTarget(el: Element, options: CaptureOptions = {}): AnnotationTarget {
  const selectorChain = buildSelectorChain(el)
  const selector = selectorChain[0]
  if (!selector)
    throw new Error(`ui-annotator: no usable selector for <${el.tagName.toLowerCase()}>`)

  return {
    selector,
    selectorChain,
    tagName: el.tagName.toLowerCase(),
    description: describeElement(el),
    boundingBox: boundingBoxOf(el),
    outerHTML: trimmedHtml(el, options.maxHtmlChars),
  }
}
