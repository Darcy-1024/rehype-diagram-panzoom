# rehype-diagram-panzoom

English | [简体中文](./README.zh-CN.md)

[![CI](https://github.com/Darcy-1024/rehype-diagram-panzoom/actions/workflows/ci.yml/badge.svg)](https://github.com/Darcy-1024/rehype-diagram-panzoom/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-6366F1)](https://darcy-1024.github.io/rehype-diagram-panzoom/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A rehype plugin and browser runtime that adds drag-to-pan, zoom controls, fullscreen lightbox (with wheel & pinch gestures), and theme-aware 2× PNG / standalone SVG export to Mermaid and PlantUML diagrams.

👉 **[Try the Live Demo](https://darcy-1024.github.io/rehype-diagram-panzoom/)**

- Conditionally injects the inline client script once per HAST tree only when a `.diagram-container` (or custom class) is present.
- Supports dual-theme Mermaid SVG targets (`.mermaid-svg-light` / `.mermaid-svg-dark`) and standard `svg` / `img` diagrams.
- Exports clean standalone SVGs with resolved CSS theme tokens and 2× HiDPI PNGs (with automatic SVG fallback).
- Works both as a `rehype` plugin and as a direct client ES module (`rehype-diagram-panzoom/client`).
- Integrates with Astro / Swup partial navigation through `bindDiagramPanZoomLifecycle`, with automatic lifecycle deduplication in the injected inline script unless `lifecycle: false`.
- Observes dynamically inserted or late-rendered diagrams and cleans up disconnected containers with `observeDiagramPanZoom`.
- Provides explicit cleanup APIs (`destroyDiagramPanZoom`, `destroyAllDiagramPanZoom`, and cleanup callbacks returned by `initDiagramPanZoom`).

## Quick start

Requires Node.js 22.18+ or 24+.

```sh
npm install
npm run dev
```

Run `npm run check` for TypeScript diagnostics, `npm test` for the `node:test` suite, or `npm run build` to build the package and static demo.

## Usage

```ts
import { unified } from "unified";
import rehypeParse from "rehype-parse";
import rehypeStringify from "rehype-stringify";
import { rehypeDiagramPanZoom } from "rehype-diagram-panzoom";

const file = await unified()
  .use(rehypeParse, { fragment: true })
  .use(rehypeDiagramPanZoom, { containerClass: "diagram-container" })
  .use(rehypeStringify)
  .process(htmlWithDiagrams);
```

Import the default stylesheet in your app:

```ts
import "rehype-diagram-panzoom/styles.css";
```

### Lifecycle & dynamic diagrams

For Astro view transitions, Swup, or other partial navigation, bind the lifecycle handler from the client module:

```ts
import { bindDiagramPanZoomLifecycle } from "rehype-diagram-panzoom/client";

const handle = bindDiagramPanZoomLifecycle({
  root: () => document,
  cleanupOnBeforeSwap: true,
  // Defaults shown; pass custom event names to override:
  beforeSwapEvents: ["astro:before-swap"],
  pageLoadEvents: ["astro:page-load"],
  reinitEvents: ["password:decrypted"],
  // Optional Swup integration:
  // swup: window.swup,
});

// Later, when tearing down:
handle.cleanup(); // close overlays, stop observing, destroy diagrams (listeners stay)
handle.dispose(); // also remove lifecycle listeners and Swup hooks
```

`bindDiagramPanZoomLifecycle(options?)` uses `document` by default and sets up diagrams immediately when the document is ready, or after `DOMContentLoaded` while it is still loading. It listens for:

- **Before-swap events** (`beforeSwapEvents`, default `["astro:before-swap"]`): closes all overlays, stops observing, and — when `cleanupOnBeforeSwap` is `true` (the default) — destroys tracked diagram instances in the current root.
- **Page-load events** (`pageLoadEvents`, default `["astro:page-load"]`): closes overlays, re-resolves `root`, initializes diagrams in the new content, and reattaches the observer.
- **Reinit events** (`reinitEvents`, default `["password:decrypted"]`): initializes any matching diagrams in the current root (for example diagrams revealed after a password gate is decrypted).
- **Swup hooks** (`swup.hooks`): maps `visit:start` to the before-swap behavior and `content:replace` to the page-load refresh behavior. If `hooks.on` returns an unsubscribe function it is called on dispose; otherwise `hooks.off` is used when available.

The returned `DiagramPanZoomLifecycleHandle` exposes `refresh()` (close overlays and re-run setup on the current root), `cleanup()` (close overlays, stop observing, and destroy tracked diagrams without removing listeners), and `dispose()` (abort all listeners, unsubscribe Swup hooks, and clear everything).

When the plugin's inline script runs, it reuses a singleton runtime on `globalThis` and binds the lifecycle only once per unique serialized options key (`data-diagram-panzoom-options`). Repeated injections with the same options just initialize diagrams in newly loaded content, avoiding duplicate listeners and observers. Set `lifecycle: false` in the plugin options to skip automatic lifecycle binding and only initialize matching containers.

To react to diagrams added or replaced at runtime (for example async PlantUML rendering or client-side navigation), use the observer directly:

```ts
import { observeDiagramPanZoom } from "rehype-diagram-panzoom/client";

const disconnect = observeDiagramPanZoom(document, {
  containerClass: "diagram-container",
});
// Later:
disconnect();
```

`observeDiagramPanZoom(root?, options?)` initializes matching containers under `root`, then watches the root (`document.body` for a `Document`) with a `MutationObserver` (`childList` + `subtree`). It initializes newly inserted containers, initializes an existing container when a late `svg`, `img`, or `.diagram-panzoom-target` appears inside it, and destroys tracked containers that are removed and disconnected. It returns an idempotent `disconnect()` callback and still performs the initial setup when `MutationObserver` is unavailable.

### Explicit cleanup

- `initDiagramPanZoom(container, options?)` returns an idempotent cleanup callback that aborts listeners, removes injected controls, closes fullscreen overlays owned by that container, and restores the original transforms and cursor.
- `destroyDiagramPanZoom(container)` runs that cleanup and returns `true` if the container was initialized, or `false` otherwise.
- `destroyAllDiagramPanZoom(root?)` destroys every tracked container under `root` and returns the count. With no `root` (or when passed `document`) it destroys all tracked containers, including detached ones.
- `reinitDiagramPanZoom(container, options?)` destroys and re-initializes a container in one step.
- `closeAllDiagramOverlays()` closes any open fullscreen preview overlays.

## API

| Export | Purpose |
| --- | --- |
| `rehypeDiagramPanZoom(options?)` | Rehype plugin that appends the client pan-zoom script once when a matching diagram container exists. |
| `initDiagramPanZoom(container, options?)` | Initialize pan, zoom, fullscreen, and download controls on a single container element. Returns an idempotent cleanup callback (`() => void`). |
| `initAllDiagramPanZoom(root?, options?)` | Initialize all matching diagram containers under `root` (defaults to `document`). |
| `reinitDiagramPanZoom(container, options?)` | Destroy and rebuild controls after async diagram re-render (e.g. PlantUML reload). |
| `destroyDiagramPanZoom(container)` | Clean up a single initialized container. Returns `true` if it was initialized, otherwise `false`. |
| `destroyAllDiagramPanZoom(root?)` | Clean up all tracked containers under `root` (or all tracked containers when omitted/`document`). Returns the number destroyed. |
| `observeDiagramPanZoom(root?, options?)` | Initialize matching diagrams and observe `root` for inserted containers, late diagram targets, and disconnected containers. Returns an idempotent disconnect callback. |
| `bindDiagramPanZoomLifecycle(options?)` | Bind Astro / Swup partial navigation lifecycle handling and observation. Returns a `DiagramPanZoomLifecycleHandle` (`refresh()`, `cleanup()`, `dispose()`). |
| `closeAllDiagramOverlays()` | Close any open fullscreen preview overlays (useful on SPA / Swup navigation). |
| `downloadDiagram(container)` | Export the active diagram as a 2× HiDPI PNG with standalone SVG fallback. |
| `DIAGRAM_PANZOOM_CLIENT_SCRIPT` | The generated inline client script string injected by the rehype plugin. |
| Class constants (`DIAGRAM_CONTAINER`, `DIAGRAM_CONTROLS`, etc.) | Re-exported selector and class-name constants from the package. |
| `DiagramPanZoomOptions` | Interaction options: `containerClass?`, `minScale?` (default `0.5`), `maxScale?` (default `5`), `scaleStep?` (default `1.2`). |
| `DiagramPanZoomLifecycleOptions` | Extends `DiagramPanZoomOptions` with `root?` (`ParentNode` or `() => ParentNode \| null \| undefined`), `observe?` (default `true`), `cleanupOnBeforeSwap?` (default `true`), `beforeSwapEvents?`, `pageLoadEvents?`, `reinitEvents?`, `swup?`, `document?`, and `lifecycle?` (inline script lifecycle opt-out when `false`). |
| `DiagramPanZoomLifecycleHandle` | Handle returned by `bindDiagramPanZoomLifecycle`: `refresh()`, `cleanup()`, and `dispose()`. |
| `SwupLike` | Minimal Swup shape accepted by `swup`: `{ hooks: SwupHooksLike }`. |
| `SwupHooksLike` | Minimal Swup hooks shape: `on(event, callback)` for `"visit:start"` / `"content:replace"`, returning an optional unsubscribe function, plus optional `off(event, callback)`. |
| `RehypeDiagramPanZoomOptions` | Plugin option type: `DiagramPanZoomLifecycleOptions` minus `root`, `swup`, and `document`; serialized into `data-diagram-panzoom-options`. |

## Tests

`npm test` runs the 16 `node:test` tests in `src/rehype-diagram-panzoom.test.ts`, covering rehype script injection, pan-zoom and fullscreen interactions, cleanup and style restoration, dynamic observation, Astro/Swup lifecycle handling, and inline script deduplication.

## Attribution & License

This package was extracted from [Darcy-1024/dcelysion-blog](https://github.com/Darcy-1024/dcelysion-blog). The foundational rehype plugin, class constants, and pan-zoom / fullscreen interaction script were originally authored by **XiaYe ([CuteLeaf/Firefly](https://github.com/CuteLeaf/Firefly))** (derived from [saicaca/fuwari](https://github.com/saicaca/fuwari)). Subsequent enhancements in this repository — including inline SVG icon controls, theme-token-aware standalone SVG serialization, 2× HiDPI PNG export, standalone CSS fallbacks, Astro/Swup lifecycle integration, dynamic diagram observation, explicit cleanup APIs, and packaging — were added by Darcy-1024.

Released under the [MIT License](LICENSE), retaining upstream copyright notices (`saicaca`, `CuteLeaf`, `Darcy-1024`).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the Issue → Branch → PR → CI workflow.
