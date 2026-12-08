import type { DevframeRpcClient } from 'devframe/client'
import type { Annotation, AnnotationStatus } from '../shared/types.ts'
import { connectDevframe } from 'devframe/client'
import { ANNOTATIONS_STATE_KEY, DEFAULT_ID } from '../shared/base-path.ts'

export interface NewAnnotation {
  comment: string
  target: Annotation['target']
  route: string
  url: string
  targetSession?: string
}

export interface WaiterInfo {
  session?: string
  since: number
}

export interface PanelApi {
  client: DevframeRpcClient
  /** Latest snapshot the server pushed. */
  current: () => Annotation[]
  /** Called on every server-side change to the list. */
  subscribe: (listener: () => void) => () => void
  add: (input: NewAnnotation) => Promise<Annotation>
  update: (id: string, patch: { comment?: string, status?: AnnotationStatus }) => Promise<Annotation | null>
  remove: (id: string) => Promise<boolean>
  waiters: () => Promise<WaiterInfo[]>
  status: () => DevframeRpcClient['status']
}

/**
 * The panel's only door to the node side: the RPC namespace for writes and one
 * shared-state key for the live list, so a second tab stays in sync with no
 * polling.
 */
export async function connectApi(options: { baseURL?: string } = {}): Promise<PanelApi> {
  const client = await connectDevframe({ baseURL: options.baseURL ?? './' })
  await client.ensureTrusted(10_000).catch(() => {})

  const call = <T>(name: string, ...args: unknown[]): Promise<T> =>
    (client.call as (name: string, ...args: unknown[]) => Promise<T>)(`${DEFAULT_ID}:${name}`, ...args)

  const state = await client.sharedState.get<Annotation[]>(ANNOTATIONS_STATE_KEY)
  let snapshot = state.value() as Annotation[]
  const listeners = new Set<() => void>()
  state.on('updated', (next) => {
    snapshot = next as Annotation[]
    for (const listener of listeners)
      listener()
  })

  return {
    client,
    current: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    add: input => call<Annotation>('add', input),
    update: (id, patch) => call<Annotation | null>('update', { id, ...patch }),
    remove: async (id) => {
      const result = await call<{ removed: boolean }>('remove', { id })
      return result.removed
    },
    waiters: async () => {
      const result = await call<{ waiters: WaiterInfo[] }>('waiters')
      return result.waiters
    },
    status: () => client.status,
  }
}
