/**
 * The dock imports this module. `boot` starts the page script once; the named
 * export is what the toggle action calls, and it follows the dock button.
 *
 * The hub passes a context whose `current` entry emits `entry:activated` and
 * `entry:deactivated` as the button flips. A host that only imports the module
 * gets the side effect below, which boots without a button.
 */
export * from './page-script.ts'

import { boot } from './page-script.ts'

interface MenuItem {
  command: string
  title: string
}

interface DockMeta {
  id: string
  type?: string
  title?: string
  icon?: string
  url?: string
  badge?: string
  contextMenu?: readonly MenuItem[]
}

interface ToggleContext {
  current?: {
    entryMeta: DockMeta
    events: {
      on: (name: string, handler: () => void) => void
    }
  }
  docks?: {
    register: (entry: DockMeta, force?: boolean) => {
      update: (patch: Partial<DockMeta>) => void
    }
  }
  commands?: {
    register: (command: {
      id: string
      title: string
      action: () => void
      keybindings?: { key: string }[]
    }) => void
  }
  frames?: { id: string, base: string }[]
  rpc?: { connection?: { metaBaseUrl?: string } }
  panel?: { session: { open: boolean } }
}

export function startAnnotating(ctx?: ToggleContext): void {
  const script = boot()
  const current = ctx?.current
  if (!current)
    return
  // `current` is the dock's event state, not a writable entry. A client
  // registration with the same id overlays the server entry, and its handle
  // is what can change the badge.
  const dock = ctx.docks?.register(current.entryMeta, true)
  const count = { value: 0 }
  const menu: MenuItem[] = [{ command: 'ui-annotator:notes', title: 'Notes' }]
  const refresh = (): void => {
    if (count.value > 0)
      menu.splice(0, menu.length, { command: 'ui-annotator:copy-all', title: 'Copy all' }, { command: 'ui-annotator:notes', title: 'Notes' })
    else
      menu.splice(0, menu.length, { command: 'ui-annotator:notes', title: 'Notes' })
    dock?.update({
      badge: count.value > 0 ? String(count.value) : '',
      contextMenu: menu,
    })
  }
  refresh()
  ctx.commands?.register({
    id: 'ui-annotator:copy-all',
    title: 'Copy all',
    action: () => {
      void script.copyAll()
    },
  })
  ctx.commands?.register({
    id: 'ui-annotator:keep',
    title: 'Keep note',
    keybindings: [{ key: 'Mod+Enter' }],
    action: () => script.keep(),
  })
  ctx.commands?.register({
    id: 'ui-annotator:copy',
    title: 'Copy note',
    keybindings: [{ key: 'Mod+Shift+Enter' }],
    action: () => script.copyCurrent(),
  })
  // Notes is a separate dock each host registers where it actually serves the
  // panel. This script cannot know that URL, and guessing one rendered the app
  // page inside the panel.
  current.events.on('entry:activated', () => {
    // The dock panel is an overlay: while it is open, a click over it lands on
    // the app behind it, and the page marks paint over it. Close it, the same
    // way the host's own inspect tool does.
    if (ctx.panel)
      ctx.panel.session.open = false
    script.startAnnotating()
  })
  current.events.on('entry:deactivated', () => script.stopAnnotating())
  // The page script is one per page, so the count reaches the dock through the
  // window the page script already publishes.
  const view = document.defaultView as (Window & { __uiAnnotator?: { onCount?: (count: number) => void } }) | null
  if (view?.__uiAnnotator)
    view.__uiAnnotator.onCount = (next) => {
      count.value = next
      refresh()
    }
}

export default boot

if (typeof document !== 'undefined')
  void boot()
