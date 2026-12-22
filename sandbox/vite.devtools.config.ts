import type { UserConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import vue from '@vitejs/plugin-vue'
import { DevTools } from '@vitejs/devtools'
import { createPluginFromDevframe } from '@vitejs/devtools-kit/node'
import type { DevframeViewAction } from '@devframes/hub'
import { defineDockEntry } from '@devframes/hub'
import { createAnnotateDevframe } from '../src/node/index.ts'

const devframe = createAnnotateDevframe()

/**
 * The same sandbox app, mounted through Vite DevTools instead of the hub
 * plugin. The dock button is the only switch.
 */
const config: UserConfig = {
  root: fileURLToPath(new URL('.', import.meta.url)),
  server: { port: 5181 },
  plugins: [
    vue(),
    DevTools({ clientAuth: false }),
    createPluginFromDevframe(devframe, {
      setup(ctx) {
        ctx.docks.register(defineDockEntry<DevframeViewAction>({
          id: devframe.id,
          type: 'action',
          toggle: true,
          title: 'Annotate',
          icon: 'ph:cursor-duotone',
          action: {
            importFrom: `/@fs${resolve(fileURLToPath(new URL('.', import.meta.url)), '../dist/client-script/index.mjs')}`,
            importName: 'startAnnotating',
            eager: true,
          },
        }), true)
      },
    }),
  ],
}

export default config
