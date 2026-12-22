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
      // The page script has to be live as soon as the app loads, so the dock
      // does not gate it. The hub still registers this as an iframe dock; the
      // setup below replaces that with a toggle action, since the definition's
      // dock type cannot say `action`.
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
      // A host's own configure hook runs after every setup and can re-register
      // the iframe dock. Replace it on the next turn, once that has settled.
      const docks = ctx as {
        frames?: { id: string, base: string }[]
        docks?: {
          register: (entry: {
            id: string
            type: 'action'
            toggle: boolean
            title: string
            icon: string
            category: string
            defaultOrder: number
            action: { importFrom: string, importName: string, eager: boolean }
          }, force?: boolean) => void
        }
      }
      setTimeout(() => {
        docks.docks?.register({
          id,
          type: 'action',
          toggle: true,
          title: 'Annotate',
          icon: 'ph:cursor-duotone',
          category: '~builtin',
          // Lower sorts earlier. The bar keeps the first few, so this has to
          // beat the other docks or the click lands in the overflow.
          defaultOrder: -100,
          action: {
            // The hub serves the built page script under this devframe's
            // mount. A filesystem path never loads in the browser.
            importFrom: `${(docks.frames?.find(frame => frame.id === id)?.base ?? (options.basePath ?? BASE_PATH)).replace(/\/?$/, '/')}__page-script/index.mjs`,
            importName: 'startAnnotating',
            eager: true,
          },
        }, true)
      }, 0)
    },
  })
}

export default createAnnotateDevframe
