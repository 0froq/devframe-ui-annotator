import process from 'node:process'
import { createCac } from 'devframe/adapters/cac'
import { createAnnotateDevframe } from './index.ts'

await createCac(createAnnotateDevframe()).parse(process.argv)
