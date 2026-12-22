import type { Plugin } from 'vite'
import type { AnnotateDevframeOptions } from '../src/node/index.ts'
import type { DevframeViewAction } from '@devframes/hub'
import { viteDevframeHub } from '@devframes/vite/hub'
import { defineDockEntry } from '@devframes/hub'
import { createAnnotateDevframe } from '../src/node/index.ts'

export interface AnnotatorViteOptions extends AnnotateDevframeOptions {
  /** Mount path for the panel iframe. Default: `/__devframes/<id>/`. */
  frameSrc?: string
  /** Open the dock on first load. Default `true`. */
  open?: boolean
  /** Hub auth gate. Off by default: this is a local dev dock. */
  auth?: boolean
}

/**
 * One plugin line and the annotator runs over your app. `@devframes/vite/hub`
 * serves the devframe (RPC, MCP, page script) and the dock button is the only
 * switch. There is no second button, no panel and no iframe.
 */
export function annotatorDevframe(options: AnnotatorViteOptions = {}): Plugin {
  const devframe = createAnnotateDevframe(options)

  return viteDevframeHub({
    devframes: [devframe],
    quiet: true,
    auth: options.auth ?? false,
    // The devframe definition can only declare an iframe dock. Swap it for a
    // toggle action once the hub has mounted it: the page script is already
    // eager, and the button flips annotation mode on and off.
    configure(ctx) {
      ctx.docks.register(defineDockEntry<DevframeViewAction>({
        id: devframe.id,
        type: 'action',
        toggle: true,
        title: 'Annotate',
        icon: 'ph:cursor-duotone',
        action: {
          importFrom: `/__devframes/${devframe.id}/__page-script/index.mjs`,
          importName: 'startAnnotating',
          eager: true,
        },
      }), true)
    },
  })
}
