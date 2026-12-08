import type { Plugin } from 'vite'
import type { AnnotateDevframeOptions } from '../src/node/index.ts'
import { viteDevframeHub } from '@devframes/vite/hub'
import { createAnnotateDevframe } from '../src/node/index.ts'

export interface AnnotatorViteOptions extends AnnotateDevframeOptions {
  /** Mount path for the panel iframe. Default: `/__devframes/<id>/`. */
  frameSrc?: string
  /** Open the dock on first load. Default `true`. */
  open?: boolean
  /** Hub auth gate. Off by default: this is a local dev dock. */
  auth?: boolean
}

const DOCK_ATTR = 'data-ui-annotator-dock'

const DOCK_STYLE = `
  .ui-annotator-dock { position: fixed; top: 0; right: 0; z-index: 2147483000;
    width: 380px; max-width: 92vw; height: 100vh; border: 0;
    border-left: 1px solid #8882; background: #fff;
    box-shadow: -8px 0 30px rgb(0 0 0 / 10%); }
  .ui-annotator-dock[hidden] { display: none; }
  .ui-annotator-toggle { position: fixed; right: 14px; bottom: 14px; z-index: 2147483001;
    font: 600 12px/1 ui-sans-serif, system-ui, sans-serif; padding: 8px 12px;
    border-radius: 999px; border: 1px solid #8882; background: #fff;
    color: #262626; cursor: pointer; box-shadow: 0 4px 16px rgb(0 0 0 / 12%); }
  .ui-annotator-toggle:hover { background: #f6f6f6; }
`

/**
 * One plugin line and the annotator is a floating dock over your app:
 * `@devframes/vite/hub` serves the devframe (panel, RPC, MCP, page script), and
 * this adds the iframe that shows the panel on the app page itself.
 *
 * The iframe has to live in the app's own document — the in-page channel pairs a
 * panel with the page script through `postMessage`, which a separate hub tab
 * cannot do.
 */
export function annotatorDevframe(options: AnnotatorViteOptions = {}): Plugin[] {
  const devframe = createAnnotateDevframe(options)
  const frameSrc = options.frameSrc ?? `/__devframes/${devframe.id}/`
  const open = options.open ?? true

  const dock: Plugin = {
    name: 'ui-annotator:dock',
    apply: 'serve',
    transformIndexHtml(html) {
      if (html.includes(DOCK_ATTR))
        return html
      const style = `<style ${DOCK_ATTR}-style>${DOCK_STYLE}</style>`
      const iframe = `<iframe class="ui-annotator-dock" ${DOCK_ATTR} title="UI Annotator" src="${frameSrc}"${open ? '' : ' hidden'}></iframe>`
      const toggle = '<button class="ui-annotator-toggle" type="button" data-ui-annotator-toggle>Annotate</button>'
      const inline = `
        <script ${DOCK_ATTR}-script>
          (() => {
            const frame = document.querySelector('[${DOCK_ATTR}]')
            const button = document.querySelector('[data-ui-annotator-toggle]')
            if (!frame || !button) return
            button.addEventListener('click', () => {
              frame.hidden = !frame.hidden
            })
          })()
        </script>`
      return html.replace('</body>', `${style}${iframe}${toggle}${inline}</body>`)
    },
  }

  return [viteDevframeHub({ devframes: [devframe], quiet: true, auth: options.auth ?? false }), dock]
}
