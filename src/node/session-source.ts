import { execFileSync } from 'node:child_process'
import { closeSync, openSync, readdirSync, readSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  claudeProjectKey,
  codexSessionFromHeader,
  openSessions,
  piSessionDir,
  piSessionFromHeader,
  piSessionName,
  type AgentKind,
  type AgentProcess,
  type OpenSession,
  type SessionRecord,
} from './sessions.ts'

const TAIL_BYTES = 80_000
const HEAD_BYTES = 4_000
const AGENTS: AgentKind[] = ['pi', 'claude', 'codex']

interface ListedProcess {
  pid: number
  ppid: number
  comm: string
}

interface RawProcess extends ListedProcess {
  cwd: string
  env: string
}

/** Agent sessions open with their cwd in `dir`. Empty when none are running. */
export function readOpenSessions(dir: string, env: NodeJS.ProcessEnv = process.env): OpenSession[] {
  return openSessions(dir, groupAgents(readProcesses()), readRecords(dir, env))
}

/**
 * One row per agent process. Session ids come from that process and its
 * children, because pi keeps `PI_SESSION_ID` on the runtime, not the launcher.
 */
export function groupAgents(processes: RawProcess[]): AgentProcess[] {
  const byPid = new Map(processes.map(process => [process.pid, process]))
  const children = new Map<number, number[]>()
  for (const process of processes)
    children.set(process.ppid, [...(children.get(process.ppid) ?? []), process.pid])

  const agents: AgentProcess[] = []
  for (const process of processes) {
    if (!AGENTS.includes(process.comm as AgentKind))
      continue
    const tree = descendants(process.pid, children)
    agents.push({
      pid: process.pid,
      comm: process.comm,
      cwd: process.cwd,
      sessionIds: sessionIdsIn(tree.map(pid => byPid.get(pid)?.env ?? '')),
    })
  }
  return agents
}

function descendants(root: number, children: Map<number, number[]>): number[] {
  const seen = new Set<number>([root])
  const pending = [...(children.get(root) ?? [])]
  while (pending.length > 0) {
    const pid = pending.pop()
    if (pid === undefined || seen.has(pid))
      continue
    seen.add(pid)
    pending.push(...(children.get(pid) ?? []))
  }
  return [...seen]
}

function sessionIdsIn(envs: string[]): string[] {
  const ids: string[] = []
  for (const env of envs) {
    for (const match of env.matchAll(/\b(?:PI_SESSION_ID|CLAUDE_CODE_SESSION_ID|CODEX_THREAD_ID|CODEX_SESSION_ID)=(\S+)/g)) {
      const id = match[1]
      if (id)
        ids.push(id)
    }
  }
  return ids
}

function readProcesses(): RawProcess[] {
  const listing = execFileSync('ps', ['-ax', '-o', 'pid=,ppid=,comm='], { encoding: 'utf8' })
  const listed = listing.split('\n').flatMap(parseListed)
  const wanted = new Set<number>()
  const children = new Map<number, number[]>()
  for (const process of listed)
    children.set(process.ppid, [...(children.get(process.ppid) ?? []), process.pid])
  for (const process of listed) {
    if (!AGENTS.includes(process.comm as AgentKind))
      continue
    for (const pid of descendants(process.pid, children))
      wanted.add(pid)
  }

  return listed.filter(process => wanted.has(process.pid)).map(process => ({
    ...process,
    cwd: readCwd(process.pid),
    env: readEnv(process.pid),
  }))
}

function parseListed(line: string): ListedProcess[] {
  const match = line.trim().match(/^(\d+)\s+(\d+)\s+(\S+)$/)
  if (!match)
    return []
  const pid = Number(match[1])
  const ppid = Number(match[2])
  const comm = match[3]?.split('/').pop()
  if (!comm || !Number.isFinite(pid) || !Number.isFinite(ppid))
    return []
  return [{ pid, ppid, comm }]
}

function readCwd(pid: number): string {
  try {
    const out = execFileSync('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'], { encoding: 'utf8' })
    return out.split('\n').find(line => line.startsWith('n'))?.slice(1) ?? ''
  }
  catch {
    return ''
  }
}

function readEnv(pid: number): string {
  try {
    return execFileSync('ps', ['eww', '-p', String(pid), '-o', 'command='], { encoding: 'utf8' })
  }
  catch {
    return ''
  }
}

function readRecords(dir: string, env: NodeJS.ProcessEnv): SessionRecord[] {
  const home = homedir()
  const agentDir = env.PI_CODING_AGENT_DIR ?? join(home, '.pi/agent')
  const codexHome = env.CODEX_HOME
  return [
    // A custom `sessionDir` (this machine uses `~/.config/pi/sessions`) is flat,
    // and the default layout nests one directory per cwd. Both are covered: the
    // header's cwd is what decides membership, not the directory name.
    ...readPi(join(agentDir, '..', 'sessions'), dir),
    ...readPi(piSessionDir(agentDir, dir), dir),
    ...readClaude(join(home, '.claude/projects'), dir),
    ...readCodex(codexHome ? join(codexHome, 'sessions') : join(home, '.codex/sessions'), dir),
  ]
}

function readPi(sessionDir: string, dir: string): SessionRecord[] {
  return jsonlFiles(sessionDir).flatMap((file) => {
    const header = piSessionFromHeader(firstLine(file))
    if (!header || header.cwd !== dir)
      return []
    return [{ ...header, agent: 'pi' as const, mtime: statSync(file).mtimeMs, name: piSessionName(tail(file)) }]
  })
}

function readClaude(projectsDir: string, dir: string): SessionRecord[] {
  return jsonlFiles(join(projectsDir, claudeProjectKey(dir))).flatMap((file) => {
    const id = file.split('/').pop()?.replace(/\.jsonl$/, '')
    if (!id)
      return []
    return [{ id, agent: 'claude' as const, cwd: dir, mtime: statSync(file).mtimeMs }]
  })
}

function readCodex(sessionsDir: string, dir: string): SessionRecord[] {
  return jsonlFiles(sessionsDir).flatMap((file) => {
    const header = codexSessionFromHeader(firstLine(file))
    if (!header || header.cwd !== dir)
      return []
    return [{ ...header, agent: 'codex' as const, mtime: statSync(file).mtimeMs }]
  })
}

function jsonlFiles(dir: string): string[] {
  const found: string[] = []
  const walk = (current: string): void => {
    let entries: string[]
    try {
      entries = readdirSync(current)
    }
    catch {
      return
    }
    for (const entry of entries) {
      const path = join(current, entry)
      try {
        if (statSync(path).isDirectory())
          walk(path)
        else if (entry.endsWith('.jsonl'))
          found.push(path)
      }
      catch {
        // A file removed between the listing and the stat is not a session.
      }
    }
  }
  walk(dir)
  return found
}

function readSlice(file: string, start: number, length: number): string {
  const fd = openSync(file, 'r')
  try {
    const buffer = Buffer.alloc(length)
    const read = readSync(fd, buffer, 0, length, start)
    return buffer.subarray(0, read).toString('utf8')
  }
  finally {
    closeSync(fd)
  }
}

function firstLine(file: string): string {
  return readSlice(file, 0, HEAD_BYTES).split('\n', 1)[0] ?? ''
}

function tail(file: string): string {
  const size = statSync(file).size
  const length = Math.min(size, TAIL_BYTES)
  return readSlice(file, Math.max(0, size - length), length)
}
