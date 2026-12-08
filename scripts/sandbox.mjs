#!/usr/bin/env node
/**
 * The sandbox app with the dock mounted. Builds the package first when it is
 * missing: without `dist/app` the dock iframe renders an empty frame, which
 * reads as "it does not work".
 */
import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')

function run(cmd, args) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(cmd, args, { cwd: ROOT, stdio: 'inherit' })
    child.on('exit', code => (code === 0 ? resolveRun() : reject(new Error(`${cmd} ${args.join(' ')} exited with ${code}`))))
  })
}

const built = () => existsSync(resolve(ROOT, 'dist/app/index.html')) && existsSync(resolve(ROOT, 'dist/client-script/index.mjs'))

if (!built()) {
  console.log('\n▸ building the package first (the dock has nothing to serve without it)')
  await run('pnpm', ['build'])
}

const vite = spawn('pnpm', ['exec', 'vite', '--config', 'sandbox/vite.config.ts'], { cwd: ROOT, stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => vite.kill(signal))
vite.on('exit', code => process.exit(code ?? 0))
