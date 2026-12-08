import type { UserConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import UnoCSS from 'unocss/vite'

const config: UserConfig = {
  root: fileURLToPath(new URL('.', import.meta.url)),
  // The panel is served from a mount path the host decides, so every asset URL
  // stays relative and the SPA reads its base from `document.baseURI`.
  base: './',
  plugins: [vue(), UnoCSS(fileURLToPath(new URL('./uno.config.ts', import.meta.url)))],
  build: {
    outDir: '../../dist/app',
    emptyOutDir: true,
  },
}

export default config
