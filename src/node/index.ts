import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { defineDevframe } from 'devframe'
import pkg from '../../package.json' with { type: 'json' }
import { BASE_PATH, DEFAULT_ID } from '../shared/base-path.ts'
import { setupAnnotate } from './setup.ts'
import type { DeliverySink } from './sinks/types.ts'
import type { SinkConfig } from './sinks/index.ts'
import { resolveSinks } from './sinks/index.ts'

/**
 * Absolute path to the built panel SPA (written by `build:app`).
 *
 * Resolved through this package's own `package.json` rather than off
 * `import.meta.url`: the bundler may hoist this module into a shared chunk
 * whose on-disk depth differs from the entry's, which would point at the repo
 * root instead of `dist/app`.
 */
function resolveClientAssets(): string {
  try {
    const pkgJson = createRequire(import.meta.url).resolve(`${pkg.name}/package.json`)
    return fileURLToPath(new URL('./dist/app/', pathToFileURL(pkgJson)))
  }
  catch {
    return fileURLToPath(new URL('../../dist/app/', import.meta.url))
  }
}

const clientAssets = resolveClientAssets()

/**
 * Absolute path to the built page script. Declared as the dock's `clientScript`
 * so a host (hub, Vite DevTools, the CLI) imports it into the user app's page
 * with no wiring of its own — resolved through the package's `./client-script`
 * export for the same reason as `clientAssets` above.
 */
function resolveClientScriptBundle(): string {
  try {
    return createRequire(import.meta.url).resolve(`${pkg.name}/client-script`)
  }
  catch {
    return fileURLToPath(new URL('../../dist/client-script/index.mjs', import.meta.url))
  }
}

export interface AnnotateDevframeOptions {
  /** Override the devframe id, the mount path default and the CLI command. */
  id?: string
  /** Override the mount path. Defaults to `/__ui-annotator/`. */
  basePath?: string
  /** Persist annotations to this JSON file. In memory when omitted. */
  persistTo?: string
  /** Extra delivery targets beyond the blocking wait queue. */
  sinks?: DeliverySink[]
  /** Configured sinks by id. `command` needs an explicit entry here. */
  config?: SinkConfig
  /** Max characters of `outerHTML` kept per target. Default 4000. */
  maxHtmlChars?: number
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
    dock: {
      // Ours is a page script, not a panel-only tool: it has to be live as soon
      // as the app loads, so the dock does not gate it.
      category: '~builtin',
      clientScript: {
        importFrom: resolveClientScriptBundle(),
        eager: true,
      },
    },
    cli: {
      command: 'devframe-ui-annotator',
      port: 9899,
    },
    async setup(ctx) {
      await setupAnnotate(ctx, {
        persistTo: options.persistTo,
        sinks: resolveSinks(options.config, options.sinks),
      })
    },
  })
}

export default createAnnotateDevframe
