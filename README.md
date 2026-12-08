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

## Use it in a Vite app

```ts
// vite.config.ts
import { devframe } from '@devframes/vite'
import { createAnnotateDevframe } from 'devframe-ui-annotator'

export default defineConfig({
  plugins: [
    devframe({
      devframes: [createAnnotateDevframe()],
    }),
  ],
})
```

Then open the dock and press **Start picking**.

## Use it standalone

```sh
npx devframe-ui-annotator
```

## Connect an agent

Any MCP client works. The blocking tool is the whole point, so the agent has to call it first. Paste this into the agent:

```text
Call the MCP tool `ui-annotator_wait` with timeoutSec 240 and keep calling it
whenever it returns timedOut: true. Each result is an annotation the user pinned
in the running app: the comment is what they want changed, and `target` carries
the selector chain, tag, component name, and the captured outerHTML.
```

The devframe serves MCP at `<base>__mcp` (`/__ui-annotator/__mcp` standalone). `devframe connect` discovers running devframe servers for you.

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
