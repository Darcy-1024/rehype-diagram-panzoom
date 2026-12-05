import assert from "node:assert/strict";
import test from "node:test";
import type { Root } from "hast";
import { h } from "hastscript";
import { DIAGRAM_PANZOOM_CLIENT_SCRIPT, rehypeDiagramPanZoom } from "./index.ts";

const tree = (className: string): Root => ({
  type: "root",
  children: [h("main", h("div", { className }))],
});

test("injects the browser script once per matching tree", () => {
  const root = tree("example diagram-container");
  rehypeDiagramPanZoom()(root);
  rehypeDiagramPanZoom()(root);
  assert.equal(root.children.length, 2);
  const script = root.children[1];
  assert.ok(script.type === "element" && script.tagName === "script");
  assert.deepEqual(script.children, [{ type: "text", value: DIAGRAM_PANZOOM_CLIENT_SCRIPT }]);
});

test("skips trees without the configured class", () => {
  const root = tree("example");
  rehypeDiagramPanZoom()(root);
  assert.equal(root.children.length, 1);
});

test("matches and forwards a custom container class", () => {
  const transform = rehypeDiagramPanZoom({ containerClass: "example" });
  const standard = tree("diagram-container");
  const custom = tree("example");
  transform(standard);
  transform(custom);
  assert.equal(standard.children.length, 1);
  const script = custom.children[1];
  assert.ok(script.type === "element" && script.tagName === "script");
  assert.equal(script.properties.dataDiagramPanzoomOptions, '{"containerClass":"example"}');
});
