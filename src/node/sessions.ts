/** Which coding agent a session belongs to. */
export type AgentKind = 'pi' | 'claude' | 'codex'

/** One agent process found running with its cwd in the dev server directory. */
export interface AgentProcess {
  pid: number
  /** Process name, `pi`, `claude` or `codex`. */
  comm: string
  cwd: string
  /** Session ids the process or its children carry, oldest first. */
  sessionIds: string[]
}

/** A session file whose header says it belongs to this directory. */
export interface SessionRecord {
  id: string
  agent: AgentKind
  cwd: string
  /** Modification time in ms. Newer means more recently used. */
  mtime: number
  /** The name the user gave the session, when there is one. */
  name?: string
}

/** What the page shows in its one option. */
export interface OpenSession {
  id: string
  agent: AgentKind
  label: string
}

const AGENTS: AgentKind[] = ['pi', 'claude', 'codex']

function kindOf(comm: string): AgentKind | undefined {
  return AGENTS.find(agent => agent === comm)
}

function labelFor(record: SessionRecord): string {
  const name = record.name?.trim()
  return name ? `${record.agent} · ${name}` : `${record.agent} · ${record.id.slice(0, 8)}`
}

/**
 * The sessions a person can send an annotation to: one per agent process whose
 * cwd is this directory. A process that carries its own session id wins over
 * file dates, because a child process started mid-session would otherwise look
 * newer. Processes without one share the most recently touched files, one each.
 */
export function openSessions(
  dir: string,
  processes: AgentProcess[],
  records: SessionRecord[],
): OpenSession[] {
  const here = processes.filter(process => process.cwd === dir && kindOf(process.comm))
  const claimed = new Set<string>()
  const chosen: OpenSession[] = []

  for (const process of here) {
    const agent = kindOf(process.comm)!
    const own = [...process.sessionIds].reverse()
      .map(id => records.find(record => record.id === id && record.agent === agent && record.cwd === dir))
      .find((record): record is SessionRecord => record !== undefined)
    if (!own)
      continue
    claimed.add(own.id)
    chosen.push({ id: own.id, agent, label: labelFor(own) })
  }

  const idle = here.filter(process => !process.sessionIds.some(id => claimed.has(id)))
  if (idle.length === 0)
    return chosen

  const spare = records
    .filter(record => record.cwd === dir && !claimed.has(record.id))
    .sort((a, b) => b.mtime - a.mtime)

  for (const process of idle) {
    const agent = kindOf(process.comm)!
    const record = spare.find(candidate => candidate.agent === agent && !claimed.has(candidate.id))
    if (!record)
      continue
    claimed.add(record.id)
    chosen.push({ id: record.id, agent, label: labelFor(record) })
  }

  return chosen
}

/** Pi stores a cwd's sessions under `sessions/--<path-with-dashes>--`. */
export function piSessionDir(agentDir: string, cwd: string): string {
  const safe = `--${cwd.replace(/^[/\\]/, '').replace(/[/\\:]/g, '-')}--`
  return `${agentDir}/sessions/${safe}`
}

/** Claude Code stores a project under `projects/-<path-with-dashes>`. */
export function claudeProjectKey(cwd: string): string {
  return `-${cwd.replace(/^[/\\]/, '').replace(/\//g, '-').replace(/\./g, '-')}`
}

/** The id and cwd from a pi session file's first line, or nothing. */
export function piSessionFromHeader(line: string): { id: string, cwd: string } | undefined {
  const parsed = parse(line)
  if (!parsed || parsed.type !== 'session')
    return undefined
  if (typeof parsed.id !== 'string' || typeof parsed.cwd !== 'string')
    return undefined
  return { id: parsed.id, cwd: parsed.cwd }
}

/** The last name a pi session was given, read from the tail of its file. */
export function piSessionName(tail: string): string | undefined {
  let name: string | undefined
  for (const line of tail.split('\n')) {
    const parsed = parse(line)
    if (parsed?.type === 'session_info' && typeof parsed.name === 'string' && parsed.name)
      name = parsed.name
  }
  return name
}

/** The id and cwd from a Codex session meta line, or nothing. */
export function codexSessionFromHeader(line: string): { id: string, cwd: string } | undefined {
  const parsed = parse(line)
  const payload = parsed?.type === 'session_meta' ? parsed.payload : undefined
  if (!payload || typeof payload !== 'object')
    return undefined
  const meta = payload as { session_id?: unknown, cwd?: unknown }
  if (typeof meta.session_id !== 'string' || typeof meta.cwd !== 'string')
    return undefined
  return { id: meta.session_id, cwd: meta.cwd }
}

function parse(line: string): { type?: unknown, id?: unknown, cwd?: unknown, name?: unknown, payload?: unknown } | undefined {
  try {
    return JSON.parse(line) as { type?: unknown }
  }
  catch {
    return undefined
  }
}
