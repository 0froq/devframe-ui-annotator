# devframe-ui-annotator

A [devframe](https://devfra.me) that lets you click an element in your running app, write a comment, and hand it to a coding agent over MCP. No copy, no paste, no screenshot.

```text
 user app page            dock panel            node side            agent
┌──────────────┐  in-page ┌──────────┐   RPC   ┌──────────┐  MCP   ┌───────┐
│ page script  │<────────>│ comment  │<───────>│ store    │<──────>│ wait  │
│ pick+overlay │ channel  │ pin list │         │ queue    │ block  │ tool  │
└──────────────┘          └──────────┘         └──────────┘        └───────┘
```

## What it does

- Hover an element in your app, click it, and it is pinned with a ring. The app never sees that click.
- Write a comment. It is stored with the element's selector chain, tag, component name (Vue and React dev builds), and its box.
- An agent holding the blocking tool `ui-annotator_wait` receives it immediately. No polling, no paste.

## Install

```sh
pnpm add -D devframe-ui-annotator @devframes/agentic
```

`@devframes/agentic` is what serves the MCP endpoint; devframe keeps it optional. Without it the devframe still runs, but the agent tools are not reachable.

## Mount it as a devframe

The package exports one `DevframeDefinition`. It declares a dock, its page
script (`dock.clientScript`) and its panel assets, so any devframe host mounts it
with no extra glue:

```ts
// vite.config.ts — a plain Vite app, through the hub plugin
import { viteDevframeHub } from '@devframes/vite/hub'
import { createAnnotateDevframe } from 'devframe-ui-annotator'

export default defineConfig({
  plugins: [
    viteDevframeHub({ devframes: [createAnnotateDevframe()], auth: false }),
  ],
})
```

The hub serves the dock at `/__devframes/ui-annotator/` and imports the page
script into your app's page. Vite DevTools' kit plugin
(`createPluginFromDevframe(createAnnotateDevframe())`) mounts the same definition
with the same result.

See [TESTING.md](TESTING.md) for what that looks like today, including the one
gap: a hub page and your app page are different documents, so the in-page channel
only pairs them when both live in one document (the fixtures) or when the host
owns both frames (Vite DevTools).

## Use it standalone

```sh
npx devframe-ui-annotator
```

## Connect an agent

Any MCP client works. The blocking tool is the whole point, so the agent has to call it first.

Point the client at the devframe's own MCP endpoint — `<base>__mcp`, e.g.
`http://localhost:4478/__ui-annotator/__mcp` — and paste this:

```text
Call the MCP tool `ui-annotator_wait` with args {"arg0": {"timeoutSec": 240}} and
keep calling it whenever it returns timedOut: true. Each result is an annotation
the user pinned in the running app: `comment` is what they want changed, and
`target` carries the selector chain, tag, component name and captured outerHTML.
```

If your client only speaks stdio, run `npx devframe connect --port <port>` as the
MCP server instead. It exposes two meta-tools, so the prompt has to go through
them:

```text
Call `devframe_connect_list-instances`, then for that instance call
`devframe_connect_call-tool` with tool "ui-annotator_wait" and args
{"arg0": {"timeoutSec": 240}}. Keep calling it while timedOut is true.
```

See [TESTING.md](TESTING.md) for a walkthrough with the bundled fixtures.

## What the agent gets

```json
{
  "id": "ann_1a2b3c4d",
  "comment": "this button jumps on hover",
  "status": "delivered",
  "target": {
    "selector": "[data-testid=\"submit\"]",
    "selectorChain": ["[data-testid=\"submit\"]", "#form > button:nth-of-type(2)"],
    "tagName": "button",
    "description": "button.primary",
    "boundingBox": { "x": 420, "y": 318, "width": 96, "height": 32 },
    "outerHTML": "<button data-testid=\"submit\" class=\"primary\">Save</button>",
    "component": { "name": "SubmitButton", "file": "src/components/SubmitButton.vue" }
  },
  "route": "/checkout",
  "url": "http://localhost:5173/checkout"
}
```

Boxes and markup are snapshots taken at pick time. Read the source for anything live.

## Tools and resource

| Surface | Name | Behavior |
| --- | --- | --- |
| Tool | `ui-annotator_list` | Every annotation, never blocks |
| Tool | `ui-annotator_wait` | Holds the call until an annotation arrives, or `timeoutSec` (capped at 240s) with `timedOut: true` |
| Resource | `devframe://resource/annotations` | The whole table as JSON |

A second call returns immediately when an annotation is already waiting, so an agent can loop it without stalling.

## Options

```ts
createAnnotateDevframe({
  basePath: '/__ui-annotator/',
  persistTo: '.devframe/annotations.json',
  maxHtmlChars: 4000,
  sinks: [mySink],
  config: {
    http: { url: 'http://127.0.0.1:8787/annotations', headers: { authorization: 'Bearer …' } },
    file: { path: '.devframe/annotations.jsonl' },
    command: { command: 'my-agent', args: ['--prompt-stdin'], timeoutMs: 15000 },
  },
})
```

| Option | Default | Meaning |
| --- | --- | --- |
| `basePath` | `/__ui-annotator/` | Where the panel is mounted |
| `persistTo` | unset | JSON file; in memory when omitted |
| `maxHtmlChars` | `4000` | Cap on the captured `outerHTML` |
| `sinks` | `[]` | Extra delivery targets |
| `config.http` | unset | POST the annotation JSON |
| `config.file` | unset | Append one JSON line per annotation |
| `config.command` | unset | Spawn a process, annotation JSON on stdin |

### Delivery sinks

All sinks run after the annotation is stored and after the waiting agent has it, so a sink can never cost you a comment. A failing sink is recorded on the annotation (`delivery[].error`) and badged in the panel.

`config.command` is **arbitrary code execution**. It only exists when you write it into the config yourself. Never enable it from a discovered or shared config file.

## Limits

- Cross-origin iframes are out of scope. Same-document only.
- No screenshots: the agent gets DOM context, not pixels.
- MCP cannot push. If the agent never calls `ui-annotator_wait`, nothing arrives. That is the one thing this design cannot fix.
- A pin inside a shadow root your app owns is not observed; the element's removal is not detected.
- Selectors can drift after a re-render. The chain has fallbacks and the panel marks what it cannot find, but a selector that matches a different element will silently pin the wrong node.
- Devframe is a dev tool. Do not mount this in production.

## License

MIT
