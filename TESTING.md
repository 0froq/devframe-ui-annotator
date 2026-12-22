# How to try this

The page flow is copy-only. The fixture and sandbox browser checks below match the current UI.

## 1. The fixtures

```sh
pnpm install
pnpm build
pnpm build:fixtures
pnpm play:react         # or: pnpm play:vue
```

Open <http://localhost:4478/react/>.

1. Press **Annotate**.
2. Click the button. The app counter stays at `Clicks: 0`, and a note box opens on the page.
3. Type a comment and press **Keep**. A numbered mark stays on the element.
4. Press **Copy** on a new note, or copy every kept note with `__uiAnnotator.copyAll()`.

Both fixtures are the same page shape, one built with React and one with Vue.

## 2. The sandbox

```sh
pnpm build
pnpm sandbox            # http://localhost:5180/
```

`sandbox/vite.config.ts` mounts the devframe through `@devframes/vite/hub`. The dock button is **Annotate**. The dock stays collapsed until the pointer reaches it. There is no Notes tab.

Vite DevTools uses the same app on another port:

```sh
pnpm exec vite --config sandbox/vite.devtools.config.ts    # http://localhost:5181/
```

## 3. Checks

```sh
pnpm test
pnpm exec playwright test
```

| Path | What it proves |
| --- | --- |
| `test/*.test.ts` | unit: capture, component walk, page notes, region, clipboard text, store, queue, RPC, agent surface |
| `e2e/pick.spec.ts` | both fixtures: the app never sees the annotate click, a kept note stays until it is copied |
| `e2e/delivery.spec.ts` | copying a note does not wake an agent waiting on `ui-annotator_wait` |
| `e2e/sandbox.spec.ts` | the sandbox Annotate button writes a note on the page |
| `playgrounds/` | the fixture host |
| `sandbox/` | a Vite app with the devframe mounted |
