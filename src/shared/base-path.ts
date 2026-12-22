/** In-page channel name. Namespaced with the devframe id, like RPC ids. */
export const ANNOTATE_CHANNEL = 'ui-annotator:channel'

/** Default devframe id. Drives the RPC namespace and the mount path. */
export const DEFAULT_ID = 'ui-annotator'

/** RPC namespace every function id is registered under. */
export const RPC_NAMESPACE = DEFAULT_ID

/** Shared-state key the panel mirrors, `<namespace>:<key>`. */
export const ANNOTATIONS_STATE_KEY = `${DEFAULT_ID}:annotations`

/**
 * Key the page script writes its kept notes to, so the panel (a sibling
 * document on the same origin) can list them. The in-page channel cannot pair
 * those two documents on a host that serves the app and the panel separately.
 */
export const PAGE_NOTES_KEY = `${DEFAULT_ID}:page-notes`

/** Mount path a host serves the panel under. */
export const BASE_PATH = '/__ui-annotator/'

/** Default `wait` budget, in seconds. */
export const DEFAULT_WAIT_SEC = 120

/** Hard cap on a `wait` call, in seconds. Most MCP clients time a tool call out earlier. */
export const MAX_WAIT_SEC = 240

/** Characters of `outerHTML` kept per target. */
export const DEFAULT_MAX_HTML_CHARS = 4000
