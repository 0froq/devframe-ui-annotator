import { describe, expect, it } from 'vitest'
import type { AnnotateProtocol } from '../src/shared/protocol.ts'
import { ANNOTATE_CHANNEL, BASE_PATH, DEFAULT_ID, DEFAULT_MAX_HTML_CHARS, DEFAULT_WAIT_SEC, MAX_WAIT_SEC } from '../src/shared/base-path.ts'

describe('shared constants', () => {
  it('names the channel after the devframe id', () => {
    expect(ANNOTATE_CHANNEL).toBe('ui-annotator:channel')
    expect(ANNOTATE_CHANNEL.startsWith(`${DEFAULT_ID}:`)).toBe(true)
  })

  it('mounts the panel under the id', () => {
    expect(BASE_PATH).toBe('/__ui-annotator/')
    expect(BASE_PATH).toContain(DEFAULT_ID)
  })

  it('keeps the wait cap where MCP clients can still answer it', () => {
    expect(DEFAULT_WAIT_SEC).toBeLessThan(MAX_WAIT_SEC)
    expect(MAX_WAIT_SEC).toBe(240)
  })

  it('caps captured HTML', () => {
    expect(DEFAULT_MAX_HTML_CHARS).toBe(4000)
  })
})

describe('channel protocol', () => {
  it('declares every page-script function the panel calls', () => {
    const calls: (keyof AnnotateProtocol['functions']['pageScript'])[] = [
      'start-pick',
      'stop-pick',
      'set-pins',
      'highlight',
      'clear-highlight',
    ]
    expect(calls).toHaveLength(5)
  })

  it('declares the three events the page script emits', () => {
    const events: (keyof AnnotateProtocol['events']['panel'])[] = [
      'picked',
      'pick-cancelled',
      'route-changed',
    ]
    expect(new Set(events).size).toBe(3)
  })
})

