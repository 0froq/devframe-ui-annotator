#!/usr/bin/env node
/**
 * Same-origin playground: one origin serves the fixture page, the page script
 * the dock imports, and the panel SPA it frames.
 *
 *   node playgrounds/server.mjs            → http://localhost:4478/react/
 *   node playgrounds/server.mjs vue        → http://localhost:4478/vue/
 *
 * Both fixtures are built first: `pnpm build:fixtures`.
 */
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { H3, toNodeHandler } from 'h3'
import { initDevframe } from 'devframe/initiate'
import { getPort } from 'devframe/utils/get-port'
import { mountStaticHandler } from 'devframe/utils/serve-static'
import { resolve } from 'pathe'
import { createAnnotateDevframe } from '../src/node/index.ts'

const HERE = fileURLToPath(new URL('.', import.meta.url))
const ROOT = resolve(HERE, '..')

const devframe = createAnnotateDevframe()
const basePath = devframe.basePath
const injectDir = resolve(ROOT, 'dist/client-script')
const panelDir = resolve(ROOT, 'dist/app')

function requireBuilt(path, hint) {
  if (!existsSync(path)) {
    console.error(`\n[ui-annotator playground] missing ${path}\n  → run \`${hint}\` first.\n`)
    process.exit(1)
  }
}

async function main() {
  const fixture = process.argv[2] === 'vue' ? 'vue' : 'react'

  requireBuilt(resolve(injectDir, 'index.mjs'), 'pnpm build')
  requireBuilt(resolve(panelDir, 'index.html'), 'pnpm build')
  // Only the fixture being served: building the other one is not this run's job.
  requireBuilt(resolve(HERE, `${fixture}/dist/index.html`), 'pnpm build:fixtures')

  const bindHost = '127.0.0.1'
  const port = await getPort({ host: bindHost, port: 4478 })
  const app = new H3()

  mountStaticHandler(app, '/react/', resolve(HERE, 'react/dist'))
  mountStaticHandler(app, '/vue/', resolve(HERE, 'vue/dist'))
  mountStaticHandler(app, '/__df-inject/', injectDir)

  const server = createServer(toNodeHandler(app))
  const origin = `http://localhost:${port}`
  const instance = initDevframe(devframe, {
    base: basePath,
    distDir: panelDir,
    app,
    server,
    host: bindHost,
    origin,
    auth: false,
  })
  await new Promise(resolve => server.listen(port, bindHost, resolve))
  await instance.ready

  process.stdout.write(`\n  UI Annotator playground: ${origin}/${fixture}/\n  panel: ${origin}${basePath}\n\n`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
