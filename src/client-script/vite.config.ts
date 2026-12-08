import type { UserConfig } from 'vite'
import { fileURLToPath } from 'node:url'

/**
 * The page script is a standalone browser bundle. Vite is used here rather than
 * tsdown because `devframe/in-page-channel` must be inlined: the dock serves
 * this file from one URL and the browser has no module resolver.
 */
const config: UserConfig = {
  root: fileURLToPath(new URL('.', import.meta.url)),
  build: {
    lib: {
      entry: fileURLToPath(new URL('./index.ts', import.meta.url)),
      formats: ['es'],
      fileName: () => 'index.mjs',
    },
    outDir: fileURLToPath(new URL('../../dist/client-script', import.meta.url)),
    emptyOutDir: true,
    minify: false,
  },
}

export default config
