# rehype-diagram-panzoom

[English](./README.md) | 简体中文

[![CI](https://github.com/Darcy-1024/rehype-diagram-panzoom/actions/workflows/ci.yml/badge.svg)](https://github.com/Darcy-1024/rehype-diagram-panzoom/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-6366F1)](https://darcy-1024.github.io/rehype-diagram-panzoom/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

一个 rehype 插件与浏览器运行时，为 Mermaid 和 PlantUML 图表提供拖拽平移、缩放控制、全屏灯箱（支持滚轮与双指手势）以及跟随主题的 2× PNG / 独立 SVG 导出功能。

👉 **[体验在线演示](https://darcy-1024.github.io/rehype-diagram-panzoom/)**

- 仅当 HAST 树中存在 `.diagram-container`（或自定义类名）时，才在每个 HAST 树中条件性地注入一次内联客户端脚本。
- 支持双主题 Mermaid SVG 目标（`.mermaid-svg-light` / `.mermaid-svg-dark`）以及标准 `svg` / `img` 图表。
- 可导出解析了 CSS 主题变量的干净独立 SVG，以及 2× HiDPI PNG（自动回退为 SVG）。
- 既可作 `rehype` 插件使用，也可直接作为客户端 ES 模块导入（`rehype-diagram-panzoom/client`）。
- 通过 `bindDiagramPanZoomLifecycle` 集成 Astro / Swup 局部导航生命周期；注入的内联脚本会自动去重生命周期绑定，除非设置 `lifecycle: false`。
- 通过 `observeDiagramPanZoom` 观察动态插入或延迟渲染的图表，并自动清理已断开的容器。
- 提供显式清理 API（`destroyDiagramPanZoom`、`destroyAllDiagramPanZoom`，以及 `initDiagramPanZoom` 返回的清理回调）。

## 快速开始

需要 Node.js 22.18+ 或 24+。

```sh
npm install
npm run dev
```

运行 `npm run check` 进行 TypeScript 诊断，运行 `npm test` 执行 `node:test` 测试套件，或运行 `npm run build` 构建包与静态演示站点。

## 用法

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

在应用中导入默认样式表：

```ts
import "rehype-diagram-panzoom/styles.css";
```

### 生命周期与动态图表

对于 Astro 视图过渡、Swup 或其他局部导航，可从客户端模块绑定生命周期处理器：

```ts
import { bindDiagramPanZoomLifecycle } from "rehype-diagram-panzoom/client";

const handle = bindDiagramPanZoomLifecycle({
  root: () => document,
  cleanupOnBeforeSwap: true,
  // 以下为默认值；传入自定义事件名即可覆盖：
  beforeSwapEvents: ["astro:before-swap"],
  pageLoadEvents: ["astro:page-load"],
  reinitEvents: ["password:decrypted"],
  // 可选的 Swup 集成：
  // swup: window.swup,
});

// 之后需要销毁时：
handle.cleanup(); // 关闭遮罩、停止观察、销毁图表（保留事件监听器）
handle.dispose(); // 同时移除生命周期监听器与 Swup hooks
```

`bindDiagramPanZoomLifecycle(options?)` 默认使用 `document`：文档就绪时立即初始化图表，若文档仍在加载中则等待 `DOMContentLoaded`。它会监听：

- **切换前事件**（`beforeSwapEvents`，默认 `["astro:before-swap"]`）：关闭所有全屏遮罩、停止观察，并在 `cleanupOnBeforeSwap` 为 `true`（默认值）时销毁当前根节点中已跟踪的图表实例。
- **页面加载事件**（`pageLoadEvents`，默认 `["astro:page-load"]`）：关闭遮罩、重新解析 `root`、初始化新内容中的图表，并重新挂载观察器。
- **重新初始化事件**（`reinitEvents`，默认 `["password:decrypted"]`）：初始化当前根节点中所有匹配的图表（例如密码门禁解密后显示的图表）。
- **Swup hooks**（`swup.hooks`）：将 `visit:start` 映射到切换前行为，将 `content:replace` 映射到页面加载后的刷新行为。若 `hooks.on` 返回取消订阅函数，会在 dispose 时调用；否则在可用时调用 `hooks.off`。

返回的 `DiagramPanZoomLifecycleHandle` 提供 `refresh()`（关闭遮罩并在当前根节点上重新执行初始化）、`cleanup()`（关闭遮罩、停止观察并销毁已跟踪图表，但不移除监听器）和 `dispose()`（中止所有监听器、取消 Swup hooks 订阅并清理全部内容）。

插件的内联脚本运行时会复用 `globalThis` 上的单例运行时，并按照唯一的序列化选项键（`data-diagram-panzoom-options`）只绑定一次生命周期。使用相同选项重复注入时，只会为新加载内容中的图表执行初始化，避免重复的监听器与观察器。在插件选项中设置 `lifecycle: false` 可跳过自动生命周期绑定，仅初始化匹配的容器。

如需响应运行时新增或替换的图表（例如异步 PlantUML 渲染或客户端导航），可直接使用观察器：

```ts
import { observeDiagramPanZoom } from "rehype-diagram-panzoom/client";

const disconnect = observeDiagramPanZoom(document, {
  containerClass: "diagram-container",
});
// 之后：
disconnect();
```

`observeDiagramPanZoom(root?, options?)` 会先初始化 `root` 下匹配的容器，然后通过 `MutationObserver`（`childList` + `subtree`）观察根节点（若为 `Document` 则观察 `document.body`）。它会初始化新插入的容器；当已有容器内延迟出现 `svg`、`img` 或 `.diagram-panzoom-target` 时初始化该容器；并自动销毁被移除且已断开的已跟踪容器。它返回幂等的 `disconnect()` 回调；即使环境不支持 `MutationObserver`，仍会执行初始初始化。

### 显式清理

- `initDiagramPanZoom(container, options?)` 返回幂等的清理回调，用于中止监听器、移除注入的控件、关闭该容器拥有的全屏遮罩，并恢复原始变换与光标样式。
- `destroyDiagramPanZoom(container)` 执行上述清理；若容器已初始化则返回 `true`，否则返回 `false`。
- `destroyAllDiagramPanZoom(root?)` 销毁 `root` 下的所有已跟踪容器并返回销毁数量。不传 `root`（或传入 `document`）时，会销毁所有已跟踪容器，包括已脱离文档的容器。
- `reinitDiagramPanZoom(container, options?)` 一步完成销毁与重新初始化。
- `closeAllDiagramOverlays()` 关闭所有已打开的全屏预览遮罩。

## API

| 导出 | 用途 |
| --- | --- |
| `rehypeDiagramPanZoom(options?)` | Rehype 插件：当存在匹配的图表容器时，追加一次客户端平移缩放脚本。 |
| `initDiagramPanZoom(container, options?)` | 为单个容器元素初始化平移、缩放、全屏与下载控件。返回幂等的清理回调（`() => void`）。 |
| `initAllDiagramPanZoom(root?, options?)` | 初始化 `root` 下所有匹配的图表容器（默认为 `document`）。 |
| `reinitDiagramPanZoom(container, options?)` | 在异步图表重新渲染（如 PlantUML 重载）后销毁并重建控件。 |
| `destroyDiagramPanZoom(container)` | 清理单个已初始化的容器。若原先已初始化则返回 `true`，否则返回 `false`。 |
| `destroyAllDiagramPanZoom(root?)` | 清理 `root` 下所有已跟踪容器（省略或传入 `document` 时清理全部已跟踪容器）。返回销毁的数量。 |
| `observeDiagramPanZoom(root?, options?)` | 初始化匹配的图表，并观察 `root` 中新增的容器、延迟出现的图表目标以及断开的容器。返回幂等的断开连接回调。 |
| `bindDiagramPanZoomLifecycle(options?)` | 绑定 Astro / Swup 局部导航生命周期处理与观察。返回 `DiagramPanZoomLifecycleHandle`（`refresh()`、`cleanup()`、`dispose()`）。 |
| `closeAllDiagramOverlays()` | 关闭所有已打开的全屏预览遮罩（适用于 SPA / Swup 导航）。 |
| `downloadDiagram(container)` | 将当前图表导出为 2× HiDPI PNG，并在需要时回退为独立 SVG。 |
| `DIAGRAM_PANZOOM_CLIENT_SCRIPT` | 由 rehype 插件注入的生成版内联客户端脚本字符串。 |
| 类名常量（`DIAGRAM_CONTAINER`、`DIAGRAM_CONTROLS` 等） | 从包中重新导出的选择器与类名常量。 |
| `DiagramPanZoomOptions` | 交互选项：`containerClass?`、`minScale?`（默认 `0.5`）、`maxScale?`（默认 `5`）、`scaleStep?`（默认 `1.2`）。 |
| `DiagramPanZoomLifecycleOptions` | 继承 `DiagramPanZoomOptions`，并新增 `root?`（`ParentNode` 或 `() => ParentNode \| null \| undefined`）、`observe?`（默认 `true`）、`cleanupOnBeforeSwap?`（默认 `true`）、`beforeSwapEvents?`、`pageLoadEvents?`、`reinitEvents?`、`swup?`、`document?` 以及 `lifecycle?`（在内联脚本中设为 `false` 可跳过生命周期绑定）。 |
| `DiagramPanZoomLifecycleHandle` | `bindDiagramPanZoomLifecycle` 返回的句柄：`refresh()`、`cleanup()`、`dispose()`。 |
| `SwupLike` | `swup` 接受的最小 Swup 结构：`{ hooks: SwupHooksLike }`。 |
| `SwupHooksLike` | 最小 Swup hooks 结构：针对 `"visit:start"` / `"content:replace"` 的 `on(event, callback)`（可返回取消订阅函数），以及可选的 `off(event, callback)`。 |
| `RehypeDiagramPanZoomOptions` | 插件选项类型：从 `DiagramPanZoomLifecycleOptions` 中移除 `root`、`swup` 和 `document`；会序列化到 `data-diagram-panzoom-options`。 |

## 测试

`npm test` 会运行 `src/rehype-diagram-panzoom.test.ts` 中的 16 个 `node:test` 测试，覆盖 rehype 脚本注入、平移缩放与全屏交互、清理与样式恢复、动态观察、Astro/Swup 生命周期处理，以及内联脚本的去重。

## 致谢与许可

本包从 [Darcy-1024/dcelysion-blog](https://github.com/Darcy-1024/dcelysion-blog) 提取而来。基础 rehype 插件、类名常量以及平移缩放 / 全屏交互脚本最初由 **XiaYe（[CuteLeaf/Firefly](https://github.com/CuteLeaf/Firefly)）** 编写（源自 [saicaca/fuwari](https://github.com/saicaca/fuwari)）。本仓库后续新增的改进——包括内联 SVG 图标控件、可解析主题变量的独立 SVG 序列化、2× HiDPI PNG 导出、独立 CSS 回退、Astro/Swup 生命周期集成、动态图表观察、显式清理 API 与打包配置——由 Darcy-1024 完成。

基于 [MIT License](LICENSE) 发布，并保留上游版权声明（`saicaca`、`CuteLeaf`、`Darcy-1024`）。

## 参与贡献

请参阅 [CONTRIBUTING.md](CONTRIBUTING.md) 了解 Issue → Branch → PR → CI 工作流程。
