import type { Annotation } from '../../shared/types.ts'
import type { DeliverySink } from './types.ts'

export interface HttpSinkConfig {
  url: string
  headers?: Record<string, string>
}

/**
 * POST the annotation as JSON. A non-2xx response is a failed delivery.
 *
 * The URL comes from the author's devframe config, never from the page or the
 * annotation, so it is a trusted destination by construction. Only http(s) is
 * accepted: a `file:` or `data:` target would turn a delivery into a write.
 */
export function createHttpSink(config: HttpSinkConfig): DeliverySink {
  const target = new URL(config.url)
  if (target.protocol !== 'http:' && target.protocol !== 'https:')
    throw new Error(`ui-annotator: http sink needs an http(s) URL, got ${target.protocol}`)

  return {
    id: 'http',
    async deliver(annotation: Annotation) {
      const response = await fetch(target, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...config.headers,
        },
        body: JSON.stringify(annotation),
      })
      if (!response.ok)
        throw new Error(`HTTP ${response.status} ${response.statusText}`)
    },
  }
}
