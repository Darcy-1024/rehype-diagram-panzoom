import assert from "node:assert/strict";
import test from "node:test";
import type { TestContext } from "node:test";
import { runInNewContext } from "node:vm";
import type { Root } from "hast";
import { h } from "hastscript";
import { DIAGRAM_PANZOOM_CLIENT_SCRIPT, rehypeDiagramPanZoom } from "./index.ts";
import { createRuntime } from "./client.ts";
import type { SwupHooksLike } from "./client.ts";
import * as classes from "./constants.ts";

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

// Model the DOM operations used by the runtime, with explicit mutation delivery
// so tests can exercise moves and asynchronous rendering in the same batch.
type Mutation = { target: MockNode; addedNodes: MockNode[]; removedNodes: MockNode[] };

class MockObserver {
  static instances: MockObserver[] = [];
  target?: MockNode;
  options?: MutationObserverInit;
  records: Mutation[] = [];
  disconnectCount = 0;
  callback: (records: Mutation[]) => void;

  constructor(callback: (records: Mutation[]) => void) {
    this.callback = callback;
    MockObserver.instances.push(this);
  }
  observe(target: MockNode, options: MutationObserverInit) {
    this.target = target;
    this.options = options;
  }
  disconnect() {
    this.target = undefined;
    this.records = [];
    this.disconnectCount++;
  }
  static record(record: Mutation) {
    for (const observer of this.instances) {
      if (observer.target === record.target || (observer.options?.subtree && observer.target?.contains(record.target))) {
        observer.records.push(record);
      }
    }
  }
  static flush() {
    while (this.instances.some(({ records }) => records.length)) {
      for (const observer of this.instances) {
        if (observer.records.length) observer.callback(observer.records.splice(0));
      }
    }
  }
}

class MockNode extends EventTarget {
  nodeType = 1;
  children: MockElement[] = [];
  parentNode: MockNode | null = null;
  get parentElement(): MockElement | null { return this.parentNode instanceof MockElement ? this.parentNode : null; }
  get isConnected(): boolean { return this.nodeType === 9 || Boolean(this.parentNode?.isConnected); }
  get lastElementChild(): MockElement | null { return this.children.at(-1) ?? null; }

  contains(node: MockNode): boolean {
    return node === this || this.children.some((child) => child.contains(node));
  }
  append(...nodes: MockElement[]) {
    for (const node of nodes) {
      node.remove();
      node.parentNode = this;
      this.children.push(node);
      MockObserver.record({ target: this, addedNodes: [node], removedNodes: [] });
    }
  }
  remove() {
    const parent = this.parentNode;
    if (!parent) return;
    parent.children = parent.children.filter((child: MockNode) => child !== this);
    this.parentNode = null;
    MockObserver.record({ target: parent, addedNodes: [], removedNodes: [this] });
  }
  querySelectorAll(selector: string): MockElement[] {
    return this.children.flatMap((child) => [
      ...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector),
    ]);
  }
  querySelector(selector: string) { return this.querySelectorAll(selector)[0] ?? null; }
}

class MockStyle {
  transform = "";
  transformOrigin = "";
  cursor = "";
  removeProperty(name: string) {
    if (name === "transform") this.transform = "";
    if (name === "transform-origin") this.transformOrigin = "";
  }
}

class MockElement extends MockNode {
  tagName: string;
  ownerDocument: MockDocument;
  className = "";
  classList = {
    contains: (name: string) => this.className.split(/\s+/).includes(name),
    add: (name: string) => { if (!this.classList.contains(name)) this.className = `${this.className} ${name}`.trim(); },
  };
  style = new MockStyle();
  dataset: Record<string, string> = {};
  attributes = new Map<string, string>();
  captures = new Set<number>();
  focusCount = 0;

  constructor(tagName: string, ownerDocument: MockDocument) {
    super();
    this.tagName = tagName;
    this.ownerDocument = ownerDocument;
  }
  set innerHTML(markup: string) {
    for (const child of [...this.children]) child.remove();
    if (markup.startsWith("<svg")) this.append(new MockElement("svg", this.ownerDocument));
  }
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  matches(selector: string): boolean {
    return selector.split(/,\s*/).some((part) => {
      const terms = part.trim().split(/\s+/);
      const last = terms.pop()!;
      const matches = last.startsWith(".") ? this.classList.contains(last.slice(1)) : this.tagName === last;
      return matches && (!terms.length || Boolean(this.parentElement?.closest(terms.join(" "))));
    });
  }
  closest(selector: string): MockElement | null {
    return this.matches(selector) ? this : this.parentElement?.closest(selector) ?? null;
  }
  cloneNode(deep: boolean) {
    const clone = new MockElement(this.tagName, this.ownerDocument);
    clone.className = this.className;
    Object.assign(clone.style, this.style);
    if (deep) clone.append(...this.children.map((child) => child.cloneNode(true)));
    return clone;
  }
  getBoundingClientRect() { return { left: 0, top: 0, width: 200, height: 100 }; }
  setPointerCapture(id: number) { this.captures.add(id); }
  hasPointerCapture(id: number) { return this.captures.has(id); }
  releasePointerCapture(id: number) { this.captures.delete(id); }
  click() { this.dispatchEvent(new Event("click")); }
  focus() { this.focusCount++; this.ownerDocument.activeElement = this; }
}

class MockDocument extends MockNode {
  nodeType = 9;
  readyState = "complete";
  documentElement = new MockElement("html", this);
  body = new MockElement("body", this);
  activeElement: MockElement | null = null;
  currentScript: MockElement | null = null;
  constructor() {
    super();
    this.append(this.documentElement);
    this.documentElement.append(this.body);
  }
  createElement(tag: string) { return new MockElement(tag, this); }
}

function dom(t: TestContext) {
  MockObserver.instances = [];
  const document = new MockDocument();
  const globals = {
    document, Element: MockElement, HTMLElement: MockElement, MutationObserver: MockObserver,
    CSS: { escape: (value: string) => value }, AbortController,
  };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  return { document, globals, runtime: createRuntime(classes) };
}

const element = (node: MockElement) => node as unknown as HTMLElement;
const parent = (node: MockNode) => node as unknown as ParentNode;
const asDocument = (node: MockDocument) => node as unknown as Document;
const controls = (node: MockNode) => node.querySelectorAll(".diagram-controls");
const overlays = (node: MockNode) => node.querySelectorAll(".diagram-fullscreen-overlay");
function diagram(document: MockDocument, className = "diagram-container", withTarget = true) {
  const container = document.createElement("div");
  container.className = className;
  const svg = document.createElement("svg");
  if (withTarget) container.append(svg);
  return { container, svg };
}
function button(container: MockNode, action: string) {
  const result = container.querySelectorAll("button").find((node) => node.dataset.action === action);
  assert.ok(result, `missing ${action} button`);
  return result;
}
function fire(node: MockNode, name: string, properties: Record<string, unknown> = {}) {
  node.dispatchEvent(Object.assign(new Event(name, { cancelable: true }), properties));
}
function pointer(node: MockNode, name: string, x = 100, y = 50, id = 1) {
  fire(node, name, { pointerId: id, pointerType: "mouse", button: 0, clientX: x, clientY: y });
}

test("controls, clamping, dragging, capture loss and double-click zoom", (t) => {
  const { document, runtime } = dom(t);
  const { container, svg } = diagram(document);
  document.body.append(container);
  container.style.cursor = "crosshair";
  const cleanup = runtime.initDiagramPanZoom(element(container), { minScale: 0.5, maxScale: 2, scaleStep: 2 });
  assert.equal(runtime.initDiagramPanZoom(element(container)), cleanup);
  assert.equal(controls(container).length, 1);
  assert.equal(controls(container)[0].children.length, 5);
  const transform = (scale: number, x = 0, y = 0) => {
    assert.equal(svg.style.transform, `translate(${x}px, ${y}px) scale(${scale})`);
    assert.equal(svg.style.transformOrigin, "center");
  };
  transform(1);
  button(container, "zoomIn").click();
  button(container, "zoomIn").click();
  transform(2);
  for (let i = 0; i < 4; i++) button(container, "zoomOut").click();
  transform(0.5);
  button(container, "reset").click();
  transform(1);
  pointer(container, "pointerdown");
  assert.equal(container.style.cursor, "grabbing");
  assert.ok(container.hasPointerCapture(1));
  pointer(container, "pointermove", 125, 65);
  transform(1, 25, 15);
  container.releasePointerCapture(1);
  pointer(container, "lostpointercapture");
  assert.equal(container.style.cursor, "crosshair");
  pointer(container, "pointermove", 190, 90);
  transform(1, 25, 15);
  button(container, "reset").click();
  pointer(container, "dblclick");
  transform(2);
  pointer(container, "dblclick");
  transform(1);
  cleanup();
});

test("fullscreen closes on Escape or closeAll and focuses only connected openers", (t) => {
  const { document, runtime } = dom(t);
  const { container } = diagram(document);
  document.body.append(container);
  runtime.initAllDiagramPanZoom(parent(document));
  const opener = button(container, "fullscreen");
  opener.focus();
  opener.click();
  const [overlay] = overlays(document);
  assert.ok(overlay);
  assert.equal(overlay.attributes.get("role"), "dialog");
  assert.equal(document.activeElement, button(overlay, "close"));
  fire(document, "keydown", { key: "Enter" });
  assert.equal(overlays(document).length, 1);
  fire(document, "keydown", { key: "Escape" });
  assert.equal(overlays(document).length, 0);
  assert.equal(opener.focusCount, 2);
  opener.click();
  const content = overlays(document)[0].querySelector(".diagram-fs-content")!;
  pointer(content, "pointerdown");
  assert.ok(content.hasPointerCapture(1));
  container.remove();
  runtime.closeAllDiagramOverlays();
  runtime.closeAllDiagramOverlays();
  assert.equal(overlays(document).length, 0);
  assert.equal(opener.focusCount, 2);
  assert.equal(content.captures.size, 0);
  runtime.destroyAllDiagramPanZoom();
});

test("destroy aborts controls and drag listeners, restores styles and closes owned overlays", (t) => {
  const { document, runtime } = dom(t);
  const { container, svg } = diagram(document);
  const other = diagram(document).container;
  document.body.append(container, other);
  container.style.cursor = "move";
  svg.style.transform = "rotate(15deg)";
  svg.style.transformOrigin = "top left";
  const cleanup = runtime.initDiagramPanZoom(element(container));
  runtime.initDiagramPanZoom(element(other));
  const zoom = button(container, "zoomIn");
  zoom.click();
  pointer(container, "pointerdown");
  button(container, "fullscreen").click();
  button(container, "fullscreen").click();
  button(other, "fullscreen").click();
  assert.equal(overlays(document).length, 3);
  assert.equal(runtime.destroyDiagramPanZoom(element(container)), true);
  assert.equal(runtime.destroyDiagramPanZoom(element(container)), false);
  assert.equal(controls(container).length, 0);
  assert.equal(overlays(document).length, 1);
  assert.equal(container.captures.size, 0);
  assert.equal(container.style.cursor, "move");
  assert.equal(svg.style.transform, "rotate(15deg)");
  assert.equal(svg.style.transformOrigin, "top left");
  zoom.click();
  pointer(container, "pointerdown");
  pointer(container, "pointermove", 125, 65);
  assert.equal(svg.style.transform, "rotate(15deg)");
  assert.equal(container.captures.size, 0);

  runtime.reinitDiagramPanZoom(element(container), { scaleStep: 2 });
  const nextCleanup = runtime.initDiagramPanZoom(element(container));
  cleanup();
  assert.equal(controls(container).length, 1);
  button(container, "zoomIn").click();
  assert.equal(svg.style.transform, "translate(0px, 0px) scale(2)");
  const previousButton = button(container, "zoomIn");
  runtime.reinitDiagramPanZoom(element(container), { scaleStep: 3 });
  nextCleanup();
  previousButton.click();
  assert.equal(svg.style.transform, "translate(0px, 0px) scale(1)");
  button(container, "zoomIn").click();
  assert.equal(svg.style.transform, "translate(0px, 0px) scale(3)");
  assert.equal(runtime.destroyAllDiagramPanZoom(), 2);
  assert.equal(overlays(document).length, 0);
});

test("destroyAll includes the scope itself, and global destruction includes detached containers", (t) => {
  const { document, runtime } = dom(t);
  const outer = diagram(document).container;
  const inner = diagram(document).container;
  const sibling = diagram(document).container;
  const detached = diagram(document).container;
  outer.append(inner);
  document.body.append(outer, sibling, detached);
  runtime.initAllDiagramPanZoom(parent(document));
  detached.remove();
  assert.equal(runtime.destroyAllDiagramPanZoom(parent(outer)), 2);
  assert.equal(controls(outer).length, 0);
  assert.equal(controls(sibling).length, 1);
  assert.equal(runtime.destroyAllDiagramPanZoom(parent(document)), 2);
  assert.equal(controls(detached).length, 0);
  runtime.initDiagramPanZoom(element(detached));
  assert.equal(runtime.destroyAllDiagramPanZoom(), 1);
  assert.equal(runtime.destroyAllDiagramPanZoom(), 0);
});

test("paired Mermaid targets retain their individual original transforms on cleanup", (t) => {
  const { document, runtime } = dom(t);
  const { container } = diagram(document, "diagram-container", false);
  const light = document.createElement("div");
  const dark = document.createElement("div");
  light.className = "mermaid-svg-light";
  dark.className = "mermaid-svg-dark";
  const lightSvg = document.createElement("svg");
  const darkSvg = document.createElement("svg");
  lightSvg.style.transform = "translateX(2px)";
  lightSvg.style.transformOrigin = "left";
  darkSvg.style.transform = "rotate(5deg)";
  darkSvg.style.transformOrigin = "right";
  light.append(lightSvg);
  dark.append(darkSvg);
  container.append(light, dark);
  document.body.append(container);
  const cleanup = runtime.initDiagramPanZoom(element(container), { scaleStep: 2 });
  button(container, "zoomIn").click();
  assert.equal(lightSvg.style.transform, "translate(0px, 0px) scale(2)");
  assert.equal(darkSvg.style.transform, lightSvg.style.transform);
  cleanup();
  assert.equal(lightSvg.style.transform, "translateX(2px)");
  assert.equal(lightSvg.style.transformOrigin, "left");
  assert.equal(darkSvg.style.transform, "rotate(5deg)");
  assert.equal(darkSvg.style.transformOrigin, "right");
});

test("observer initializes inserted diagrams and late targets, cleans up disconnected ones and preserves moves", (t) => {
  const { document, runtime } = dom(t);
  const initial = diagram(document, "custom").container;
  const empty = diagram(document, "custom", false).container;
  const wrapper = document.createElement("section");
  document.body.append(initial, empty, wrapper);
  const disconnect = runtime.observeDiagramPanZoom(parent(document), { containerClass: "custom" });
  const observer = MockObserver.instances[0];
  assert.equal(observer.target, document.body);
  assert.deepEqual(observer.options, { childList: true, subtree: true });
  assert.equal(controls(initial).length, 1);
  assert.equal(controls(empty).length, 0);

  const nested = diagram(document, "custom").container;
  const added = document.createElement("article");
  added.append(nested);
  wrapper.append(added);
  const lateWrapper = document.createElement("div");
  empty.append(lateWrapper);
  MockObserver.flush();
  assert.equal(controls(nested).length, 1);
  assert.equal(controls(empty).length, 0);
  const lateSvg = document.createElement("svg");
  lateWrapper.append(lateSvg);
  const image = diagram(document, "custom", false).container;
  image.append(document.createElement("img"));
  wrapper.append(image);
  const customTarget = diagram(document, "custom", false).container;
  wrapper.append(customTarget);
  MockObserver.flush();
  assert.equal(controls(empty).length, 1);
  assert.equal(controls(image).length, 1);
  assert.equal(controls(customTarget).length, 0);
  const target = document.createElement("div");
  target.className = "diagram-panzoom-target";
  customTarget.append(target);
  MockObserver.flush();
  assert.equal(controls(customTarget).length, 1);
  const original = controls(nested)[0];
  document.body.append(nested);
  MockObserver.flush();
  assert.equal(controls(nested)[0], original);
  nested.remove();
  wrapper.remove();
  MockObserver.flush();
  assert.equal(controls(nested).length, 0);
  assert.equal(controls(image).length, 0);
  assert.equal(controls(customTarget).length, 0);
  assert.equal(runtime.destroyDiagramPanZoom(element(nested)), false);

  disconnect();
  disconnect();
  assert.equal(observer.disconnectCount, 1);
  const ignored = diagram(document, "custom").container;
  document.body.append(ignored);
  MockObserver.flush();
  assert.equal(controls(ignored).length, 0);
  runtime.destroyAllDiagramPanZoom();
});

test("observer performs initial setup when MutationObserver is unavailable", (t) => {
  const { document, runtime } = dom(t);
  Reflect.deleteProperty(globalThis, "MutationObserver");
  const { container } = diagram(document);
  document.body.append(container);
  const disconnect = runtime.observeDiagramPanZoom(parent(container));
  assert.equal(controls(container).length, 1);
  disconnect();
  disconnect();
  runtime.destroyAllDiagramPanZoom();
});

test("Astro lifecycle initializes after DOMContentLoaded, cleans before swap, refreshes and disposes", (t) => {
  const { document, runtime } = dom(t);
  document.readyState = "loading";
  const first = diagram(document).container;
  document.body.append(first);
  const handle = runtime.bindDiagramPanZoomLifecycle({ document: asDocument(document) });
  assert.equal(controls(first).length, 0);
  assert.equal(MockObserver.instances.length, 0);
  fire(document, "DOMContentLoaded");
  assert.equal(controls(first).length, 1);
  button(first, "fullscreen").click();
  fire(document, "astro:before-swap");
  assert.equal(overlays(document).length, 0);
  assert.equal(controls(first).length, 0);
  assert.equal(MockObserver.instances[0].target, undefined);
  first.remove();
  const next = diagram(document).container;
  document.body.append(next);
  MockObserver.flush();
  assert.equal(controls(next).length, 0);
  fire(document, "astro:page-load");
  assert.equal(controls(next).length, 1);
  assert.equal(MockObserver.instances[1].target, document.body);
  const decrypted = diagram(document).container;
  document.body.append(decrypted);
  fire(document, "password:decrypted");
  assert.equal(controls(decrypted).length, 1);
  handle.cleanup();
  assert.equal(controls(next).length, 0);
  handle.refresh();
  assert.equal(controls(next).length, 1);
  handle.dispose();
  handle.dispose();
  const after = diagram(document).container;
  document.body.append(after);
  for (const event of ["astro:page-load", "password:decrypted", "DOMContentLoaded"]) fire(document, event);
  handle.refresh();
  MockObserver.flush();
  assert.equal(controls(after).length, 0);
  assert.equal(controls(next).length, 0);
  assert.equal(MockObserver.instances.filter(({ target }) => target).length, 0);
});

test("Swup hooks support returned unsubscribers and off, resolving the current root on navigation", (t) => {
  const { document, runtime } = dom(t);
  const callbacks = new Map<string, () => void>();
  const offCalls: string[] = [];
  const hooks: SwupHooksLike = {
    on(event, callback) {
      callbacks.set(event, callback);
      if (event === "visit:start") return () => { callbacks.delete(event); offCalls.push(event); };
    },
    off(event, callback) {
      assert.equal(callbacks.get(event), callback);
      callbacks.delete(event);
      offCalls.push(event);
    },
  };
  const first = diagram(document).container;
  const second = diagram(document).container;
  const outside = diagram(document).container;
  document.body.append(first, second, outside);
  let current = first;
  const handle = runtime.bindDiagramPanZoomLifecycle({ root: () => parent(current), swup: { hooks } });
  assert.equal(controls(first).length, 1);
  assert.equal(controls(outside).length, 0);
  callbacks.get("visit:start")!();
  assert.equal(controls(first).length, 0);
  current = second;
  callbacks.get("content:replace")!();
  assert.equal(controls(second).length, 1);
  assert.equal(MockObserver.instances[1].target, second);
  handle.dispose();
  assert.deepEqual(offCalls, ["visit:start", "content:replace"]);
  assert.equal(callbacks.size, 0);
  assert.equal(controls(second).length, 0);
});

test("lifecycle allows custom events, disabling observation and before-swap destruction", (t) => {
  const { document, runtime } = dom(t);
  const first = diagram(document).container;
  document.body.append(first);
  const handle = runtime.bindDiagramPanZoomLifecycle({
    lifecycle: false, observe: false, cleanupOnBeforeSwap: false,
    beforeSwapEvents: ["navigation:start"], pageLoadEvents: ["navigation:end"], reinitEvents: ["unlock"],
  });
  assert.equal(controls(first).length, 1);
  assert.equal(MockObserver.instances.length, 0);
  button(first, "fullscreen").click();
  fire(document, "navigation:start");
  assert.equal(overlays(document).length, 0);
  assert.equal(controls(first).length, 1);
  const next = diagram(document).container;
  document.body.append(next);
  fire(document, "astro:page-load");
  assert.equal(controls(next).length, 0);
  fire(document, "navigation:end");
  assert.equal(controls(next).length, 1);
  const last = diagram(document).container;
  document.body.append(last);
  fire(document, "unlock");
  assert.equal(controls(last).length, 1);
  handle.dispose();
  assert.equal(controls(document).length, 0);
});

test("disposing while loading prevents deferred setup", (t) => {
  const { document, runtime } = dom(t);
  document.readyState = "loading";
  document.body.append(diagram(document).container);
  const handle = runtime.bindDiagramPanZoomLifecycle();
  handle.dispose();
  fire(document, "DOMContentLoaded");
  assert.equal(controls(document).length, 0);
  assert.equal(MockObserver.instances.length, 0);
});

test("page load reattaches observation when the document body changes", (t) => {
  const { document, runtime } = dom(t);
  const handle = runtime.bindDiagramPanZoomLifecycle();
  const original = document.body;
  original.remove();
  document.body = document.createElement("body");
  document.documentElement.append(document.body);
  fire(document, "astro:page-load");
  assert.equal(MockObserver.instances[0].target, undefined);
  assert.equal(MockObserver.instances[1].target, document.body);
  const { container } = diagram(document);
  document.body.append(container);
  MockObserver.flush();
  assert.equal(controls(container).length, 1);
  handle.dispose();
});

test("inline script shares its runtime and binds once per serialized options key", (t) => {
  const { document, globals } = dom(t);
  const context = { ...globals };
  const script = document.createElement("script");
  document.currentScript = script;
  const first = diagram(document).container;
  document.body.append(first);
  runInNewContext(DIAGRAM_PANZOOM_CLIENT_SCRIPT, context);
  assert.equal(controls(first).length, 1);
  assert.equal(MockObserver.instances.length, 1);
  const second = diagram(document).container;
  document.body.append(second);
  runInNewContext(DIAGRAM_PANZOOM_CLIENT_SCRIPT, context);
  assert.equal(controls(second).length, 1);
  assert.equal(MockObserver.instances.length, 1);
  assert.equal(controls(first).length, 1);
  script.dataset.diagramPanzoomOptions = '{"containerClass":"custom"}';
  const custom = diagram(document, "custom").container;
  document.body.append(custom);
  runInNewContext(DIAGRAM_PANZOOM_CLIENT_SCRIPT, context);
  runInNewContext(DIAGRAM_PANZOOM_CLIENT_SCRIPT, context);
  assert.equal(controls(custom).length, 1);
  assert.equal(MockObserver.instances.length, 2);
  script.dataset.diagramPanzoomOptions = '{"containerClass":"manual","lifecycle":false}';
  const manual = diagram(document, "manual").container;
  document.body.append(manual);
  runInNewContext(DIAGRAM_PANZOOM_CLIENT_SCRIPT, context);
  assert.equal(controls(manual).length, 1);
  assert.equal(MockObserver.instances.length, 2);
  fire(document, "astro:before-swap");
  assert.equal(controls(document).length, 0);
  fire(document, "astro:page-load");
  assert.equal(controls(first).length, 1);
  assert.equal(controls(custom).length, 1);
  assert.equal(MockObserver.instances.filter(({ target }) => target).length, 2);
  fire(document, "astro:before-swap");
});
