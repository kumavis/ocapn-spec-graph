// Renders the spec graph as an SVG: `node tools/specgraph-svg.ts [out.svg]`.
// Reads everything from `specgraph status --json` plus line counts under gen/.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

interface NodeInfo {
  id: string;
  status: string;
  depends: string[];
  requirements: number;
}
interface ConstraintInfo {
  id: string;
  scope: string | string[];
  requirements: string[];
}
interface Status {
  nodes: NodeInfo[];
  constraints: ConstraintInfo[];
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] ?? join(root, 'spec', 'graph.svg');
const status: Status = JSON.parse(
  execFileSync(process.execPath, [join(root, 'tools', 'specgraph.ts'), 'status', '--json'], { encoding: 'utf8' }),
);

const countLines = (dir: string, wantCheck: boolean): number => {
  if (!existsSync(dir)) return 0;
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'check') n += wantCheck ? countLines(p, true) : 0;
      else n += countLines(p, wantCheck);
    } else if (e.name.endsWith('.ts')) {
      const inCheck = dir.split('/').includes('check');
      if (inCheck === wantCheck) n += readFileSync(p, 'utf8').split('\n').length - 1;
    }
  }
  return n;
};
const specLines = (id: string): number =>
  readFileSync(join(root, 'spec', 'nodes', `${id}.md`), 'utf8').split('\n').length - 1;

// Layer = longest dependency path to a node with no dependencies.
const byId = new Map(status.nodes.map((n) => [n.id, n]));
const depth = new Map<string, number>();
const depthOf = (id: string): number => {
  const known = depth.get(id);
  if (known !== undefined) return known;
  const deps = byId.get(id)?.depends ?? [];
  const d = deps.length === 0 ? 0 : 1 + Math.max(...deps.map(depthOf));
  depth.set(id, d);
  return d;
};
status.nodes.forEach((n) => depthOf(n.id));
const layers: NodeInfo[][] = [];
for (const n of [...status.nodes].sort((a, b) => a.id.localeCompare(b.id))) {
  const d = depthOf(n.id);
  (layers[d] ??= []).push(n);
}

const BOX_W = 230;
const BOX_H = 104;
const GAP_X = 40;
const GAP_Y = 76;
const PAD = 32;
const TITLE_H = 64;
const SIDE_W = 300;
const widest = Math.max(...layers.map((l) => l.length));
const graphW = widest * BOX_W + (widest - 1) * GAP_X;
const graphH = layers.length * BOX_H + (layers.length - 1) * GAP_Y;
const sideH = 44 + status.constraints.length * 46 + 12;
const bodyH = Math.max(graphH, sideH);
const W = PAD + graphW + 56 + SIDE_W + PAD;
const LEGEND_H = 44;
const H = TITLE_H + bodyH + LEGEND_H + PAD;

const pos = new Map<string, { x: number; y: number }>();
layers.forEach((layer, li) => {
  const rowW = layer.length * BOX_W + (layer.length - 1) * GAP_X;
  const x0 = PAD + (graphW - rowW) / 2;
  layer.forEach((n, i) => pos.set(n.id, { x: x0 + i * (BOX_W + GAP_X), y: TITLE_H + li * (BOX_H + GAP_Y) }));
});

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const statusLabel: Record<string, string> = {
  fresh: 'locked',
  missing: 'not generated',
  'stale-body': 'stale: spec changed',
  'stale-dep': 'stale: dependency contract changed',
};

const parts: string[] = [];
parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif">
<style>
  .bg{fill:#fbfaf7} .ink{fill:#1d1c1a} .mute{fill:#6b6862} .box{fill:#fff;stroke:#cfcbc2}
  .edge{stroke:#6b6862;fill:none} .arrow{fill:#6b6862} .side{fill:#f1eee7;stroke:#cfcbc2}
  .fresh{fill:#2f7d4f} .missing{fill:#9a968d} .stale{fill:#b3541e} .chip{fill:#e9e5db}
  @media (prefers-color-scheme: dark){
    .bg{fill:#17161a} .ink{fill:#ecebe6} .mute{fill:#a09d95} .box{fill:#211f25;stroke:#45424b}
    .edge{stroke:#a09d95} .arrow{fill:#a09d95} .side{fill:#1d1b21;stroke:#45424b}
    .fresh{fill:#58b47e} .missing{fill:#7d7a83} .stale{fill:#e08a55} .chip{fill:#302d36}
  }
</style>
<rect class="bg" width="${W}" height="${H}"/>
<text class="ink" x="${PAD}" y="30" font-size="18" font-weight="600">Spec graph</text>
<text class="mute" x="${PAD}" y="50" font-size="12">Each box is a behaviour node and the unit generated from it. An arrow points to a node whose contract is used.</text>`);

// Edges: from the top of the dependent to the bottom of the dependency.
for (const n of status.nodes) {
  const to = pos.get(n.id);
  if (!to) continue;
  for (const d of n.depends) {
    const from = pos.get(d);
    if (!from) continue;
    const x1 = to.x + BOX_W / 2;
    const y1 = to.y;
    const x2 = from.x + BOX_W / 2;
    const y2 = from.y + BOX_H + 7;
    const my = (y1 + y2) / 2;
    parts.push(`<path class="edge" stroke-width="1.4" d="M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}"/>`);
    parts.push(`<path class="arrow" d="M${x2},${y2 - 7} l-5,9 l10,0 z"/>`);
  }
}

for (const n of status.nodes) {
  const p = pos.get(n.id);
  if (!p) continue;
  const cls = n.status === 'fresh' ? 'fresh' : n.status === 'missing' ? 'missing' : 'stale';
  const impl = countLines(join(root, 'gen', n.id), false);
  const checks = countLines(join(root, 'gen', n.id), true);
  parts.push(`<g>
<rect class="box" x="${p.x}" y="${p.y}" width="${BOX_W}" height="${BOX_H}" rx="8"/>
<rect class="${cls}" x="${p.x}" y="${p.y}" width="6" height="${BOX_H}" rx="3"/>
<text class="ink" x="${p.x + 20}" y="${p.y + 28}" font-size="16" font-weight="600">${esc(n.id)}</text>
<circle class="${cls}" cx="${p.x + 25}" cy="${p.y + 45}" r="4.5"/>
<text class="mute" x="${p.x + 36}" y="${p.y + 49}" font-size="12">${esc(n.status === 'missing' && impl > 0 ? 'generated, checks not yet passed' : (statusLabel[n.status] ?? n.status))}</text>
<text class="ink" x="${p.x + 20}" y="${p.y + 72}" font-size="12">${n.requirements} requirements · ${specLines(n.id)} spec lines</text>
<text class="mute" x="${p.x + 20}" y="${p.y + 90}" font-size="12">${impl} code lines · ${checks} check lines</text>
</g>`);
}

// Constraint panel.
const sx = PAD + graphW + 56;
const sy = TITLE_H;
parts.push(`<path class="edge" stroke-width="1.4" stroke-dasharray="4 4" d="M${sx - 12},${sy + 8} h-16 v${graphH - 16} h16"/>`);
parts.push(`<rect class="side" x="${sx}" y="${sy}" width="${SIDE_W}" height="${sideH}" rx="8"/>
<text class="ink" x="${sx + 16}" y="${sy + 24}" font-size="13" font-weight="600">Constraint nodes</text>
<text class="mute" x="${sx + 16}" y="${sy + 40}" font-size="11">Own no code. Checked against every unit in scope.</text>`);
status.constraints.forEach((c, i) => {
  const y = sy + 52 + i * 46;
  const scope = Array.isArray(c.scope) ? c.scope.join(', ') : c.scope;
  parts.push(`<rect class="chip" x="${sx + 12}" y="${y}" width="${SIDE_W - 24}" height="38" rx="6"/>
<text class="ink" x="${sx + 22}" y="${y + 16}" font-size="12" font-weight="600">${esc(c.id)}</text>
<text class="mute" x="${sx + SIDE_W - 22}" y="${y + 16}" font-size="11" text-anchor="end">scope: ${esc(scope)}</text>
<text class="mute" x="${sx + 22}" y="${y + 31}" font-size="11">${esc(c.requirements.join('  '))}</text>`);
});

// Legend.
const ly = TITLE_H + bodyH + 30;
const legend: [string, string][] = [
  ['fresh', 'locked: checks pass against current spec'],
  ['stale', 'stale: regenerate'],
  ['missing', 'not generated, or not yet locked'],
];
let lx = PAD;
for (const [cls, label] of legend) {
  parts.push(`<circle class="${cls}" cx="${lx + 5}" cy="${ly - 4}" r="4.5"/><text class="mute" x="${lx + 16}" y="${ly}" font-size="11">${esc(label)}</text>`);
  lx += 30 + label.length * 6.1;
}
parts.push('</svg>');

writeFileSync(out, parts.join('\n') + '\n');
console.log(`wrote ${out}`);
