# How to try this

Three paths, cheapest first. Everything here was run on this machine; where
something is unverified it says so.

## 1. The fixtures — 2 minutes, no agent

```sh
pnpm install
pnpm build              # node bundles, page script, panel
pnpm build:fixtures     # the React and Vue demo apps
pnpm play:react         # or: pnpm play:vue
```

Open <http://localhost:4478/react/>. The app is on the left, the annotator dock
is the iframe on the right.

1. Press **Start picking** in the dock. The cursor becomes a crosshair.
2. Hover the button: a green ring and a `button` chip follow it.
3. Click it. The panel opens a comment box, the pin gets a number, and the app's
   own click counter stays at `Clicks: 0` — that is the guarantee.
4. Type a comment, press **Attach**. It appears in the list with a numbered pin.
5. Click the pin in the list: the page scrolls to the element and an orange ring
   flashes for three seconds.
6. Press **Resolve**: the pin goes away and the row dims.

Both fixtures are the same page shape, one built with React and one with Vue, so
component names resolve on both.

## 2. With a coding agent — the actual product

The fixtures already serve an MCP endpoint, so no extra process is needed if your
agent accepts an HTTP MCP URL:

```text
http://localhost:4478/__ui-annotator/__mcp
```

If your agent only speaks stdio, give it the connector instead:

```jsonc
// e.g. .mcp.json / agent config
{
  "mcpServers": {
    "devframe": { "command": "npx", "args": ["devframe", "connect", "--port", "4478"] }
  }
}
```

`devframe connect` exposes two meta-tools, so the prompt has to name the path:

```text
You have a devframe connector. Call `devframe_connect_list-instances`, then for
the instance on port 4478 call `devframe_connect_call-tool` with
tool "ui-annotator_wait" and args {"arg0": {"timeoutSec": 240}}. Keep calling it
while it returns timedOut: true. Each result is an annotation the user pinned in
the browser: `comment` is what they want changed, `target` has the selector
chain, tag, component and captured outerHTML.
```

With a direct MCP endpoint the tool is just `ui-annotator_wait`.

Then: start picking, click an element, write the comment, press **Attach**. The
agent's pending call returns immediately (measured: about 1 s, status flips to
`delivered`). That loop is asserted in `e2e/delivery.spec.ts`.

Run the same thing yourself as an automated test:

```sh
pnpm test                 # 97 unit tests
pnpm exec playwright test # 7 browser tests against both fixtures
```

## 3. Your own app — `sandbox/`

`sandbox/` is a Vite + Vue app with a few annotatable widgets (button, form,
table, scroll container) and the annotator mounted through `@devframes/vite/hub`:

```sh
pnpm build
pnpm sandbox            # http://localhost:5180/
```

This is the integration that matters: the package is a devframe, not a script you
wire by hand. `sandbox/vite.config.ts` mounts the definition through
`@devframes/vite/hub` and nothing else.

Verified on this machine:

- the app runs at `/`;
- the page script is injected into the app page by the hub (the overlay host is
  in the DOM, no console errors);
- the hub renders the dock at `/__devframes/`, with our panel as the iframe
  `/__devframes/ui-annotator/`;
- `auth: false` in the plugin options is what opens the hub without its OTP gate.

The gap: the hub page (`/__devframes/`) and the app page (`/`) are two documents,
so the in-page channel cannot pair that dock with that page. Picking works when
the page script and the panel share one document — the fixtures do that, and so
does Vite DevTools, which owns both frames. If your host does not, use
`sandbox/vite.config.ts` as the template and put the panel in an iframe on the
same page as your app, the way `playgrounds/react/index.html` does.

## Where the tests live

| Path | What it proves |
| --- | --- |
| `test/*.test.ts` | unit: capture, component walk, overlay, picker, channel, store, queue, RPC, agent surface, sinks |
| `e2e/pick.spec.ts` | both fixtures: the app never sees the pick click, attach, resolve |
| `e2e/delivery.spec.ts` | a pending `ui-annotator_wait` is woken by Attach, with the app's own route |
| `playgrounds/` | the fixture host: one origin serving page, page script and panel |
| `sandbox/` | a normal app with the devframe mounted, for wiring experiments |
