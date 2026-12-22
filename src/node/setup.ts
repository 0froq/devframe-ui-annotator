import type { DevframeNodeContext } from 'devframe'
import type { Annotation } from '../shared/types.ts'
import { RPC_NAMESPACE } from '../shared/base-path.ts'
import { createRuntime, type AnnotateRuntime } from './runtime.ts'
import { registerAgentSurface } from './agent.ts'
import { buildServerFunctions } from './rpc/index.ts'
import { readOpenSessions } from './session-source.ts'
import type { DeliverySink } from './sinks/types.ts'

export interface AnnotateRuntimeOptions {
  /** Persist annotations to this JSON file. In memory when omitted. */
  persistTo?: string
  /** Extra delivery targets beyond the wait queue. */
  sinks?: DeliverySink[]
}

/**
 * Register everything the node side owns: the RPC namespace the panel calls,
 * the agent surface an MCP client reaches, and the shared state the panel
 * mirrors. Returns the runtime so a host (or a test) can drive it directly.
 */
export async function setupAnnotate(
  ctx: DevframeNodeContext,
  options: AnnotateRuntimeOptions = {},
): Promise<AnnotateRuntime> {
  const runtime = createRuntime({
    persistTo: options.persistTo,
    sinks: options.sinks,
    sessions: () => Promise.resolve(readOpenSessions(ctx.cwd)),
  })
  await runtime.store.ready

  const ns = ctx.scope(RPC_NAMESPACE)
  for (const fn of buildServerFunctions(runtime))
    ns.rpc.register(fn)

  registerAgentSurface(ctx.agent, runtime)

  const state = await ns.rpc.sharedState<Annotation[]>('annotations', {
    initialValue: runtime.store.list(),
  })
  runtime.store.subscribe(() => {
    const next = runtime.store.list()
    state.mutate((draft) => {
      draft.length = 0
      draft.push(...next)
    })
  })

  return runtime
}
