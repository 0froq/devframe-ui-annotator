import type { AddressInfo } from 'node:net'
import type { Annotation, AnnotationTarget } from '../src/shared/types.ts'
import { createServer } from 'node:http'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveSinks } from '../src/node/sinks/index.ts'
import { createHttpSink } from '../src/node/sinks/http.ts'
import { createFileSink } from '../src/node/sinks/file.ts'
import { createCommandSink } from '../src/node/sinks/command.ts'

const target: AnnotationTarget = {
  selector: '#go',
  selectorChain: ['#go'],
  tagName: 'button',
  description: 'button',
  boundingBox: { x: 0, y: 0, width: 1, height: 1 },
  outerHTML: '<button id="go">Go</button>',
}

function annotation(id = 'a1'): Annotation {
  return {
    id,
    comment: 'move this',
    createdAt: 1,
    updatedAt: 1,
    status: 'open',
    target,
    route: '/',
    url: 'http://localhost/',
  }
}

const open: { close: () => void }[] = []

afterEach(() => {
  while (open.length > 0)
    open.pop()!.close()
})

describe('http sink', () => {
  it('posts the annotation as JSON', async () => {
    const received: { body: string, contentType?: string }[] = []
    const server = createServer((req, res) => {
      let body = ''
      req.on('data', chunk => (body += chunk))
      req.on('end', () => {
        received.push({ body, contentType: req.headers['content-type'] })
        res.writeHead(204).end()
      })
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    open.push({ close: () => server.close() })
    const { port } = server.address() as AddressInfo

    await createHttpSink({ url: `http://127.0.0.1:${port}/hook` }).deliver(annotation())

    expect(received).toHaveLength(1)
    expect(received[0]!.contentType).toBe('application/json')
    expect(JSON.parse(received[0]!.body).id).toBe('a1')
  })

  it('treats a non-2xx response as a failure', async () => {
    const server = createServer((_req, res) => {
      res.writeHead(500).end('nope')
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    open.push({ close: () => server.close() })
    const { port } = server.address() as AddressInfo

    await expect(createHttpSink({ url: `http://127.0.0.1:${port}/` }).deliver(annotation()))
      .rejects.toThrow('HTTP 500')
  })

  it('rejects a non-http target before any request', () => {
    expect(() => createHttpSink({ url: 'file:///etc/passwd' })).toThrow('http(s) URL')
  })
})

describe('file sink', () => {
  it('appends one JSON line per annotation and creates the directory', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ui-annotator-sink-'))
    const path = join(dir, 'nested', 'annotations.jsonl')
    const sink = createFileSink({ path })

    await sink.deliver(annotation('a1'))
    await sink.deliver(annotation('a2'))

    const lines = (await readFile(path, 'utf8')).trim().split('\n')
    expect(lines).toHaveLength(2)
    expect(JSON.parse(lines[1]!).id).toBe('a2')
  })
})

describe('command sink', () => {
  it('writes the annotation JSON to the process stdin', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ui-annotator-sink-'))
    const out = join(dir, 'out.json')
    const sink = createCommandSink({
      command: process.execPath,
      args: ['-e', 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>require("node:fs").writeFileSync(process.argv[1],s))', out],
    })

    await sink.deliver(annotation('via-command'))

    expect(JSON.parse(await readFile(out, 'utf8')).id).toBe('via-command')
  })

  it('reports a non-zero exit', async () => {
    const sink = createCommandSink({
      command: process.execPath,
      args: ['-e', 'process.exit(3)'],
    })

    await expect(sink.deliver(annotation())).rejects.toThrow('exited with 3')
  })

  it('kills a process that hangs', async () => {
    const sink = createCommandSink({
      command: process.execPath,
      args: ['-e', 'setTimeout(() => {}, 10000)'],
      timeoutMs: 50,
    })

    await expect(sink.deliver(annotation())).rejects.toThrow('timed out')
  })
})

describe('resolveSinks', () => {
  it('builds only what the author configured', () => {
    expect(resolveSinks()).toEqual([])
    expect(resolveSinks({ file: { path: '/tmp/x.jsonl' } }).map(sink => sink.id)).toEqual(['file'])
  })

  it('keeps `command` off unless it is configured explicitly', () => {
    const configured = resolveSinks({ http: { url: 'http://127.0.0.1:1/' } })

    expect(configured.map(sink => sink.id)).toEqual(['http'])
    expect(configured.some(sink => sink.id === 'command')).toBe(false)
  })

  it('appends extra sinks after the configured ones', () => {
    const extra = [{ id: 'custom', deliver: vi.fn() }]

    const sinks = resolveSinks({ file: { path: '/tmp/x.jsonl' } }, extra)

    expect(sinks.map(sink => sink.id)).toEqual(['file', 'custom'])
  })
})
