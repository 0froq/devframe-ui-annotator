import type { DeliverySink } from './types.ts'
import type { CommandSinkConfig } from './command.ts'
import type { FileSinkConfig } from './file.ts'
import type { HttpSinkConfig } from './http.ts'
import { createCommandSink } from './command.ts'
import { createFileSink } from './file.ts'
import { createHttpSink } from './http.ts'

export type { CommandSinkConfig, DeliverySink, FileSinkConfig, HttpSinkConfig }

export interface SinkConfig {
  http?: HttpSinkConfig
  file?: FileSinkConfig
  /** Arbitrary code execution. Only built when this is present. */
  command?: CommandSinkConfig
}

/**
 * Turn the author's config into sinks. The blocking queue is not here: it is
 * always on, and it is not a delivery target but the wait itself.
 */
export function resolveSinks(config: SinkConfig = {}, extra: DeliverySink[] = []): DeliverySink[] {
  const sinks: DeliverySink[] = []
  if (config.http)
    sinks.push(createHttpSink(config.http))
  if (config.file)
    sinks.push(createFileSink(config.file))
  if (config.command)
    sinks.push(createCommandSink(config.command))
  return [...sinks, ...extra]
}
