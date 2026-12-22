import type { AgentHandle, DevframeAgentHost } from 'devframe'
import { s } from 'devframe/utils/simple-schema'
import type { Annotation } from '../shared/types.ts'
import { DEFAULT_WAIT_SEC, MAX_WAIT_SEC } from '../shared/base-path.ts'
import type { AnnotateRuntime } from './runtime.ts'
import { annotationSchema } from './rpc/schemas.ts'

export interface WaitArgs {
  timeoutSec?: number
  session?: string
}

/**
 * What an MCP client actually sends. `args` on a tool is descriptive: the
 * handler gets the caller's arguments object as-is, and a single positional
 * schema arrives wrapped in `arg0`.
 */
export interface WaitToolInput {
  arg0?: WaitArgs
}

/** Accept both shapes: the positional wrapper an MCP client sends, and a bare object. */
export function readWaitArgs(input?: WaitToolInput | WaitArgs): WaitArgs {
  if (!input)
    return {}
  if ('arg0' in input && input.arg0 !== null && typeof input.arg0 === 'object')
    return input.arg0
  return input as WaitArgs
}

/**
 * The session a `wait` call belongs to. An explicit `session` argument wins, so
 * an agent can still name one. Otherwise the id comes from the process that
 * called, which is what the page's option lists.
 */
export function resolveWaitSession(args: WaitArgs, env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (args.session)
    return args.session
  return env.PI_SESSION_ID || env.CLAUDE_CODE_SESSION_ID || env.CODEX_THREAD_ID || env.CODEX_SESSION_ID || undefined
}

/** Clamp a caller's budget into something every MCP client can live with. */
export function clampTimeout(timeoutSec: number | undefined): number {
  const requested = timeoutSec ?? DEFAULT_WAIT_SEC
  if (!Number.isFinite(requested) || requested <= 0)
    return DEFAULT_WAIT_SEC
  return Math.min(requested, MAX_WAIT_SEC)
}

/**
 * The agent surface: a pull tool, the blocking tool the whole design rests on,
 * and one resource. Registered through `ctx.agent`, so any MCP client that
 * reaches this devframe gets them with no extra wiring.
 */
export function registerAgentSurface(agent: DevframeAgentHost, runtime: AnnotateRuntime): AgentHandle[] {
  const handles: AgentHandle[] = []

  // `ui-annotator:list` is not registered here: the RPC function carries its own
  // `agent` metadata, and registering both makes the same tool id appear twice.

  handles.push(agent.registerTool({
    id: 'ui-annotator:wait',
    title: 'Wait for a DOM annotation',
    description: 'Wait for the user to pin an element and write a comment. Returns as soon as an annotation is created, or after timeoutSec with timedOut: true. Call this when asked to wait for UI feedback from the browser, and call it again after a timeout.',
    safety: 'read',
    tags: ['dom', 'ui', 'blocking'],
    args: [s.object({
      timeoutSec: s.optional(s.number()),
      session: s.optional(s.string()),
    })],
    handler: async (input?: WaitToolInput | WaitArgs) => {
      const args = readWaitArgs(input)
      const result = await runtime.queue.wait({
        timeoutSec: clampTimeout(args.timeoutSec),
        session: resolveWaitSession(args),
      })
      // A handed-over annotation is delivered by definition; the panel shows it.
      const annotations: Annotation[] = []
      for (const annotation of result.annotations) {
        const updated = runtime.store.update(annotation.id, { status: 'delivered' })
        annotations.push(updated ?? { ...annotation, status: 'delivered' })
      }
      await runtime.store.flush()
      return { annotations, timedOut: result.timedOut }
    },
  }))

  handles.push(agent.registerResource({
    id: 'annotations',
    name: 'DOM annotations',
    description: 'Every annotation with comment, target, component, and status.',
    read: () => ({ json: runtime.store.list() }),
  }))

  return handles
}

/** The schema the resource and the tools agree on. Exported for tests. */
export { annotationSchema }
