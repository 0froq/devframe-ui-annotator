import type { Annotation } from '../../shared/types.ts'
import type { DeliverySink } from './types.ts'
import { mkdir, appendFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export interface FileSinkConfig {
  path: string
}

/**
 * One JSON line per annotation, so `tail -f` or a watcher can pick it up. The
 * directory is created on first write: a fresh clone has neither.
 */
export function createFileSink(config: FileSinkConfig): DeliverySink {
  let prepared = false
  return {
    id: 'file',
    async deliver(annotation: Annotation) {
      if (!prepared) {
        await mkdir(dirname(config.path), { recursive: true })
        prepared = true
      }
      await appendFile(config.path, `${JSON.stringify(annotation)}\n`, 'utf8')
    },
  }
}
