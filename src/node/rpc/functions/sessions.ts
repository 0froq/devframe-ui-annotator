import { defineRpcFunction } from 'devframe'
import { s } from 'devframe/utils/simple-schema'
import type { AnnotateRuntime } from '../../runtime.ts'

const sessionSchema = s.object({
  id: s.string(),
  agent: s.picklist(['pi', 'claude', 'codex']),
  label: s.string(),
})

/**
 * The agent sessions open in this dev server's directory. The page shows them
 * as the one option for where a note goes.
 */
export function listSessions(runtime: AnnotateRuntime) {
  return defineRpcFunction({
    name: 'sessions',
    type: 'query',
    jsonSerializable: true,
    args: [],
    returns: s.object({ sessions: s.array(sessionSchema) }),
    handler: async () => ({ sessions: await runtime.sessions() }),
  })
}
