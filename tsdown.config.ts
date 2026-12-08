import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: {
    'node/index': 'src/node/index.ts',
    'node/cli': 'src/node/cli.ts',
    'node/setup': 'src/node/setup.ts',
    'client-script/index': 'src/client-script/index.ts',
  },
  format: 'esm',
  dts: true,
  outDir: 'dist',
  clean: false,
  // The host provides devframe; bundling it would duplicate the RPC runtime.
  external: ['devframe'],
})
