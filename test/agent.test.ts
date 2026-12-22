import type { AgentResourceInput, AgentToolInput, DevframeAgentHost } from 'devframe'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Annotation, AnnotationTarget } from '../src/shared/types.ts'
import { DEFAULT_WAIT_SEC, MAX_WAIT_SEC } from '../src/shared/base-path.ts'
import { createRuntime } from '../src/node/runtime.ts'
import { clampTimeout, readWaitArgs, registerAgentSurface, resolveWaitSession } from '../src/node/agent.ts'

const target: AnnotationTarget = {
  selector: '#go',
  selectorChain: ['#go'],
  tagName: 'button',
  description: 'button',
  boundingBox: { x: 0, y: 0, width: 1, height: 1 },
  outerHTML: '<button id="go">Go</button>',
}

interface FakeAgent {
  host: DevframeAgentHost
  tools: AgentToolInput[]
  resources: AgentResourceInput[]
}

function fakeAgent(): FakeAgent {
  const tools: AgentToolInput[] = []
  const resources: AgentResourceInput[] = []
  const handle = { dispose: () => {} }
  // SAFETY: the surface only calls these two methods and reads the returned
  // handles; the rest of the host (events, unregister) is unused here.
  const host = {
    registerTool: (tool: AgentToolInput) => {
      tools.push(tool)
      return handle
    },
    registerResource: (resource: AgentResourceInput) => {
      resources.push(resource)
      return handle
    },
  } as unknown as DevframeAgentHost
  return { host, tools, resources }
}

function annotationBut(overrides: Partial<Annotation> = {}): Annotation {
  return {
    id: 'a1',
    comment: 'move this',
    createdAt: 1,
    updatedAt: 1,
    status: 'open',
    target,
    route: '/',
    url: 'http://localhost/',
    ...overrides,
  }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('registrations', () => {
  it('registers the blocking tool and the resource under the devframe id', () => {
    const runtime = createRuntime()
    const agent = fakeAgent()

    registerAgentSurface(agent.host, runtime)

    // `ui-annotator:list` comes from the RPC function's own `agent` metadata, so
    // registering it here as well would duplicate the tool id.
    expect(agent.tools.map(tool => tool.id)).toEqual(['ui-annotator:wait'])
    expect(agent.tools.map(tool => tool.safety)).toEqual(['read'])
    expect(agent.resources.map(resource => resource.id)).toEqual(['annotations'])
  })

  it('advertises the wait arguments as one optional object', () => {
    const runtime = createRuntime()
    const agent = fakeAgent()

    registerAgentSurface(agent.host, runtime)

    expect(agent.tools[0]!.args).toHaveLength(1)
  })

  it('reads every annotation from the resource', () => {
    const runtime = createRuntime()
    const agent = fakeAgent()
    runtime.store.add({ comment: 'x', target, route: '/', url: 'http://x/' })
    registerAgentSurface(agent.host, runtime)

    expect(agent.resources[0]!.read()).toEqual({ json: runtime.store.list() })
  })
})

describe('wait tool', () => {
  it('returns the annotation that arrives and marks it delivered', async () => {
    const runtime = createRuntime()
    const agent = fakeAgent()
    registerAgentSurface(agent.host, runtime)
    const wait = agent.tools[0]!.handler as (args?: unknown) => Promise<{ annotations: Annotation[], timedOut: boolean }>

    const pendingResult = wait({ arg0: { timeoutSec: 30 } })
    // The real path: stored first, then offered to the queue.
    const stored = runtime.store.add({ comment: 'move this', target, route: '/', url: 'http://localhost/' })
    runtime.queue.push(stored)
    await vi.advanceTimersByTimeAsync(0)

    const result = await pendingResult
    expect(result.timedOut).toBe(false)
    expect(result.annotations[0]?.status).toBe('delivered')
    expect(runtime.store.get(stored.id)?.status).toBe('delivered')
  })

  it('returns timedOut after the deadline instead of throwing', async () => {
    const runtime = createRuntime()
    const agent = fakeAgent()
    registerAgentSurface(agent.host, runtime)
    const wait = agent.tools[0]!.handler as (args?: unknown) => Promise<{ annotations: Annotation[], timedOut: boolean }>

    const pendingResult = wait({ arg0: { timeoutSec: 2 } })
    await vi.advanceTimersByTimeAsync(2000)

    await expect(pendingResult).resolves.toEqual({ annotations: [], timedOut: true })
  })

  it('returns immediately when something is already held', async () => {
    const runtime = createRuntime()
    const agent = fakeAgent()
    registerAgentSurface(agent.host, runtime)
    runtime.queue.push(annotationBut())
    const wait = agent.tools[0]!.handler as (args?: unknown) => Promise<{ annotations: Annotation[], timedOut: boolean }>

    await expect(wait({ arg0: { timeoutSec: 30 } })).resolves.toMatchObject({ timedOut: false })
  })
})

describe('readWaitArgs', () => {
  it('unwraps the positional wrapper an MCP client sends', () => {
    expect(readWaitArgs({ arg0: { timeoutSec: 5, session: 'pi' } })).toEqual({ timeoutSec: 5, session: 'pi' })
  })

  it('accepts a bare object and nothing at all', () => {
    expect(readWaitArgs({ timeoutSec: 3 })).toEqual({ timeoutSec: 3 })
    expect(readWaitArgs(undefined)).toEqual({})
  })
})

describe('resolveWaitSession', () => {
  it('keeps an explicit session ahead of the process environment', () => {
    expect(resolveWaitSession({ session: 'named' }, { PI_SESSION_ID: 'from-env' })).toBe('named')
  })

  it('reads the id the agent process already carries', () => {
    expect(resolveWaitSession({}, { PI_SESSION_ID: 'pi-1' })).toBe('pi-1')
    expect(resolveWaitSession({}, { CLAUDE_CODE_SESSION_ID: 'claude-1' })).toBe('claude-1')
    expect(resolveWaitSession({}, { CODEX_THREAD_ID: 'codex-1' })).toBe('codex-1')
    expect(resolveWaitSession({}, {})).toBeUndefined()
  })
})

describe('clampTimeout', () => {
  it('defaults, caps and rejects nonsense', () => {
    expect(clampTimeout(undefined)).toBe(DEFAULT_WAIT_SEC)
    expect(clampTimeout(10)).toBe(10)
    expect(clampTimeout(9999)).toBe(MAX_WAIT_SEC)
    expect(clampTimeout(0)).toBe(DEFAULT_WAIT_SEC)
    expect(clampTimeout(-5)).toBe(DEFAULT_WAIT_SEC)
    expect(clampTimeout(Number.NaN)).toBe(DEFAULT_WAIT_SEC)
  })
})
