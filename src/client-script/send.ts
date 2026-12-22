import type { Draft } from './annotate-ui.ts'

/** One agent session the node side can still name. The page no longer offers it. */
export interface SessionChoice {
  id: string
  label: string
}

/**
 * The page cannot import `devframe/client`: that bundle reads `window.location`
 * at module scope and breaks under a test runner. So this speaks the wire
 * directly. `__connection.json` names the socket. The shape (`t: 'q'`, `m`,
 * `a`, `i`) is birpc's, which is what the devframe server speaks, and a query
 * answer comes back as a structured-clone string prefixed with `s:`.
 */
const CONNECTION_CANDIDATES = [
  '/__devframes/ui-annotator/__connection.json',
  '/__ui-annotator/__connection.json',
]

interface ConnectionMeta {
  websocket?: { path?: string } | string | number
}

/**
 * The first `__connection.json` that actually describes a socket. A host may
 * answer the annotator's own path with the app's HTML, so a candidate only
 * counts when it parses as connection meta.
 */
async function readConnection(): Promise<{ meta: ConnectionMeta, metaUrl: string }> {
  for (const candidate of CONNECTION_CANDIDATES) {
    try {
      const response = await fetch(candidate)
      if (response.ok === false)
        continue
      const meta = await response.json() as ConnectionMeta
      if (!meta || typeof meta !== 'object' || meta.websocket === undefined)
        continue
      return { meta, metaUrl: new URL(candidate, window.location.href).href }
    }
    catch {
      // The next candidate may be the host that actually serves the devframe.
    }
  }
  throw new Error('ui-annotator: no connection meta')
}

function socketUrl(meta: ConnectionMeta, metaUrl: string): string {
  const websocket = meta.websocket
  const path = typeof websocket === 'object' && websocket
    ? websocket.path ?? '__ws'
    : String(websocket ?? '__ws')
  // An absolute path is already host-rooted. A relative one is relative to the
  // meta that named it, never to the page the user is looking at.
  const url = path.startsWith('/')
    ? new URL(path, window.location.origin)
    : new URL(path, metaUrl)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return url.href
}

async function openSocket(): Promise<WebSocket> {
  const { meta, metaUrl } = await readConnection()
  const url = socketUrl(meta, metaUrl)

  const socket = new WebSocket(url)
  await new Promise<void>((resolve, reject) => {
    let settled = false
    socket.addEventListener('open', () => {
      if (settled)
        return
      settled = true
      resolve()
    })
    socket.addEventListener('error', () => {
      if (settled)
        return
      settled = true
      reject(new Error('ui-annotator: socket failed to open'))
    })
  })
  return socket
}

interface RpcReply {
  i?: string
  r?: unknown
  e?: unknown
}

/** Ask the node side one question and wait for its answer. */
function query(socket: WebSocket, id: string, method: string, args: unknown[]): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent): void => {
      const reply = decode(String(event.data))
      if (!reply || reply.i !== id)
        return
      socket.removeEventListener('message', onMessage)
      if (reply.e)
        reject(new Error('ui-annotator: query failed'))
      else
        resolve(reply.r)
    }
    socket.addEventListener('message', onMessage)
    socket.send(JSON.stringify({ t: 'q', i: id, m: method, a: args }))
  })
}

/** A birpc reply is either plain JSON or a structured-clone string. */
function decode(raw: string): RpcReply | undefined {
  try {
    return JSON.parse(raw.startsWith('s:') ? raw.slice(2) : raw) as RpcReply
  }
  catch {
    return undefined
  }
}

/** The agent sessions open in this dev server's directory. */
export async function fetchSessions(): Promise<SessionChoice[]> {
  const socket = await openSocket()
  try {
    const result = await query(socket, 'ui-annotator-sessions', 'ui-annotator:sessions', []) as {
      sessions?: SessionChoice[]
    }
    return result.sessions ?? []
  }
  finally {
    socket.close()
  }
}

/**
 * Hand the notes to the node side, which wakes the agent waiting on
 * `ui-annotator:wait`.
 */
export async function sendDrafts(drafts: Draft[]): Promise<void> {
  const socket = await openSocket()
  const route = window.location.pathname
  const href = window.location.href
  for (const draft of drafts) {
    socket.send(JSON.stringify({
      t: 'q',
      i: `ui-annotator-${draft.id}`,
      m: 'ui-annotator:add',
      a: [{
        comment: draft.comment,
        target: draft.target,
        route,
        url: href,
      }],
    }))
  }
  socket.close()
}
