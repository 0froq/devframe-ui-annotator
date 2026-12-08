import { fileURLToPath } from 'node:url'
import { defineDevframe } from 'devframe'
import pkg from '../../package.json' with { type: 'json' }
import { setupAnnotate } from './setup.ts'

/** Devframe id. Prefixes the RPC namespace, the in-page channel and the mount path. */
const DEFAULT_ID = 'ui-annotator'
/** Mount path a host serves the panel under. */
const BASE_PATH = '/__ui-annotator/'

/** Absolute path to the built panel SPA (written by `build:app`). */
const clientAssets = fileURLToPath(new URL('../app/', import.meta.url))

export interface AnnotateDevframeOptions {
  /** Override the devframe id, the mount path default and the CLI command. */
  id?: string
  /** Override the mount path. Defaults to `/__ui-annotator/`. */
  basePath?: string
}

/**
 * Build the devframe definition. The same object runs standalone (`bin.mjs`)
 * and inside a host (`@devframes/vite`, hub).
 */
export function createAnnotateDevframe(options: AnnotateDevframeOptions = {}) {
  const id = options.id ?? DEFAULT_ID
  return defineDevframe({
    id,
    name: 'UI Annotator',
    version: pkg.version,
    packageName: pkg.name,
    importMetaUrl: import.meta.url,
    description: pkg.description,
    homepage: pkg.homepage,
    icon: 'ph:cursor-duotone',
    basePath: options.basePath ?? BASE_PATH,
    clientAssets,
    cli: {
      command: 'devframe-ui-annotator',
      port: 9899,
    },
    setup(ctx) {
      setupAnnotate(ctx, { id })
    },
  })
}

export default createAnnotateDevframe
