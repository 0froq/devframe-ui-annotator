#!/usr/bin/env node

// The CLI lives in the built bundle so `bin.mjs` has nothing to transpile.
import('./dist/node/cli.mjs').catch((error) => {
  console.error(error)
  process.exit(1)
})
