import type { ComponentInfo } from '../shared/types.ts'
import type { Draft } from './annotate-ui.ts'

/** `Name file:line`, leaving out whichever of file and line is missing. */
function componentLine(component: ComponentInfo): string {
  if (!component.file)
    return `组件: ${component.name}`
  const line = component.line ? `:${component.line}` : ''
  return `组件: ${component.name} ${component.file}${line}`
}

/** One note, as the plain text a person pastes to any agent. */
function formatDraft(draft: Draft, route: string): string {
  const lines = [
    `批注: ${draft.comment}`,
    `selector: ${draft.target.selector}`,
  ]
  if (draft.target.component)
    lines.push(componentLine(draft.target.component))
  lines.push(`路由: ${route}`, `outerHTML: ${draft.target.outerHTML}`)
  return lines.join('\n')
}

/** Several notes, split by one line of dashes. */
export function formatDrafts(drafts: Draft[], route: string): string {
  return drafts.map(draft => formatDraft(draft, route)).join('\n---\n')
}

/**
 * Notes, and the screenshot of any dragged region, on the clipboard together.
 * Text alone when nothing was dragged. The clipboard can refuse either way.
 */
export function writeNotes(doc: Document, drafts: Draft[], route: string): Promise<void> {
  const clipboard = doc.defaultView?.navigator.clipboard
  const text = formatDrafts(drafts, route)
  const images = drafts.flatMap(draft => draft.target.image ? [draft.target.image] : [])
  if (!clipboard)
    return Promise.reject(new Error('ui-annotator: no clipboard'))
  if (images.length === 0 || typeof ClipboardItem === 'undefined')
    return clipboard.writeText(text)
  const item = new ClipboardItem({
    'text/plain': new Blob([text], { type: 'text/plain' }),
    'image/png': images[0]!,
  })
  return clipboard.write([item])
}
