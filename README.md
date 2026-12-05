# rehype-diagram-panzoom

[![CI](https://github.com/Darcy-1024/rehype-diagram-panzoom/actions/workflows/ci.yml/badge.svg)](https://github.com/Darcy-1024/rehype-diagram-panzoom/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-6366F1)](https://darcy-1024.github.io/rehype-diagram-panzoom/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A rehype plugin and browser runtime that adds drag-to-pan, zoom controls, fullscreen lightbox (with wheel & pinch gestures), and theme-aware 2× PNG / standalone SVG export to Mermaid and PlantUML diagrams.

👉 **[Try the Live Demo](https://darcy-1024.github.io/rehype-diagram-panzoom/)**

- Conditionally injects the inline client script once per HAST tree only when a `.diagram-container` (or custom class) is present.
- Supports dual-theme Mermaid SVG targets (`.mermaid-svg-light` / `.mermaid-svg-dark`) and standard `svg` / `img` diagrams.
- Exports clean standalone SVGs with resolved CSS theme tokens and 2× HiDPI PNGs (with automatic SVG fallback).
- Works both as a `rehype` plugin and as a direct client ES module (`rehype-diagram-panzoom/client`).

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

## API

| Export | Purpose |
| --- | --- |
| `rehypeDiagramPanZoom(options?)` | Rehype plugin that appends the client pan-zoom script once when a matching diagram container exists. |
| `initDiagramPanZoom(container, options?)` | Initialize pan, zoom, fullscreen, and download controls on a single container element. |
| `initAllDiagramPanZoom(root?, options?)` | Initialize all matching diagram containers under `root` (defaults to `document`). |
| `reinitDiagramPanZoom(container, options?)` | Rebuild controls after async diagram re-render (e.g. PlantUML reload). |
| `closeAllDiagramOverlays()` | Close any open fullscreen preview overlays (useful on SPA / Swup navigation). |
| `downloadDiagram(container)` | Export the active diagram as a 2× HiDPI PNG with standalone SVG fallback. |

## Attribution & License

This package was extracted from [Darcy-1024/dcelysion-blog](https://github.com/Darcy-1024/dcelysion-blog). The foundational rehype plugin, class constants, and pan-zoom / fullscreen interaction script were originally authored by **XiaYe ([CuteLeaf/Firefly](https://github.com/CuteLeaf/Firefly))** (derived from [saicaca/fuwari](https://github.com/saicaca/fuwari)). Subsequent enhancements in this repository — including inline SVG icon controls, theme-token-aware standalone SVG serialization, 2× HiDPI PNG export, standalone CSS fallbacks, and packaging — were added by Darcy-1024.

Released under the [MIT License](LICENSE), retaining upstream copyright notices (`saicaca`, `CuteLeaf`, `Darcy-1024`).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the Issue → Branch → PR → CI workflow.
