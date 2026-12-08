import { defineConfig } from 'tsdown'

// Node side. `devframe` stays external: the host owns it.
export default defineConfig({
  entry: {
    'node/index': 'src/node/index.ts',
    'node/cli': 'src/node/cli.ts',
    'node/setup': 'src/node/setup.ts',
  },
  format: 'esm',
  dts: true,
  outDir: 'dist',
  clean: false,
  deps: { neverBundle: ['devframe'] },
})
