import type { AnnotationTarget, BoundingBox } from '../shared/types.ts'
import { captureTarget, describeElement, trimmedHtml } from './capture.ts'
import { resolveComponent } from './component.ts'

const DRAG_THRESHOLD = 4

function inDock(el: Element): boolean {
  let node: Element | null = el
  while (node) {
    const tag = node.tagName.toLowerCase()
    if (tag === 'devframes-dock-embedded' || tag === 'devframes-dock-standalone' || node.id.startsWith('devframes-'))
      return true
    const root = node.getRootNode()
    node = node.parentElement ?? (root instanceof ShadowRoot ? root.host : null)
  }
  return false
}
/** Covered at least half: the note is about the element, even if the frame is loose. */
const MIN_COVER = 0.5

export interface Point {
  x: number
  y: number
}

/** A drag, or nothing when the pointer barely moved and the gesture is a click. */
export function dragBounds(start: Point, end: Point): BoundingBox | undefined {
  const width = Math.abs(end.x - start.x)
  const height = Math.abs(end.y - start.y)
  if (width < DRAG_THRESHOLD && height < DRAG_THRESHOLD)
    return undefined
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width,
    height,
  }
}

function intersection(a: BoundingBox, b: DOMRect): number {
  const width = Math.max(0, Math.min(a.x + a.width, b.right) - Math.max(a.x, b.left))
  const height = Math.max(0, Math.min(a.y + a.height, b.bottom) - Math.max(a.y, b.top))
  return width * height
}

/**
 * Elements a dragged rectangle is about.
 *
 * One that is at least half inside the rectangle is included whole: clipping
 * it in half would throw away the component the note refers to. A sliver does
 * not count, so a page-sized container touched along one edge stays out. When
 * nothing is half covered, the smallest element that contains the rectangle's
 * centre stands in, so a drag inside one card still names that card.
 */
export function elementsInRegion(
  doc: Document,
  region: BoundingBox,
  measure: (el: Element) => DOMRect = el => el.getBoundingClientRect(),
): Element[] {
  const centre = { x: region.x + region.width / 2, y: region.y + region.height / 2 }
  const covered: Element[] = []
  let container: { el: Element, area: number } | undefined
  for (const el of doc.body.querySelectorAll('*')) {
    if (el.closest('[data-ui-annotator-ui]') || inDock(el))
      continue
    const box = measure(el)
    if (box.width < 1 || box.height < 1)
      continue
    const area = box.width * box.height
    const overlap = intersection(region, box)
    if (overlap / area > MIN_COVER)
      covered.push(el)
    const holdsCentre = centre.x >= box.left && centre.x <= box.right
      && centre.y >= box.top && centre.y <= box.bottom
    if (holdsCentre && (!container || area < container.area))
      container = { el, area }
  }
  const chosen = covered.length > 0 ? covered : container ? [container.el] : []
  // An ancestor adds nothing once a descendant is already in the list.
  return chosen
    .filter(el => !chosen.some(other => other !== el && el.contains(other)))
    .slice(0, 8)
}

/** The note target for a dragged rectangle: the rect, plus the elements it covers. */
export function regionTarget(doc: Document, region: BoundingBox): AnnotationTarget {
  const elements = elementsInRegion(doc, region)
  const primary = elements[0]
  const captured = primary ? captureTarget(primary) : undefined
  const names = elements.map((el) => {
    const component = resolveComponent(el)
    const element = describeElement(el)
    return component ? `${component.name} ${element}` : element
  })
  return {
    selector: `[data-ui-annotator-region="${Math.round(region.x)}-${Math.round(region.y)}"]`,
    selectorChain: captured?.selectorChain ?? [],
    tagName: 'region',
    description: names.length > 0 ? names.join(', ') : '区域',
    boundingBox: region,
    outerHTML: elements.map(el => trimmedHtml(el)).join('\n'),
    component: primary ? resolveComponent(primary) : undefined,
  }
}

function inlineStyles(source: Element, clone: Element): void {
  if (!(clone instanceof HTMLElement))
    return
  const computed = source.ownerDocument.defaultView?.getComputedStyle(source)
  if (!computed)
    return
  let text = ''
  for (let i = 0; i < computed.length; i++) {
    const prop = computed.item(i)
    text += `${prop}:${computed.getPropertyValue(prop)};`
  }
  clone.style.cssText = text
  const sourceChildren = [...source.children]
  const cloneChildren = [...clone.children]
  for (let i = 0; i < sourceChildren.length; i++) {
    const child = cloneChildren[i]
    const from = sourceChildren[i]
    if (child && from)
      inlineStyles(from, child)
  }
}

/** A png of the elements the rectangle covers. Undefined when the browser refuses to rasterize. */
export async function captureRegion(doc: Document, region: BoundingBox, elements: Element[]): Promise<Blob | undefined> {
  const width = Math.max(1, Math.round(region.width))
  const height = Math.max(1, Math.round(region.height))
  const view = doc.defaultView
  if (!view)
    return undefined
  const wrap = doc.createElement('div')
  wrap.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml')
  wrap.style.cssText = `width:${width}px;height:${height}px;overflow:hidden;position:relative;background:${view.getComputedStyle(doc.body).backgroundColor}`
  const roots = elements.filter(el => !elements.some(other => other !== el && other.contains(el)))
  for (const el of roots) {
    const box = el.getBoundingClientRect()
    const clone = el.cloneNode(true)
    if (!(clone instanceof HTMLElement))
      continue
    inlineStyles(el, clone)
    clone.style.position = 'absolute'
    clone.style.margin = '0'
    clone.style.left = `${box.left - region.x}px`
    clone.style.top = `${box.top - region.y}px`
    clone.style.width = `${box.width}px`
    clone.style.height = `${box.height}px`
    wrap.appendChild(clone)
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(wrap)}</foreignObject></svg>`
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = new view.Image()
    image.src = url
    await image.decode()
    const canvas = doc.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context)
      return undefined
    context.drawImage(image, 0, 0)
    return await new Promise(resolve => canvas.toBlob(blob => resolve(blob ?? undefined), 'image/png'))
  }
  catch {
    return undefined
  }
  finally {
    URL.revokeObjectURL(url)
  }
}
