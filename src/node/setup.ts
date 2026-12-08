import type { DevframeNodeContext } from 'devframe'

export interface AnnotateRuntimeOptions {
  /** Resolved devframe id, used to namespace RPC ids and the channel name. */
  id: string
}

/**
 * Register everything the node side owns: RPC functions, the agent surface and
 * the delivery sinks. Called from the definition's `setup(ctx)`.
 *
 * Populated by T9 (RPC), T10 (agent surface) and T12 (sinks).
 */
export function setupAnnotate(_ctx: DevframeNodeContext, _options: AnnotateRuntimeOptions): void {}
