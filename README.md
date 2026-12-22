# devframe-ui-annotator

A [devframe](https://devfra.me) for marking UI in a running app. Click an element, or drag a region, write a note, and copy it. The app does not see the click.

There is no npm release yet. Install from GitHub.

## Install from GitHub

The package entry points at `dist/`. That directory is not committed. The `prepare` script builds it when the package is installed from git.

```sh
pnpm add -D github:0froq/devframe-ui-annotator devframe @devframes/vite
```

`devframe` is a peer dependency, `^1.6.0`. `@devframes/vite` is the hub plugin used below.

pnpm 10.26 and later do not run a git dependency's `prepare` script unless the consumer allows that build. A package name alone is not enough. In the app's `pnpm-workspace.yaml`:

```yaml
allowBuilds:
  'devframe-ui-annotator@git+https://github.com/0froq/devframe-ui-annotator.git': true
```

Then install again. If pnpm prints a different quoted key, use that key.

Pin a commit once you need a fixed revision:

```sh
pnpm add -D github:0froq/devframe-ui-annotator#<commit>
```

npm runs `prepare` for a git dependency without that allow list:

```sh
npm install -D github:0froq/devframe-ui-annotator devframe @devframes/vite
```

These commands install whatever is on the repository's default branch. They fail while that branch is empty.

## Mount it

The package exports one devframe definition. It registers an Annotate button and loads the page script into the app page.

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import { viteDevframeHub } from '@devframes/vite/hub'
import { createAnnotateDevframe } from 'devframe-ui-annotator'

export default defineConfig({
  plugins: [
    viteDevframeHub({ devframes: [createAnnotateDevframe()], auth: false }),
  ],
})
```

Vite DevTools can mount the same definition with `createPluginFromDevframe`. The sandbox for that host is `sandbox/vite.devtools.config.ts`.

This repo does not ship a Nuxt module. A Nuxt app uses the same page script. The playground wiring lives outside this package.

## Use it

1. Start the app and press **Annotate**.
2. Click an element, or drag a rectangle. A drag under 4px in both directions counts as a click.
3. Write the note. **Keep** leaves it on the page with a number. **Copy**, or Cmd/Ctrl+Shift+Enter, copies that one note.
4. Click a number to open the notes on that element. Click anywhere outside the list to close it.
5. Copy every kept note with `__uiAnnotator.copyAll()`. The Annotate button also registers a **Copy all** command. Whether the host shows that command in its menu depends on the host.

Copied notes are plain text. Several notes are separated by a line of `---`. Each note includes the comment, selector, component, route, and `outerHTML`. A dragged region also puts the first region image on the clipboard. The image is a repaint of the covered elements, not a screen capture.

A drag keeps an element when more than half of it is inside the rectangle. Half exactly does not count. If nothing qualifies, the note uses the smallest element that contains the rectangle's centre. At most 8 elements are kept, and an ancestor is dropped when a descendant is already included.

Notes stay on the page after Annotate is turned off. A reload clears them. Copying does not send the note to an agent.

## Standalone

```sh
npx devframe-ui-annotator
```

The CLI serves the same devframe. The page flow above is still copy-only.

## Agent tools

The node side still exposes the older annotation store. The page does not write to it.

| Surface | Name | Behavior |
| --- | --- | --- |
| Tool | `ui-annotator_list` | Every stored annotation, never blocks |
| Tool | `ui-annotator_wait` | Holds the call until a stored annotation arrives, or `timeoutSec` (capped at 240s) with `timedOut: true` |
| Resource | `devframe://resource/annotations` | The stored table as JSON |

`@devframes/agentic` is what serves the MCP endpoint. Without it the page annotator still runs, and the agent tools are not reachable.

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
| `basePath` | `/__ui-annotator/` | Where the devframe is mounted |
| `persistTo` | unset | JSON file for the stored annotations. In memory when omitted |
| `maxHtmlChars` | `4000` | Cap on the captured `outerHTML` |
| `sinks` | `[]` | Extra delivery targets for stored annotations |
| `config.http` | unset | POST the stored annotation JSON |
| `config.file` | unset | Append one JSON line per stored annotation |
| `config.command` | unset | Spawn a process, stored annotation JSON on stdin |

`config.command` is arbitrary code execution. It only exists when you write it into the config yourself. Never enable it from a discovered or shared config file.

## Limits

- Cross-origin iframes are out of scope.
- A note inside a shadow root the app owns is not observed.
- Selectors can drift after a re-render. A selector that matches a different element will mark the wrong node.
- The region image can fail in a browser that refuses to rasterize the repaint. The text note is still copied.
- Devframe is a dev tool. Do not mount this in production.

## License

MIT
