import type { Annotation } from '../../shared/types.ts'
import type { DeliverySink } from './types.ts'
import { spawn } from 'node:child_process'

export interface CommandSinkConfig {
  /** Executable to run. Resolved through `PATH` like a shell would. */
  command: string
  args?: string[]
  /** Kill the child after this many milliseconds. Default 10s. */
  timeoutMs?: number
}

const DEFAULT_TIMEOUT_MS = 10_000

/**
 * Pipe the annotation JSON into a process's stdin.
 *
 * This is arbitrary code execution by design: the command comes from the
 * author's devframe config and is never discovered implicitly. It exists for
 * harnesses that take a prompt on stdin and have no inbound hook.
 */
export function createCommandSink(config: CommandSinkConfig): DeliverySink {
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS
  return {
    id: 'command',
    deliver(annotation: Annotation) {
      return new Promise<void>((resolve, reject) => {
        // `shell: false` on purpose: args stay args, no interpolation.
        const child = spawn(config.command, config.args ?? [], { stdio: ['pipe', 'ignore', 'pipe'] })
        const timer = setTimeout(() => {
          child.kill('SIGKILL')
          reject(new Error(`command sink timed out after ${timeoutMs}ms`))
        }, timeoutMs)

        let stderr = ''
        child.stderr?.on('data', (chunk: Buffer) => {
          stderr += chunk.toString()
        })
        child.on('error', (error) => {
          clearTimeout(timer)
          reject(error)
        })
        child.on('close', (code) => {
          clearTimeout(timer)
          if (code === 0)
            resolve()
          else
            reject(new Error(`command sink exited with ${code}${stderr ? `: ${stderr.trim()}` : ''}`))
        })

        child.stdin.end(JSON.stringify(annotation))
      })
    },
  }
}
