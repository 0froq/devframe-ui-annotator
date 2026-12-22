import type { AnnotationTarget, BoundingBox } from '../shared/types.ts'
import { PAGE_NOTES_KEY } from '../shared/base-path.ts'
import { captureTarget, describeElement } from './capture.ts'
import { resolveComponent } from './component.ts'
import { captureRegion, dragBounds, elementsInRegion, regionTarget } from './region.ts'

/** One note the user has written. It lives on the page until copied or refreshed. */
export interface Draft {
  id: string
  target: AnnotationTarget
  comment: string
  number: number
}

export interface AnnotateUiOptions {
  /** Document to draw into. Defaults to the global one. */
  doc?: Document
  /** Copy the given notes. Rejects when the clipboard refuses, so the note stays. */
  copy?: (drafts: Draft[]) => void | Promise<void>
  /** Called when the mode turns on or off, so a host can mirror the state. */
  onActiveChange?: (active: boolean) => void
  /** Called when the note box opens or closes. */
  onComposer?: (open: boolean) => void
  /** Called when the pointer enters or leaves a note's number. */
  onBadge?: (over: boolean) => void
  /** Called with how many notes are kept, so a host dock can badge itself. */
  onDraftsChange?: (count: number) => void
  /** Current shortcut bindings. Defaults to Mod+Enter (keep) and Mod+Shift+Enter (copy). */
  bindings?: () => { keep: string[], copy: string[] }
  /**
   * Resolve the element under a point. Defaults to elementFromPoint, which a
   * layout-less test document cannot answer, so tests pass their own.
   */
  hitTest?: (x: number, y: number) => Element | null
}

export interface AnnotateUi {
  /** Enter annotation mode. `pick: false` leaves element selection to the caller. */
  start: (mode?: { pick?: boolean }) => void
  /** Open the note box on an element someone else already picked. */
  compose: (el: Element) => void
  /** Leave it, keeping whatever was written. */
  stop: () => void
  active: () => boolean
  /** Notes kept on the page. */
  drafts: () => Draft[]
  /** Copy every kept note, then drop them. A refused clipboard keeps them. */
  copyAll: () => Promise<void>
  /** Keep the note in the open box. No box, no effect. */
  keep: () => void
  /** Copy the note in the open box. No box, no effect. */
  copyCurrent: () => void
  destroy: () => void
}

const HOST_ATTR = 'data-ui-annotator-ui'

const CSS = `
:host { all: initial; --ui-bg: #fff; --ui-fg: #262626; --ui-muted: #555; --ui-line: #8882; --ui-accent: #2563eb; }
:host([data-theme='dark']) { --ui-bg: #1b1b1b; --ui-fg: #f2f2f2; --ui-muted: #c8c8c8; --ui-line: #ffffff2e; --ui-accent: #60a5fa; }
* { box-sizing: border-box; font-family: ui-sans-serif, system-ui, sans-serif; }
.hover, .picked, .mark, .drag { position: fixed; border-radius: 4px; pointer-events: none; }
.hover, .picked, .drag { border: 1px solid var(--ui-accent); background: color-mix(in srgb, var(--ui-accent) 13%, transparent); }
.hover { z-index: 1; }
.picked, .drag { z-index: 2; }
.drag { border-radius: 0; }
.mark { z-index: 2; border: 1px dashed var(--ui-accent); background: transparent; }
.mark.lit { background: color-mix(in srgb, var(--ui-accent) 13%, transparent); animation: ui-annotator-pulse 1.4s ease-in-out infinite; }
@keyframes ui-annotator-pulse { 50% { background: color-mix(in srgb, var(--ui-accent) 27%, transparent); } }
.chip { position: absolute; left: -1px; top: 100%; padding: 1px 4px; white-space: nowrap;
  background: var(--ui-accent); color: #fff; border-radius: 0 0 4px 4px;
  font: 10px/1.4 ui-monospace, monospace; box-shadow: 0 0 2px rgb(0 0 0 / 20%); }
.chip .path { opacity: .75; font-size: 9px; margin-left: 4px; }
.mark .num { position: fixed; width: 18px; height: 18px;
  border-radius: 50%; background: var(--ui-accent); color: #fff; font: 700 11px/18px ui-monospace, monospace;
  text-align: center; pointer-events: auto; cursor: default; }
.edge { position: fixed; z-index: 3; width: 22px; height: 16px; padding: 0; border: 0;
  background: var(--ui-accent); color: #fff; font: 700 11px/16px ui-sans-serif, system-ui, sans-serif;
  cursor: pointer; pointer-events: auto; }
.edge.up { border-radius: 0 0 8px 8px; }
.edge.down { border-radius: 8px 8px 0 0; }
.composer, .notes { position: fixed; z-index: 3; pointer-events: auto; color: var(--ui-fg);
  background: var(--ui-bg); border: 1px solid var(--ui-line); border-radius: 8px;
  box-shadow: 0 8px 28px rgb(0 0 0 / 16%); }
.composer { width: 280px; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
.notes { width: 240px; padding: 4px; }
.notes ul { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 1px; }
.notes li { display: flex; align-items: flex-start; gap: 8px; padding: 5px 6px; border-radius: 6px; }
.notes li:hover { background: color-mix(in srgb, var(--ui-fg) 6%, transparent); }
.notes .n { flex: none; width: 16px; font: 700 11px/1.5 ui-monospace, monospace; color: var(--ui-accent); text-align: right; }
.notes .text { flex: 1; min-width: 0; margin: 0; font: 13px/1.45 ui-sans-serif, system-ui, sans-serif; }
.notes button { flex: none; padding: 0; width: 18px; height: 18px; border: 0; background: transparent;
  color: var(--ui-muted); font: 14px/18px ui-sans-serif, system-ui, sans-serif; border-radius: 4px; }
.notes button:hover { background: color-mix(in srgb, var(--ui-fg) 10%, transparent); color: var(--ui-fg); }
.composer .what { font: 600 11px/1.4 ui-monospace, monospace; color: var(--ui-accent); }
.composer textarea { font: 13px/1.5 ui-sans-serif, system-ui, sans-serif; width: 100%;
  border: 1px solid var(--ui-line); border-radius: 6px; padding: 6px 8px; resize: none;
  color: var(--ui-fg); background: transparent; }
.composer textarea:focus { outline: 2px solid color-mix(in srgb, var(--ui-accent) 40%, transparent); border-color: transparent; }
.row { display: flex; gap: 6px; justify-content: flex-end; }
button { font: 600 12px/1 ui-sans-serif, system-ui, sans-serif; border-radius: 6px;
  padding: 5px 10px; cursor: pointer; }
.ghost { background: transparent; border: 1px solid var(--ui-line); color: var(--ui-muted); }
.primary { background: var(--ui-accent); border: 1px solid var(--ui-accent); color: #fff; }
.primary:disabled { opacity: .4; cursor: default; }
`

function ring(doc: Document, className: string): HTMLDivElement {
  const el = doc.createElement('div')
  el.className = className
  return el
}

/**
 * The dock chrome and its panel are not part of the app being annotated.
 * The dock renders inside shadow roots, so walking up has to cross the host
 * boundary: `closest` alone stops at it and would let a dock click through.
 */
export function ownedByDock(el: Element): boolean {
  const doc = el.ownerDocument
  if (el === doc.documentElement || el === doc.body)
    return true
  let node: Element | null = el
  // Stop at body: every element is its descendant, so it must not count.
  while (node && node !== doc.body) {
    const tag = node.tagName.toLowerCase()
    if (tag === 'devframes-dock-embedded' || tag === 'devframes-dock-standalone' || tag === 'iframe')
      return true
    if (node.id.startsWith('devframes-'))
      return true
    if ([...node.classList].some(name => name.startsWith('devframes-')))
      return true
    const root = node.getRootNode() as ShadowRoot
    node = node.parentElement ?? (root && 'host' in root ? root.host : null)
  }
  return false
}

/**
 * A click whose path reaches the dock's own elements. `composedPath` crosses
 * the shadow boundary, which `closest` does not, so a click inside the dock's
 * panel or on its button shows up here. A click on the page does not.
 */
export function clickOnDock(path: EventTarget[]): boolean {
  return path.some((node) => {
    if (!(node instanceof Element))
      return false
    const tag = node.tagName.toLowerCase()
    return tag === 'devframes-dock-embedded' || tag === 'devframes-dock-standalone'
      || node.id.startsWith('devframes-')
  })
}

function place(el: HTMLElement, target: Element, pad = 2): void {
  const rect = target.getBoundingClientRect()
  el.style.top = `${rect.top - pad}px`
  el.style.left = `${rect.left - pad}px`
  el.style.width = `${rect.width + pad * 2}px`
  el.style.height = `${rect.height + pad * 2}px`
}

/**
 * The whole annotation surface, drawn in the page: a hover ring, one mark per
 * note, a small composer next to the element just clicked, and a pill to copy
 * what was kept or leave. There is no dock and no panel. The page is the interface.
 */
export function createAnnotateUi(options: AnnotateUiOptions = {}): AnnotateUi {
  const doc = options.doc ?? document
  const hitTest = options.hitTest ?? ((x, y) => doc.elementFromPoint(x, y))
  const view = doc.defaultView

  const host = doc.createElement('div')
  host.setAttribute(HOST_ATTR, '')
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none'
  const shadow = host.attachShadow({ mode: 'open' })
  const style = doc.createElement('style')
  style.textContent = CSS
  shadow.appendChild(style)

  const hover = ring(doc, 'hover')
  hover.style.display = 'none'
  const chip = doc.createElement('div')
  chip.className = 'chip'
  const chipName = doc.createElement('span')
  const chipPath = doc.createElement('span')
  chipPath.className = 'path'
  chip.append(chipName, chipPath)
  hover.appendChild(chip)
  shadow.appendChild(hover)

  const picked = ring(doc, 'picked')
  picked.style.display = 'none'
  shadow.appendChild(picked)

  const drag = ring(doc, 'drag')
  drag.style.display = 'none'
  shadow.appendChild(drag)
  let dragStart: { x: number, y: number } | undefined
  let dragged = false

  const drafts: Draft[] = []
  const marks = new Map<string, HTMLDivElement>()
  const badges: { el: HTMLElement, mark: HTMLDivElement }[] = []
  const edges: HTMLButtonElement[] = []
  let composer: HTMLDivElement | undefined
  let notes: HTMLDivElement | undefined
  let overBadge = false
  let keepCurrent: () => void = () => {}
  let copyCurrent: () => void = () => {}
  let running = false
  let picking = true
  let listening = false
  let hovered: Element | null = null

  function applyTheme(): void {
    const root = doc.documentElement
    const dark = root.classList.contains('dark') || doc.defaultView?.matchMedia('(prefers-color-scheme: dark)').matches
    host.dataset.theme = dark ? 'dark' : 'light'
  }

  /** A sibling document on the same origin reads this. The channel cannot pair it. */
  function publishNotes(): void {
    try {
      doc.defaultView?.localStorage.setItem(PAGE_NOTES_KEY, JSON.stringify(
        drafts.map(draft => ({
          id: draft.id,
          comment: draft.comment,
          number: draft.number,
          selector: draft.target.selector,
          description: draft.target.description,
        })),
      ))
    }
    catch {
      // Storage can be denied in private windows. The marks on the page still work.
    }
  }

  function refresh(): void {
    options.onDraftsChange?.(drafts.length)
    publishNotes()
    for (const [selector, mark] of marks) {
      // A dragged note has no element to follow. Its box is where it was drawn.
      const region = mark.dataset.region
      if (region) {
        const [x = 0, y = 0, width = 0, height = 0] = region.split(',').map(Number)
        const scroll = doc.defaultView
        mark.style.left = `${x - (scroll?.scrollX ?? 0)}px`
        mark.style.top = `${y - (scroll?.scrollY ?? 0)}px`
        mark.style.width = `${width}px`
        mark.style.height = `${height}px`
      }
      else {
        const el = doc.querySelector(selector)
        if (el)
          place(mark, el)
      }
    }
    layoutBadges()
    layoutEdges()
  }

  function layoutBadges(): void {
    // Badges sit at the corner of the element they mark. Two elements whose
    // corners land on each other would stack their badges, so a badge that
    // would cover one already placed steps to the right. The badge is fixed to
    // the viewport, so the step is in viewport coordinates, not relative to
    // each element's own box.
    const placed: { x: number, y: number }[] = []
    for (const mark of marks.values()) {
      const nums = badges.filter(badge => badge.mark === mark).map(badge => badge.el)
      // The mark's own box can still be empty here, since it was only just
      // positioned. The styles are the position, so read those.
      const box = { left: Number.parseFloat(mark.style.left) || 0, top: Number.parseFloat(mark.style.top) || 0 }
      const y = box.top - 9
      const height = view?.innerHeight ?? 0
      // A badge whose corner is outside the viewport, or flush against the top
      // of a box taller than the screen, would be cut in half. It hides, and an
      // arrow at that edge stands in for it.
      const hidden = y < 0 || (height > 0 && y > height - 18)
      nums.forEach((num, order) => {
      num.style.display = hidden ? 'none' : ''
      // Notes on one element stack: each badge covers most of the one before
      // it and leaves its number showing.
      let x = box.left - 9 + order * 11
      const GAP = 12
      const overlaps = (point: { x: number, y: number }) =>
        Math.abs(point.x - x) < GAP && Math.abs(point.y - y) < GAP
      while (placed.some(overlaps))
        x += GAP
      num.style.left = `${x}px`
      num.style.top = `${y}px`
      if (!hidden)
        placed.push({ x, y })
      })
    }
  }

  function layoutEdges(): void {
    for (const edge of edges)
      edge.remove()
    edges.splice(0)
    const height = view?.innerHeight ?? 0
    const groups = new Map<string, HTMLDivElement[]>()
    for (const mark of marks.values()) {
      const y = Number.parseFloat(mark.style.top) || 0
      const side = y < 0 ? 'up' : height > 0 && y > height - 18 ? 'down' : ''
      if (!side)
        continue
      const x = Math.round(Number.parseFloat(mark.style.left) || 0)
      const key = `${side}:${x}`
      groups.set(key, [...(groups.get(key) ?? []), mark])
    }
    for (const [key, group] of groups) {
      const [side = 'up', at = '0'] = key.split(':')
      const edge = doc.createElement('button')
      edge.type = 'button'
      edge.className = `edge ${side}`
      edge.textContent = side === 'up' ? '\u2191' : '\u2193'
      edge.style.left = `${Math.max(8, Number(at) - 11)}px`
      edge.style.top = side === 'up' ? '0' : `${Math.max(0, height - 16)}px`
      const marked = new Set(group)
      edge.addEventListener('click', (event) => {
        event.stopPropagation()
        const selectors = new Set([...marks.entries()].filter(([, mark]) => marked.has(mark)).map(([selector]) => selector))
        showNotes(drafts.filter(draft => selectors.has(draft.target.selector)), group[0]!)
      })
      shadow.appendChild(edge)
      edges.push(edge)
    }
  }

  function addMark(draft: Draft): void {
    const selector = draft.target.selector
    // One ring per element. Each note on it gets its own badge, laid out in a row.
    let mark = marks.get(selector)
    if (!mark) {
      mark = ring(doc, 'mark')
      shadow.appendChild(mark)
      marks.set(selector, mark)
      if (draft.target.tagName === 'region') {
        const box = draft.target.boundingBox
        const scroll = doc.defaultView
        mark.dataset.region = `${box.x + (scroll?.scrollX ?? 0)},${box.y + (scroll?.scrollY ?? 0)},${box.width},${box.height}`
      }
      else {
        const el = doc.querySelector(selector)
        if (el)
          place(mark, el)
      }
    }
    const num = doc.createElement('span')
    num.className = 'num'
    num.textContent = String(draft.number)
    num.dataset.draft = draft.id
    mark.appendChild(num)
    badges.push({ el: num, mark })
    num.addEventListener('pointerenter', () => {
      overBadge = true
      mark.classList.add('lit')
      hover.style.display = 'none'
      hovered = null
      options.onBadge?.(true)
    })
    num.addEventListener('pointerleave', () => {
      overBadge = false
      mark.classList.remove('lit')
      options.onBadge?.(false)
    })
    num.addEventListener('click', (event) => {
      event.stopPropagation()
      showNotes(drafts.filter(item => item.target.selector === selector), mark)
    })
  }

  function closeComposer(): void {
    if (!composer)
      return
    composer.remove()
    composer = undefined
    keepCurrent = () => {}
    copyCurrent = () => {}
    picked.style.display = 'none'
    options.onComposer?.(false)
  }

  function closeNotes(): void {
    notes?.remove()
    notes = undefined
  }

  function showNotes(items: Draft[], anchor: HTMLElement): void {
    closeNotes()
    const box = doc.createElement('div')
    box.className = 'notes'
    const list = doc.createElement('ul')
    for (const item of items) {
      const row = doc.createElement('li')
      const num = doc.createElement('span')
      num.className = 'n'
      num.textContent = String(item.number)
      const text = doc.createElement('p')
      text.className = 'text'
      text.textContent = item.comment
      const remove = doc.createElement('button')
      remove.type = 'button'
      remove.textContent = '\u00d7'
      remove.addEventListener('click', (event) => {
        event.stopPropagation()
        dropDraft(item.id)
      })
      row.append(num, text, remove)
      list.appendChild(row)
    }
    box.appendChild(list)
    // The list opens under the badge, which is what was clicked. The ring can
    // sit above the viewport, and a list placed under it would too.
    const badge = anchor.querySelector('.num')?.getBoundingClientRect()
    const rect = badge ?? anchor.getBoundingClientRect()
    const width = 240
    const height = items.length * 30 + 8
    const left = Math.min(Math.max(8, rect.left), (view?.innerWidth ?? 800) - width - 8)
    const below = rect.bottom + 8
    const top = below + height > (view?.innerHeight ?? 600) - 8 ? Math.max(8, rect.top - height - 8) : below
    box.style.left = `${left}px`
    box.style.top = `${top}px`
    shadow.appendChild(box)
    notes = box
  }

  function dropDraft(id: string): void {
    const index = drafts.findIndex(draft => draft.id === id)
    const draft = index >= 0 ? drafts[index] : undefined
    if (!draft)
      return
    drafts.splice(index, 1)
    const selector = draft.target.selector
    const mark = marks.get(selector)
    const badge = badges.find(item => item.el.dataset.draft === id)
    if (badge) {
      badge.el.remove()
      badges.splice(badges.indexOf(badge), 1)
    }
    if (mark && !badges.some(item => item.mark === mark)) {
      mark.remove()
      marks.delete(selector)
    }
    closeNotes()
    refresh()
  }

  function openComposer(target: AnnotationTarget, anchor: Element, region?: BoundingBox): void {
    closeComposer()
    const box = doc.createElement('div')
    box.className = 'composer'
    const what = doc.createElement('div')
    what.className = 'what'
    what.textContent = target.component ? `${target.description} · ${target.component.name}` : target.description
    const input = doc.createElement('textarea')
    input.rows = 2
    input.placeholder = 'What should change?'
    const row = doc.createElement('div')
    row.className = 'row'
    const copyButton = doc.createElement('button')
    copyButton.className = 'ghost'
    copyButton.type = 'button'
    copyButton.textContent = 'Copy'
    copyButton.disabled = true
    const keep = doc.createElement('button')
    keep.className = 'primary'
    keep.type = 'button'
    keep.textContent = 'Keep'
    keep.disabled = true
    row.append(copyButton, keep)
    box.append(what, input, row)

    const rect = region
      ? { left: region.x, bottom: region.y + region.height }
      : anchor.getBoundingClientRect()
    const width = 280
    const left = Math.min(rect.left, (view?.innerWidth ?? 800) - width - 12)
    box.style.left = `${Math.max(8, left)}px`
    box.style.top = `${Math.min(rect.bottom + 8, (view?.innerHeight ?? 600) - 140)}px`

    function current(): Draft | undefined {
      const text = input.value.trim()
      if (!text)
        return undefined
      return {
        id: `d${drafts.length + 1}`,
        target,
        comment: text,
        number: drafts.length + 1,
      }
    }

    input.addEventListener('input', () => {
      const empty = input.value.trim().length === 0
      keep.disabled = empty
      copyButton.disabled = empty
    })
    input.addEventListener('keydown', event => event.stopPropagation())
    function keepDraft(): void {
      const draft = current()
      if (!draft)
        return
      drafts.push(draft)
      addMark(draft)
      closeComposer()
      refresh()
    }
    function copyDraft(): void {
      const draft = current()
      if (!draft)
        return
      copyButton.disabled = true
      void Promise.resolve(options.copy?.([draft])).then(() => {
        closeComposer()
      }).catch(() => {
        // The text stays in the box, so a refused clipboard can be tried again.
        copyButton.disabled = false
      })
    }
    keep.addEventListener('click', keepDraft)
    copyButton.addEventListener('click', copyDraft)
    keepCurrent = keepDraft
    copyCurrent = copyDraft

    shadow.appendChild(box)
    composer = box
    place(picked, anchor)
    picked.style.display = ''
    hover.style.display = 'none'
    hovered = null
    input.focus()
    options.onComposer?.(true)
  }

  function showDrag(region: BoundingBox): void {
    drag.style.display = ''
    drag.style.left = `${region.x}px`
    drag.style.top = `${region.y}px`
    drag.style.width = `${region.width}px`
    drag.style.height = `${region.height}px`
  }

  function onPointerDown(event: PointerEvent): void {
    if (!running || !picking || composer || event.button !== 0)
      return
    const path = event.composedPath()
    if (path.includes(host) || clickOnDock(path))
      return
    dragStart = { x: event.clientX, y: event.clientY }
  }

  function onPointerUp(event: PointerEvent): void {
    const start = dragStart
    dragStart = undefined
    drag.style.display = 'none'
    if (!start)
      return
    const region = dragBounds(start, { x: event.clientX, y: event.clientY })
    if (!region)
      return
    // The pointerup ends a drag, and the browser still fires a click for it.
    // That click would open a second note on the element under the pointer.
    dragged = true
    event.preventDefault()
    event.stopPropagation()
    const target = regionTarget(doc, region)
    const anchor = doc.createElement('div')
    openComposer(target, anchor, region)
    anchor.remove()
    void captureRegion(doc, region, elementsInRegion(doc, region)).then((image) => {
      if (image)
        target.image = image
    })
  }

  function onMove(event: PointerEvent): void {
    if (dragStart) {
      const region = dragBounds(dragStart, { x: event.clientX, y: event.clientY })
      if (region) {
        hover.style.display = 'none'
        showDrag(region)
      }
      return
    }
    if (!running || composer || overBadge) {
      hover.style.display = 'none'
      hovered = null
      return
    }
    const el = hitTest(event.clientX, event.clientY)
    const target = el && !ownedByDock(el) ? el : null
    if (target === hovered)
      return
    hovered = target
    if (!target) {
      hover.style.display = 'none'
      return
    }
    hover.style.display = ''
    place(hover, target)
    const component = resolveComponent(target)
    const element = describeElement(target)
    chipName.textContent = component ? `${component.name} ${element}` : element
    chipPath.textContent = component?.file
      ? `${component.file}${component.line ? `:${component.line}` : ''}`
      : ''
  }

  function onClick(event: MouseEvent): void {
    if (dragged) {
      dragged = false
      event.preventDefault()
      event.stopImmediatePropagation()
      return
    }
    const path = event.composedPath()
    // A click outside the open list puts it away, and does nothing else. The
    // click that opened it landed on the badge, so it does not close what it
    // just opened. Marks stay after annotation ends, so this still runs then.
    if (notes && !path.includes(notes)) {
      closeNotes()
      if (!running)
        return
      event.preventDefault()
      event.stopImmediatePropagation()
      return
    }
    if (!running)
      return
    // A dock click has to reach the dock so its button can toggle annotation
    // off, and a click on the note surface belongs to the note. Anything else
    // is the page, and the page must not see it.
    if (path.includes(host) || clickOnDock(path))
      return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (!picking)
      return
    const el = hitTest(event.clientX, event.clientY)
    if (!el || ownedByDock(el))
      return
    openComposer(captureTarget(el), el)
  }

  function matches(event: KeyboardEvent, binding: string): boolean {
    const parts = binding.toLowerCase().split('+')
    const key = parts.pop()
    const mod = event.metaKey || event.ctrlKey
    return event.key.toLowerCase() === key
      && parts.includes('mod') === mod
      && parts.includes('shift') === event.shiftKey
      && parts.includes('alt') === event.altKey
  }

  function onKey(event: KeyboardEvent): void {
    if (!running)
      return
    const bindings = options.bindings?.() ?? { keep: ['Mod+Enter'], copy: ['Mod+Shift+Enter'] }
    if (bindings.keep.some(binding => matches(event, binding))) {
      event.preventDefault()
      keepCurrent()
      return
    }
    if (bindings.copy.some(binding => matches(event, binding))) {
      event.preventDefault()
      copyCurrent()
      return
    }
    if (event.key !== 'Escape')
      return
    event.preventDefault()
    // The box closes first. A second Escape leaves the mode.
    if (composer)
      closeComposer()
    else
      stop()
  }

  function onScroll(): void {
    refresh()
  }

  function start(mode?: { pick?: boolean }): void {
    if (running)
      return
    running = true
    applyTheme()
    host.style.display = ''
    doc.documentElement.appendChild(host)
    refresh()
    // The click listener is always on. A Vue page lets the tracer choose the
    // element, but the tracer never fires for a click on the dock, since the
    // dock is not a Vue component. Without this listener that click reaches the
    // dock and toggles annotation off.
    picking = mode?.pick !== false
    if (picking) {
      doc.addEventListener('pointermove', onMove, { capture: true, passive: true })
      doc.addEventListener('pointerdown', onPointerDown, { capture: true })
      doc.addEventListener('pointerup', onPointerUp, { capture: true })
    }
    if (!listening) {
      doc.addEventListener('click', onClick, { capture: true })
      listening = true
    }
    doc.addEventListener('keydown', onKey, { capture: true })
    view?.addEventListener('scroll', onScroll, { capture: true, passive: true })
    options.onActiveChange?.(true)
  }

  function compose(el: Element): void {
    if (!running)
      start({ pick: false })
    openComposer(captureTarget(el), el)
  }

  function stop(): void {
    if (!running)
      return
    running = false
    closeComposer()
    closeNotes()
    hover.style.display = 'none'
    picked.style.display = 'none'
    doc.removeEventListener('pointermove', onMove, { capture: true } as EventListenerOptions)
    doc.removeEventListener('pointerdown', onPointerDown, { capture: true } as EventListenerOptions)
    doc.removeEventListener('pointerup', onPointerUp, { capture: true } as EventListenerOptions)
    // Badges stay on the page after the mode ends. Their list still has to
    // close when the page is clicked, so the click listener stays with them.
    if (drafts.length === 0 && listening) {
      doc.removeEventListener('click', onClick, { capture: true } as EventListenerOptions)
      listening = false
    }
    doc.removeEventListener('keydown', onKey, { capture: true } as EventListenerOptions)
    options.onActiveChange?.(false)
  }

  function clear(): void {
    drafts.splice(0)
    for (const mark of marks.values())
      mark.remove()
    marks.clear()
    refresh()
  }

  function copyAll(): Promise<void> {
    if (drafts.length === 0)
      return Promise.resolve()
    const pending = drafts.map(draft => ({ ...draft }))
    // A copy still in flight keeps the notes. They go once it resolves, and a
    // refused clipboard leaves them so it can be tried again. The caller is
    // not held for that: the clipboard prompt can outlive the click.
    void Promise.resolve(options.copy?.(pending)).then(() => {
      clear()
    }).catch(() => {})
    return Promise.resolve()
  }

  return {
    start,
    compose,
    stop,
    active: () => running,
    drafts: () => drafts.map(draft => ({ ...draft })),
    copyAll,
    keep: () => keepCurrent(),
    copyCurrent: () => copyCurrent(),
    destroy(): void {
      stop()
      if (listening) {
        doc.removeEventListener('click', onClick, { capture: true } as EventListenerOptions)
        listening = false
      }
      host.remove()
    },
  }
}
