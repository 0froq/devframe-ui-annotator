#!/usr/bin/env node
/**
 * One command, no prerequisites: builds whatever is missing, then starts a
 * playground with the dock attached to a demo app.
 *
 *   pnpm demo          → the React fixture
 *   pnpm demo vue      → the Vue fixture
 */
import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
const fixture = process.argv[2] === 'vue' ? 'vue' : 'react'

const steps = [
  {
    name: 'build the package',
    check: () => existsSync(resolve(ROOT, 'dist/app/index.html')) && existsSync(resolve(ROOT, 'dist/client-script/index.mjs')),
    cmd: 'pnpm',
    args: ['build'],
  },
  {
    name: `build the ${fixture} fixture`,
    check: () => existsSync(resolve(ROOT, `playgrounds/${fixture}/dist/index.html`)),
    cmd: 'pnpm',
    args: ['exec', 'vite', 'build', '--config', `playgrounds/${fixture}/vite.config.ts`],
  },
]

function run(cmd, args) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(cmd, args, { cwd: ROOT, stdio: 'inherit' })
    child.on('exit', code => (code === 0 ? resolveRun() : reject(new Error(`${cmd} exited with ${code}`))))
  })
}

for (const step of steps) {
  if (step.check())
    continue
  console.log(`\n▸ ${step.name}`)
  try {
    await run(step.cmd, step.args)
  }
  catch (error) {
    console.error(`\n✗ ${step.name} failed. Fix that first:\n  ${step.cmd} ${step.args.join(' ')}\n`)
    throw error
  }
}

console.log(`\n▸ starting the playground`)
const server = spawn(process.execPath, ['playgrounds/server.mjs', fixture], { cwd: ROOT, stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => server.kill(signal))
server.on('exit', code => process.exit(code ?? 0))
