import * as classes from "./constants.ts";

export interface DiagramPanZoomOptions {
  containerClass?: string;
  minScale?: number;
  maxScale?: number;
  scaleStep?: number;
}

type Target = SVGElement | HTMLElement;
type Point = { x: number; y: number };

// Keep this factory self-contained: the classic script embeds it at generation time.
export function createRuntime({
  DIAGRAM_CONTAINER, DIAGRAM_CONTROLS, DIAGRAM_CTRL_BTN, DIAGRAM_FS_OVERLAY,
  DIAGRAM_FS_CONTENT, DIAGRAM_FS_CONTROLS, MERMAID_SVG_LIGHT, MERMAID_SVG_DARK,
}: typeof classes) {
  const initialized = new WeakMap<Element, () => void>();
  const overlays = new Set<() => void>();
  const svgNamespace = "http://www.w3.org/2000/svg";
  const pairedSelector = `.${MERMAID_SVG_LIGHT} svg, .${MERMAID_SVG_DARK} svg`;
  const targetSelector = "svg, img, .diagram-panzoom-target";
  let downloadCounter = 0;

  const lens = '<circle cx="11" cy="11" r="7"/><path d="m16.65 16.65 4.35 4.35M8 11h6"/>';
  const icons = {
    zoomIn: lens + '<path d="M11 8v6"/>',
    zoomOut: lens,
    reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"/>',
    fullscreen: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4m4-5 5 5 5-5m-5 5V3"/>',
    close: '<path d="m18 6-12 12M6 6l12 12"/>',
  };
  const labels: Record<keyof typeof icons, string> = {
    zoomIn: "Zoom in", zoomOut: "Zoom out", reset: "Reset view",
    fullscreen: "Fullscreen preview", download: "Download diagram", close: "Close preview",
  };

  function createControls(className: string, actions: [keyof typeof icons, () => void][]) {
    const controls = document.createElement("div");
    controls.className = className;
    for (const [key, action] of actions) {
      const button = document.createElement("button");
      button.className = DIAGRAM_CTRL_BTN;
      button.type = "button";
      button.dataset.action = key;
      button.title = labels[key];
      button.setAttribute("aria-label", labels[key]);
      button.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[key]}</svg>`;
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        action();
      });
      controls.append(button);
    }
    return controls;
  }

  function isDark() {
    return document.documentElement.classList.contains("dark");
  }

  function selectTarget(container: Element) {
    const themeClass = isDark() ? MERMAID_SVG_DARK : MERMAID_SVG_LIGHT;
    return container.querySelector<Target>(`.${themeClass} svg`) ??
      Array.from(container.querySelectorAll<Target>(targetSelector))
        .find((target) => !target.closest(`.${DIAGRAM_CONTROLS}`));
  }

  function triggerBlobDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function buildStandaloneSvg(svg: SVGSVGElement, container: Element) {
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.style.removeProperty("transform");
    clone.style.removeProperty("transform-origin");
    clone.setAttributeNS("http://www.w3.org/2000/xmlns/", "xmlns", svgNamespace);
    const viewBox = svg.viewBox.baseVal;
    // Use untransformed dimensions when the renderer did not set a viewBox.
    const computed = getComputedStyle(svg);
    const width = Math.ceil(viewBox.width || parseFloat(computed.width) || 320);
    const height = Math.ceil(viewBox.height || parseFloat(computed.height) || 200);
    clone.setAttribute("width", String(width));
    clone.setAttribute("height", String(height));

    const palette = getComputedStyle(container);
    const svgStyle = getComputedStyle(svg);
    const defaults: Record<string, string> = {
      "--card-bg": isDark() ? "#17191e" : "#ffffff",
      "--primary": isDark() ? "#a5b4fc" : "#6366f1",
      "--btn-regular-bg": isDark() ? "#272a33" : "#f3f4f6",
      "--on-surface": isDark() ? "#e5e7eb" : "#1f2937",
      "--line-color": isDark() ? "#454954" : "#d1d5db",
    };
    const declarations = [
      svg.textContent,
      ...[svg, ...svg.querySelectorAll("*")].flatMap((el) =>
        Array.from(el.attributes, ({ value }) => value)),
    ].join(" ");
    const onSurface = palette.getPropertyValue("--on-surface").trim() || defaults["--on-surface"];
    defaults["--tw-prose-body"] = onSurface;
    defaults["--content-meta"] = onSurface;
    const names = new Set(Object.keys(defaults));
    for (const [, name] of declarations.matchAll(/var\(\s*(--[\w-]+)/g)) names.add(name);
    for (const name of names) {
      const value = svgStyle.getPropertyValue(name).trim() || defaults[name];
      if (value) clone.style.setProperty(name, value);
    }
    const cardBg = palette.backgroundColor === "rgba(0, 0, 0, 0)"
      ? clone.style.getPropertyValue("--card-bg")
      : palette.backgroundColor;
    clone.style.backgroundColor = cardBg;
    return { svgMarkup: new XMLSerializer().serializeToString(clone), width, height, cardBg };
  }

  async function downloadDiagram(container: Element): Promise<void> {
    const target = selectTarget(container);
    if (!target) return;
    const baseName = `diagram-${isDark() ? "dark" : "light"}-${++downloadCounter}`;

    if (target instanceof SVGSVGElement) {
      const { svgMarkup, width, height, cardBg } = buildStandaloneSvg(target, container);
      const svgBlob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
      let pngBlob: Blob | null = null;
      try {
        const scale = 2;
        const padding = 24;
        const canvas = document.createElement("canvas");
        canvas.width = (width + padding * 2) * scale;
        canvas.height = (height + padding * 2) * scale;
        const context = canvas.getContext("2d");
        if (context) {
          const image = new Image();
          image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
          await image.decode();
          context.scale(scale, scale);
          context.fillStyle = cardBg;
          context.fillRect(0, 0, width + padding * 2, height + padding * 2);
          context.drawImage(image, padding, padding, width, height);
          pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
        }
      } catch {
        // Some browsers cannot rasterize SVG foreignObject content.
      }
      triggerBlobDownload(pngBlob ?? svgBlob, `${baseName}.${pngBlob ? "png" : "svg"}`);
    } else if (target instanceof HTMLImageElement && target.src) {
      const src = target.currentSrc || target.src;
      let blob: Blob;
      try {
        const response = await fetch(src);
        if (!response.ok) throw new Error(`Image request failed: ${response.status}`);
        blob = await response.blob();
      } catch {
        const link = document.createElement("a");
        link.href = src;
        link.download = baseName;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.click();
        return;
      }
      const ext = blob.type.split("/")[1]?.split("+")[0] || "png";
      triggerBlobDownload(blob, `${baseName}.${ext === "jpeg" ? "jpg" : ext}`);
    }
  }

  function createView(targets: Target[], active: () => Target, options: DiagramPanZoomOptions) {
    const { minScale = 0.5, maxScale = 5, scaleStep = 1.2 } = options;
    const view = { x: 0, y: 0, scale: 1 };
    const originals = targets.map(({ style }) => [style.transform, style.transformOrigin] as const);
    function apply() {
      for (const { style } of targets) {
        style.transformOrigin = "center";
        style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
      }
    }
    function restore() {
      targets.forEach(({ style }, index) => {
        [style.transform, style.transformOrigin] = originals[index];
      });
    }
    function zoom(scale: number, origin?: Point, destination = origin) {
      const next = Math.min(maxScale, Math.max(minScale, scale));
      if (origin && destination) {
        const rect = active().getBoundingClientRect();
        const ratio = next / view.scale;
        view.x += destination.x - origin.x + (origin.x - rect.left - rect.width / 2) * (1 - ratio);
        view.y += destination.y - origin.y + (origin.y - rect.top - rect.height / 2) * (1 - ratio);
      }
      view.scale = next;
      apply();
    }
    function reset() {
      Object.assign(view, { x: 0, y: 0, scale: 1 });
      apply();
    }
    return { view, apply, restore, zoom, reset, scaleStep };
  }

  function openFullscreen(container: HTMLElement, options: DiagramPanZoomOptions) {
    const target = selectTarget(container);
    if (!target) return;
    const overlay = document.createElement("div");
    overlay.className = DIAGRAM_FS_OVERLAY;
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Diagram preview");
    const content = document.createElement("div");
    content.className = DIAGRAM_FS_CONTENT;
    const clone = target.cloneNode(true) as Target;
    clone.style.removeProperty("transform");
    content.append(clone);
    const { view, apply, zoom, reset, scaleStep } = createView([clone], () => clone, options);
    const opener = document.activeElement;
    function close() {
      if (!overlays.delete(close)) return;
      document.removeEventListener("keydown", onKey);
      overlay.remove();
      if (opener instanceof HTMLElement) opener.focus();
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && Array.from(overlays).at(-1) === close) close();
    }
    const controls = createControls(DIAGRAM_FS_CONTROLS, [
      ["zoomIn", () => zoom(view.scale * scaleStep)],
      ["zoomOut", () => zoom(view.scale / scaleStep)],
      ["reset", reset],
      ["download", () => downloadDiagram(container)],
      ["close", close],
    ]);
    content.addEventListener("wheel", (event) => {
      event.preventDefault();
      zoom(view.scale * (event.deltaY < 0 ? scaleStep : 1 / scaleStep), {
        x: event.clientX, y: event.clientY,
      });
    }, { passive: false });

    const pointers = new Map<number, Point>();
    const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
    content.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || pointers.size === 2) return;
      event.preventDefault();
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      content.setPointerCapture(event.pointerId);
    });
    content.addEventListener("pointermove", (event) => {
      const previous = pointers.get(event.pointerId);
      if (!previous) return;
      const next = { x: event.clientX, y: event.clientY };
      pointers.set(event.pointerId, next);
      if (pointers.size === 2) {
        const [[firstId, first], [, second]] = Array.from(pointers);
        const other = firstId === event.pointerId ? second : first;
        const span = distance(previous, other);
        if (span > 0) zoom(view.scale * distance(next, other) / span, midpoint(previous, other), midpoint(next, other));
      } else {
        view.x += next.x - previous.x;
        view.y += next.y - previous.y;
        apply();
      }
    });
    const end = (event: PointerEvent) => { pointers.delete(event.pointerId); };
    content.addEventListener("lostpointercapture", end);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) close();
    });
    overlay.append(content, controls);
    document.body.append(overlay);
    overlays.add(close);
    document.addEventListener("keydown", onKey);
    (controls.lastElementChild as HTMLButtonElement).focus();
    return close;
  }

  function initDiagramPanZoom(container: HTMLElement, options: DiagramPanZoomOptions = {}) {
    if (initialized.has(container)) return;
    const target = selectTarget(container);
    if (!target) return;
    const paired = Array.from(container.querySelectorAll<SVGSVGElement>(pairedSelector));
    const targets = paired.length ? paired : [target];
    const { view, apply, restore, reset, zoom, scaleStep } = createView(
      targets, () => selectTarget(container) ?? target, options,
    );
    const events = new AbortController();
    const listener = { signal: events.signal };
    let closeOverlay: (() => void) | undefined;
    const controls = createControls(DIAGRAM_CONTROLS, [
      ["zoomIn", () => zoom(view.scale * scaleStep)],
      ["zoomOut", () => zoom(view.scale / scaleStep)],
      ["reset", reset],
      ["fullscreen", () => { closeOverlay = openFullscreen(container, options); }],
      ["download", () => downloadDiagram(container)],
    ]);
    container.classList.add(DIAGRAM_CONTAINER);
    container.append(controls);
    const cursor = container.style.cursor;
    let drag: { id: number; x: number; y: number } | undefined;
    container.addEventListener("pointerdown", (event) => {
      if (drag || event.pointerType === "touch" || event.button !== 0 ||
          controls.contains(event.target as Node)) return;
      event.preventDefault();
      drag = { id: event.pointerId, x: event.clientX - view.x, y: event.clientY - view.y };
      container.setPointerCapture(event.pointerId);
      container.style.cursor = "grabbing";
    }, listener);
    container.addEventListener("pointermove", (event) => {
      if (drag?.id !== event.pointerId) return;
      view.x = event.clientX - drag.x;
      view.y = event.clientY - drag.y;
      apply();
    }, listener);
    container.addEventListener("lostpointercapture", (event) => {
      if (drag?.id !== event.pointerId) return;
      drag = undefined;
      container.style.cursor = cursor;
    }, listener);
    container.addEventListener("dblclick", (event) => {
      if (controls.contains(event.target as Node)) return;
      if (view.scale !== 1) reset();
      else zoom(scaleStep ** 2, { x: event.clientX, y: event.clientY });
    }, listener);
    initialized.set(container, () => {
      events.abort();
      if (drag && container.hasPointerCapture(drag.id)) container.releasePointerCapture(drag.id);
      container.style.cursor = cursor;
      closeOverlay?.();
      controls.remove();
      restore();
    });
    apply();
  }

  function initAllDiagramPanZoom(root: ParentNode = document, options: DiagramPanZoomOptions = {}) {
    const className = options.containerClass ?? DIAGRAM_CONTAINER;
    if (root instanceof HTMLElement && root.classList.contains(className)) initDiagramPanZoom(root, options);
    root.querySelectorAll<HTMLElement>(`.${CSS.escape(className)}`)
      .forEach((container) => initDiagramPanZoom(container, options));
  }

  function reinitDiagramPanZoom(container: HTMLElement, options?: DiagramPanZoomOptions) {
    initialized.get(container)?.();
    initialized.delete(container);
    initDiagramPanZoom(container, options);
  }

  function closeAllDiagramOverlays() {
    for (const close of overlays) close();
  }

  return { initDiagramPanZoom, initAllDiagramPanZoom, reinitDiagramPanZoom, closeAllDiagramOverlays, downloadDiagram };
}

const runtimeKey = Symbol.for("rehype-diagram-panzoom/runtime");
const scope = globalThis as typeof globalThis & {
  [runtimeKey]?: ReturnType<typeof createRuntime>;
};

export const {
  initDiagramPanZoom, initAllDiagramPanZoom, reinitDiagramPanZoom,
  closeAllDiagramOverlays, downloadDiagram,
} = typeof document === "undefined" ? createRuntime(classes) : (scope[runtimeKey] ??= createRuntime(classes));
