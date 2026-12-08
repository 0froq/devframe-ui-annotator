#!/usr/bin/env node
import process from 'node:process'

async function main() {
  const { createCac } = await import('devframe/adapters/cac')
  const { default: devframe } = await import('./dist/node/index.mjs')
  const cli = createCac(devframe)
  await cli.parse(process.argv)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
