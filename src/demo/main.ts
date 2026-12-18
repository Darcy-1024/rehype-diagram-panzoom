import '../styles.css';
import './style.css';
import { bindDiagramPanZoomLifecycle } from '../client.ts';

function flowchartSvg(dark: boolean): string {
  const bg = dark ? '#171b24' : '#ffffff';
  const box = dark ? '#1f2636' : '#f8fafc';
  const accentBox = dark ? '#272c4d' : '#eef2ff';
  const stroke = dark ? '#475569' : '#cbd5e1';
  const accent = dark ? '#818cf8' : '#4f46e5';
  const text = dark ? '#f1f5f9' : '#0f172a';
  const sub = dark ? '#94a3b8' : '#64748b';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 220" width="760" height="220">
    <rect width="760" height="220" rx="12" fill="${bg}"/>
    <g font-family="Inter, system-ui, sans-serif" text-anchor="middle">
      <rect x="24" y="72" width="142" height="72" rx="12" fill="${box}" stroke="${stroke}" stroke-width="1.5"/>
      <text x="95" y="104" fill="${text}" font-size="14" font-weight="600">Markdown</text>
      <text x="95" y="124" fill="${sub}" font-size="11">Mermaid / PlantUML</text>

      <path d="M166 108 H212" stroke="${accent}" stroke-width="2" marker-end="url(#arr-${dark ? 'd' : 'l'})"/>

      <rect x="216" y="72" width="152" height="72" rx="12" fill="${box}" stroke="${stroke}" stroke-width="1.5"/>
      <text x="292" y="104" fill="${text}" font-size="14" font-weight="600">rehype-mermaid</text>
      <text x="292" y="124" fill="${sub}" font-size="11">.diagram-container</text>

      <path d="M368 108 H414" stroke="${accent}" stroke-width="2"/>

      <rect x="418" y="64" width="164" height="88" rx="14" fill="${accentBox}" stroke="${accent}" stroke-width="2"/>
      <text x="500" y="98" fill="${accent}" font-size="14" font-weight="700">rehype-diagram</text>
      <text x="500" y="116" fill="${accent}" font-size="14" font-weight="700">-panzoom</text>
      <text x="500" y="136" fill="${sub}" font-size="11">Conditional Script</text>

      <path d="M582 108 H624" stroke="${accent}" stroke-width="2"/>

      <rect x="628" y="42" width="110" height="54" rx="10" fill="${box}" stroke="${stroke}" stroke-width="1.5"/>
      <text x="683" y="73" fill="${text}" font-size="12" font-weight="600">Pan &amp; Zoom</text>

      <rect x="628" y="122" width="110" height="54" rx="10" fill="${box}" stroke="${stroke}" stroke-width="1.5"/>
      <text x="683" y="153" fill="${text}" font-size="12" font-weight="600">PNG / SVG</text>
    </g>
  </svg>`;
}

const sequenceSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 210" width="720" height="210">
  <g font-family="Inter, system-ui, sans-serif">
    <rect x="30" y="20" width="130" height="36" rx="8" fill="#eef2ff" stroke="#6366f1" stroke-width="1.5"/>
    <text x="95" y="43" text-anchor="middle" font-size="13" font-weight="600" fill="#312e81">User Pointer</text>
    <line x1="95" y1="56" x2="95" y2="190" stroke="#94a3b8" stroke-dasharray="4 4"/>

    <rect x="295" y="20" width="130" height="36" rx="8" fill="#ecfeff" stroke="#0891b2" stroke-width="1.5"/>
    <text x="360" y="43" text-anchor="middle" font-size="13" font-weight="600" fill="#164e63">PanZoom Runtime</text>
    <line x1="360" y1="56" x2="360" y2="190" stroke="#94a3b8" stroke-dasharray="4 4"/>

    <rect x="560" y="20" width="130" height="36" rx="8" fill="#f0fdf4" stroke="#16a34a" stroke-width="1.5"/>
    <text x="625" y="43" text-anchor="middle" font-size="13" font-weight="600" fill="#14532d">Canvas / SVG</text>
    <line x1="625" y1="56" x2="625" y2="190" stroke="#94a3b8" stroke-dasharray="4 4"/>

    <line x1="95" y1="92" x2="352" y2="92" stroke="#6366f1" stroke-width="2"/>
    <text x="224" y="84" text-anchor="middle" font-size="12" fill="currentColor">Drag / Double-click / Fullscreen</text>

    <line x1="360" y1="130" x2="617" y2="130" stroke="#0891b2" stroke-width="2"/>
    <text x="488" y="122" text-anchor="middle" font-size="12" fill="currentColor">Resolve CSS vars &amp; render 2× PNG</text>

    <line x1="625" y1="168" x2="103" y2="168" stroke="#16a34a" stroke-width="2" stroke-dasharray="5 3"/>
    <text x="364" y="160" text-anchor="middle" font-size="12" fill="currentColor">Trigger Blob Download (or SVG fallback)</text>
  </g>
</svg>`;

document.querySelector('#diagram-flowchart .mermaid-svg-light')!.innerHTML = flowchartSvg(false);
document.querySelector('#diagram-flowchart .mermaid-svg-dark')!.innerHTML = flowchartSvg(true);
document.querySelector('#diagram-sequence .diagram-wrapper')!.innerHTML = sequenceSvg;

bindDiagramPanZoomLifecycle();

const dynamicHost = document.getElementById('dynamic-diagrams')!;
const insertBtn = document.getElementById('insert-diagram') as HTMLButtonElement;
const removeBtn = document.getElementById('remove-diagram') as HTMLButtonElement;
const status = document.getElementById('dynamic-status')!;

insertBtn.addEventListener('click', () => {
  const container = document.createElement('div');
  container.className = 'diagram-container';
  container.innerHTML = '<div class="diagram-wrapper">' + sequenceSvg + '</div>';
  dynamicHost.append(container);
  insertBtn.disabled = true;
  removeBtn.disabled = false;
  status.textContent = 'Diagram inserted. Try its pan-zoom controls.';
});

removeBtn.addEventListener('click', () => {
  dynamicHost.replaceChildren();
  insertBtn.disabled = false;
  removeBtn.disabled = true;
  status.textContent = 'Diagram removed.';
});

document.getElementById('simulate-swap')!.addEventListener('click', () => {
  document.dispatchEvent(new Event('astro:before-swap'));
  // Replace the demo content, as a partial navigation would.
  dynamicHost.replaceChildren(...Array.from(dynamicHost.children, (child) => child.cloneNode(true)));
  document.dispatchEvent(new Event('astro:page-load'));
  status.textContent = 'Page swap complete. Diagram controls have been initialized again.';
});

const toggleBtn = document.getElementById('theme-toggle') as HTMLButtonElement;
toggleBtn.addEventListener('click', () => {
  const dark = document.documentElement.classList.toggle('dark');
  toggleBtn.textContent = dark ? 'Switch to Light Mode' : 'Toggle Dark Mode';
});
