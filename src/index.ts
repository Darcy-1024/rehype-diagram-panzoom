import { h, type Result } from "hastscript";
import { EXIT, visit } from "unist-util-visit";
import { DIAGRAM_CONTAINER } from "./constants.ts";
import type { DiagramPanZoomLifecycleOptions } from "./client.ts";
import { DIAGRAM_PANZOOM_CLIENT_SCRIPT } from "./client-script.ts";

export * from "./constants.ts";
export {
  initDiagramPanZoom, initAllDiagramPanZoom, reinitDiagramPanZoom,
  destroyDiagramPanZoom, destroyAllDiagramPanZoom, observeDiagramPanZoom,
  bindDiagramPanZoomLifecycle,
  closeAllDiagramOverlays, downloadDiagram,
} from "./client.ts";
export type {
  DiagramPanZoomOptions, DiagramPanZoomLifecycleOptions, DiagramPanZoomLifecycleHandle,
  SwupHooksLike, SwupLike,
} from "./client.ts";
export { DIAGRAM_PANZOOM_CLIENT_SCRIPT } from "./client-script.ts";

export type RehypeDiagramPanZoomOptions = Omit<DiagramPanZoomLifecycleOptions, "root" | "swup" | "document">;

type Root = Extract<Result, { type: "root" }>;
const injectedTrees = new WeakSet<Root>();

export function rehypeDiagramPanZoom(options: RehypeDiagramPanZoomOptions = {}) {
  const { containerClass = DIAGRAM_CONTAINER } = options;
  return (tree: Root) => {
    if (injectedTrees.has(tree)) return;
    let found = false;
    visit(tree, "element", (node) => {
      const value = node.properties.className ?? node.properties.class;
      const classList = typeof value === "string" ? value.split(/\s+/) : value;
      if (Array.isArray(classList) && classList.includes(containerClass)) {
        found = true;
        return EXIT;
      }
    });
    if (!found) return;

    tree.children.push(h("script", {
      type: "text/javascript",
      "data-diagram-panzoom-options": JSON.stringify(options),
    }, DIAGRAM_PANZOOM_CLIENT_SCRIPT));
    injectedTrees.add(tree);
  };
}
