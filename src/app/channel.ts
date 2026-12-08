import type { AnnotateProtocol } from '../shared/protocol.ts'
import type { AnnotationTarget, PinSpec } from '../shared/types.ts'
import type { PanelChannel } from 'devframe/in-page-channel'
import { connectPanelChannel } from 'devframe/in-page-channel'
import { ANNOTATE_CHANNEL } from '../shared/protocol.ts'

export interface PanelChannelApi {
  /** Resolves once the page script answered the handshake. */
  whenConnected: (timeoutMs?: number) => Promise<void>
  startPick: () => Promise<void>
  stopPick: () => Promise<void>
  setPins: (pins: PinSpec[]) => Promise<void>
  highlight: (selector: string) => Promise<void>
  clearHighlight: () => Promise<void>
  /** The app page's own pathname and href. */
  location: () => Promise<{ pathname: string, href: string }>
  onPicked: (listener: (target: AnnotationTarget) => void) => () => void
  onPickCancelled: (listener: () => void) => () => void
  onRouteChanged: (listener: (route: string) => void) => () => void
  channel: PanelChannel<AnnotateProtocol>
}

/**
 * The panel's half of the in-page channel. Every call here runs in the user
 * app's page, not on the node: no server round trip, so a pin can follow the
 * pointer at frame rate.
 */
export function connectPanel(): PanelChannelApi {
  const channel = connectPanelChannel<AnnotateProtocol>({
    name: ANNOTATE_CHANNEL,
    functions: {},
    events: {
      picked: {},
      'pick-cancelled': {},
      'route-changed': {},
    },
  })

  // A call made while the handshake is still in flight is buffered, but the
  // first one after a page load can lose the race; waiting on the handshake
  // makes "Start picking" mean picking, not "queued".
  const ready = (timeoutMs = 5000): Promise<void> => channel.whenConnected(timeoutMs)

  return {
    channel,
    whenConnected: ready,
    startPick: async () => {
      await ready()
      await channel.call('start-pick')
    },
    stopPick: async () => {
      await ready()
      await channel.call('stop-pick')
    },
    setPins: async (pins) => {
      await ready().catch(() => {})
      await channel.call('set-pins', pins)
    },
    highlight: async (selector) => {
      await ready()
      await channel.call('highlight', selector)
    },
    clearHighlight: async () => {
      await ready()
      await channel.call('clear-highlight')
    },
    location: async () => {
      await ready()
      return channel.call('location')
    },
    onPicked: listener => channel.on('picked', listener),
    onPickCancelled: listener => channel.on('pick-cancelled', listener),
    onRouteChanged: listener => channel.on('route-changed', listener),
  }
}
