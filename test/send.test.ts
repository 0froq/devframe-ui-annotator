// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Draft } from '../src/client-script/annotate-ui.ts'
import { fetchSessions, sendDrafts } from '../src/client-script/send.ts'

function draft(id: string, comment: string): Draft {
  return {
    id,
    number: 1,
    comment,
    target: {
      selector: '#save',
      selectorChain: ['#save'],
      tagName: 'button',
      description: 'button "Save"',
      boundingBox: { x: 0, y: 0, width: 10, height: 10 },
      outerHTML: '<button id="save">Save</button>',
    },
  }
}

class FakeSocket {
  static opened: FakeSocket[] = []
  sent: string[] = []
  closed = false
  reply = ''
  constructor(public url: string) {
    FakeSocket.opened.push(this)
    queueMicrotask(() => this.onopen?.())
  }

  onopen: (() => void) | undefined
  onerror: (() => void) | undefined
  onmessage: ((event: { data: string }) => void) | undefined
  addEventListener(type: string, handler: (event: { data: string }) => void): void {
    if (type === 'open')
      this.onopen = () => handler({ data: '' })
    if (type === 'error')
      this.onerror = () => handler({ data: '' })
    if (type === 'message')
      this.onmessage = handler
  }

  removeEventListener(): void {}

  send(data: string): void {
    this.sent.push(data)
    if (this.reply)
      queueMicrotask(() => this.onmessage?.({ data: this.reply }))
  }

  close(): void {
    this.closed = true
  }
}

afterEach(() => {
  FakeSocket.opened = []
  vi.unstubAllGlobals()
})

describe('sendDrafts', () => {
  it('reads the socket path and posts one add call per note', async () => {
    vi.stubGlobal('WebSocket', FakeSocket)
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ websocket: { path: '__ws' } }),
    })))

    await sendDrafts([draft('d1', 'quieter'), draft('d2', 'bigger')])

    const socket = FakeSocket.opened[0]!
    expect(socket.url).toContain('__ws')
    expect(socket.sent).toHaveLength(2)
    const first = JSON.parse(socket.sent[0]!) as { m: string, a: { comment: string, route: string }[] }
    expect(first.m).toBe('ui-annotator:add')
    expect(first.a[0]?.comment).toBe('quieter')
    expect(socket.closed).toBe(true)
  })

  it('reads the open sessions from the query answer', async () => {
    const socket = new FakeSocket('ws://localhost/__ws')
    socket.reply = JSON.stringify({
      i: 'ui-annotator-sessions',
      r: { sessions: [{ id: 'pi-1', label: 'pi · refactor' }] },
    })
    vi.stubGlobal('WebSocket', class extends FakeSocket {
      constructor(url: string) {
        super(url)
        this.reply = socket.reply
      }
    })
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ websocket: { path: '__ws' } }),
    })))

    await expect(fetchSessions()).resolves.toEqual([{ id: 'pi-1', label: 'pi · refactor' }])
  })

  it('uses an absolute socket path from the meta instead of the page route', async () => {
    vi.stubGlobal('WebSocket', FakeSocket)
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      if (String(input).includes('/__devframes/')) {
        return {
          ok: true,
          json: async () => ({ websocket: { path: '/__devframes/__ws' } }),
        }
      }
      return { ok: true, json: async () => '<!doctype html>' }
    }))

    await sendDrafts([draft('d1', 'kept')])

    expect(FakeSocket.opened[0]?.url).toContain('/__devframes/__ws')
  })

  it('rejects when the socket errors before it opens', async () => {
    class DeadSocket {
      onerror: (() => void) | undefined
      addEventListener(type: string, handler: () => void): void {
        if (type === 'error')
          this.onerror = handler
      }

      constructor(_url: string) {
        queueMicrotask(() => this.onerror?.())
      }
    }
    vi.stubGlobal('WebSocket', DeadSocket)
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ websocket: { path: '__ws' } }),
    })))

    await expect(sendDrafts([draft('d1', 'x')])).rejects.toThrow(/socket/)
  })
})
