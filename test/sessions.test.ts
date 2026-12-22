import { describe, expect, it } from 'vitest'
import { groupAgents } from '../src/node/session-source.ts'
import {
  claudeProjectKey,
  codexSessionFromHeader,
  openSessions,
  piSessionDir,
  piSessionFromHeader,
  piSessionName,
  type AgentProcess,
  type SessionRecord,
} from '../src/node/sessions.ts'

const dir = '/work/app'

function proc(partial: Partial<AgentProcess> & Pick<AgentProcess, 'pid' | 'comm'>): AgentProcess {
  return { cwd: dir, sessionIds: [], ...partial }
}

function record(partial: Partial<SessionRecord> & Pick<SessionRecord, 'id' | 'mtime'>): SessionRecord {
  return { agent: 'pi', cwd: dir, ...partial }
}

describe('openSessions', () => {
  it('returns nothing when no agent is running in the directory', () => {
    const sessions = openSessions(dir, [
      proc({ pid: 1, comm: 'pi', cwd: '/work/other', sessionIds: ['abc'] }),
    ], [])

    expect(sessions).toEqual([])
  })

  it('uses the session a live process is writing, not an older child', () => {
    const sessions = openSessions(dir, [
      proc({ pid: 1, comm: 'pi', sessionIds: ['old-session', 'new-session'] }),
    ], [
      record({ id: 'old-session', mtime: 10, name: 'old' }),
      record({ id: 'new-session', mtime: 20, name: 'Refactor auth' }),
    ])

    expect(sessions).toEqual([
      { id: 'new-session', agent: 'pi', label: 'pi · Refactor auth' },
    ])
  })

  it('gives each idle process a distinct recent session and ignores older files', () => {
    const sessions = openSessions(dir, [
      proc({ pid: 1, comm: 'pi' }),
      proc({ pid: 2, comm: 'pi' }),
    ], [
      record({ id: 'oldest', mtime: 1 }),
      record({ id: 'middle', mtime: 2 }),
      record({ id: 'newest', mtime: 3 }),
    ])

    expect(sessions.map(session => session.id)).toEqual(['newest', 'middle'])
    expect(sessions[0]?.label).toBe('pi · newest')
  })

  it('does not hand a claude process a pi session', () => {
    const sessions = openSessions(dir, [
      proc({ pid: 1, comm: 'claude' }),
    ], [
      record({ id: 'pi-one', mtime: 5 }),
      record({ id: 'claude-one', agent: 'claude', mtime: 4 }),
    ])

    expect(sessions).toEqual([
      { id: 'claude-one', agent: 'claude', label: 'claude · claude-o' },
    ])
  })
})

describe('groupAgents', () => {
  it('takes the session id from the runtime child, not the launcher', () => {
    const agents = groupAgents([
      { pid: 1, ppid: 0, comm: 'pi', cwd: '/work/app', env: '' },
      { pid: 2, ppid: 1, comm: 'node', cwd: '/work/app', env: 'PI_SESSION_ID=live-session PATH=/usr/bin' },
      { pid: 3, ppid: 9, comm: 'node', cwd: '/elsewhere', env: 'PI_SESSION_ID=someone-else' },
    ])

    expect(agents).toEqual([
      { pid: 1, comm: 'pi', cwd: '/work/app', sessionIds: ['live-session'] },
    ])
  })
})

describe('session file locations', () => {
  it('encodes a pi cwd into its session directory', () => {
    expect(piSessionDir('/home/me/.pi/agent', '/Users/oQ/code/app')).toBe(
      '/home/me/.pi/agent/sessions/--Users-oQ-code-app--',
    )
  })

  it('encodes a claude project directory the way Claude Code stores it', () => {
    expect(claudeProjectKey('/Users/oQ/.pencil/documents/abc')).toBe(
      '-Users-oQ--pencil-documents-abc',
    )
  })

  it('reads a pi header and a later session name', () => {
    expect(piSessionFromHeader('{"type":"session","id":"abc","cwd":"/work/app"}')).toEqual({
      id: 'abc',
      cwd: '/work/app',
    })
    expect(piSessionFromHeader('{"type":"message"}')).toBeUndefined()
    const tail = [
      '{"type":"session_info","name":"first"}',
      '{"type":"session_info","name":"second"}',
    ].join('\n')
    expect(piSessionName(tail)).toBe('second')
  })

  it('reads a codex session meta line', () => {
    const line = JSON.stringify({
      type: 'session_meta',
      payload: { session_id: 'codex-1', cwd: '/work/app' },
    })
    expect(codexSessionFromHeader(line)).toEqual({ id: 'codex-1', cwd: '/work/app' })
    expect(codexSessionFromHeader('{"type":"event"}')).toBeUndefined()
  })
})
