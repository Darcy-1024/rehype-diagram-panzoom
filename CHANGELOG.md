# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.2.0] - 2026-12-18

### Added

- `bindDiagramPanZoomLifecycle(options?)` for Astro and Swup partial navigation lifecycle integration, returning a `DiagramPanZoomLifecycleHandle` with `refresh()`, `cleanup()`, and `dispose()`.
  - Supports `astro:before-swap` (before-swap cleanup), `astro:page-load` (refresh), and `password:decrypted` (reinitialize) events, with customizable `beforeSwapEvents`, `pageLoadEvents`, and `reinitEvents` arrays.
  - Supports Swup `hooks` (`visit:start` and `content:replace`), including returned unsubscribe functions and optional `hooks.off` fallback.
  - Defers initial setup until `DOMContentLoaded` while the document is loading, and tracks options `root`, `observe`, and `cleanupOnBeforeSwap`.
- `observeDiagramPanZoom(root?, options?)` using `MutationObserver` (`childList` + `subtree`) to initialize newly inserted diagram containers, initialize existing containers when late `svg` / `img` / `.diagram-panzoom-target` elements appear, and destroy disconnected containers on removal. Returns an idempotent disconnect callback.
- Explicit cleanup APIs: `destroyDiagramPanZoom(container)` and `destroyAllDiagramPanZoom(root?)`.
- `initDiagramPanZoom` now returns an idempotent cleanup callback that aborts listeners, removes controls, closes owned fullscreen overlays, and restores original transforms and cursor styles.
- Automatic lifecycle deduplication in the injected inline script: the script shares a singleton runtime and binds the lifecycle once per serialized options key unless `lifecycle: false` is set.
- Unit tests for interactive controls, fullscreen behavior, cleanup and style restoration, dynamic observation, Astro/Swup lifecycle handling, and inline script deduplication (16 `node:test` tests total).
- Simplified Chinese README (`README.zh-CN.md`).
- Project changelog (`CHANGELOG.md`).

### Changed

- Bumped package version to `0.2.0`.
- Inline client scripts now enable lifecycle management by default (bind on first run, then initialize new content on subsequent runs with the same options key).
- Updated `README.md` to document lifecycle integration, dynamic diagram observation, explicit cleanup APIs, exported option types, and test coverage.

## [0.1.0]

### Added

- Initial release of `rehype-diagram-panzoom`.
- `rehypeDiagramPanZoom` rehype plugin that conditionally injects the inline client script once per HAST tree when a matching diagram container exists, supporting a custom `containerClass`.
- Browser runtime `initDiagramPanZoom`, `initAllDiagramPanZoom`, `reinitDiagramPanZoom`, `closeAllDiagramOverlays`, and `downloadDiagram` exported from the rehype package and the standalone `rehype-diagram-panzoom/client` module.
- Drag-to-pan, zoom controls (with configurable `minScale`, `maxScale`, and `scaleStep`), double-click zoom/reset, and a fullscreen lightbox with wheel zoom, pinch-to-zoom, drag, and Escape/backdrop close.
- Dual-theme Mermaid SVG support (`.mermaid-svg-light` / `.mermaid-svg-dark`) and standard `svg` / `img` diagram targets.
- Theme-aware standalone SVG export with resolved CSS tokens and 2× HiDPI PNG export with automatic SVG fallback.
- Inline SVG icon controls, standalone CSS fallbacks in `styles.css`, and static interactive demo.

[Unreleased]: https://github.com/Darcy-1024/rehype-diagram-panzoom/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/Darcy-1024/rehype-diagram-panzoom/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Darcy-1024/rehype-diagram-panzoom/releases/tag/v0.1.0
