import type { UserConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { viteDevframeHub } from '@devframes/vite/hub'
import { createAnnotateDevframe } from '../src/node/index.ts'

/**
 * A real Vite app with the annotator mounted inside it: the hub serves the dock
 * at `/__devframes/`, injects the page script into this page, and the panel
 * speaks to it over the in-page channel.
 */
const config: UserConfig = {
  root: fileURLToPath(new URL('.', import.meta.url)),
  server: { port: 5180 },
  plugins: [
    vue(),
    viteDevframeHub({
      devframes: [createAnnotateDevframe()],
      // Local sandbox only: the hub otherwise opens on its OTP gate.
      auth: false,
      quiet: true,
    }),
  ],

}

export default config
