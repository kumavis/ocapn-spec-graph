// Space-time (Lamport) diagrams of a model's history, as self-contained SVG.
//
// The convention: the model keeps a history variable, a sequence of records
//   [type |-> "send" | "deliver" | "local", proc |-> <process>, peer |-> <process> (optional),
//    msg |-> <id>, label |-> <string>,
//    flow |-> <string> (optional), seq |-> <integer> (optional), final |-> TRUE (optional)]
// and a send and a deliver with the same msg form one message. The diagram has one vertical
// lifeline per process, time running downward (one row per history event, each labelled with the
// step and action that added it), an arrow per message from its send to its delivery, a dot per
// local event. An arrow overtaken by a later message on the same (sender, receiver) pair —
// delivered after it, or not at all — is drawn in a colour of its own, so reorderings stand out;
// a message still in flight at the end is dashed.
//
// Flows. A record may name the application-level stream it belongs to (`flow`, e.g. one
// client's requests), or the node's `diagram: { flowFromLabel: "<regex>" }` derives it from the label
// (the regex's one capture group). The arrows and local events of a flow share a colour of a
// fixed colour-blind-safe palette, one legend entry per flow. A flow's deliveries are its
// `deliver` records and its `local` records with `final |-> TRUE`; where a process has final
// local events of a flow, those alone are its deliveries there. Each event has a position in its
// flow: its `seq`, or else (a deliver) the position of the send it pairs with, or else the order
// in which its label was first sent in the flow (a relayed message keeps its label). A delivery
// at a process whose position is below that of a delivery of the same flow before it there is
// delivered out of order: both events are ringed and joined by a marked bracket. Without any
// flow the diagram is as described above, without flow colours.
//
// The output is deterministic: the same input gives the same bytes (no timestamps, fixed number
// formatting, ordering from the history alone).

export interface HistoryEvent {
  type: 'send' | 'deliver' | 'local';
  proc: string;
  peer: string | null;
  /** The message id, canonically serialised; null when absent. */
  msg: string | null;
  label: string;
  /** The application-level stream the event belongs to; null when none. */
  flow: string | null;
  /** The event's position in its flow, when the record gives one. */
  seq: number | null;
  /** A local event that is a flow's delivery (`final |-> TRUE`). */
  final: boolean;
}

export interface SpaceTimeStep {
  /** The action that led to this state (null for the initial state). */
  action: string | null;
  /** The history variable's value in this state. */
  history: unknown;
}

export interface SpaceTimeInput {
  title: string;
  /** Lines under the title (the bound, a lasso's return); wrapped to the diagram's width. */
  notes: string[];
  /** The states of the trace, in order; the last one's history is drawn. */
  steps: SpaceTimeStep[];
  /** Lifeline order; processes not listed follow in order of first appearance. */
  processes: string[];
  /** A regular expression (source) with one capture group: the flow of a record that names none, from its label. */
  flowFromLabel?: string | null;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : JSON.stringify(v) ?? '');

/** A history value (a sequence of records) as events; a string saying what is wrong otherwise. */
export function historyEvents(v: unknown, flowFromLabel: string | null = null): HistoryEvent[] | { error: string } {
  if (!Array.isArray(v)) return { error: 'the history variable is not a sequence' };
  const re = flowFromLabel === null ? null : new RegExp(flowFromLabel);
  const out: HistoryEvent[] = [];
  for (const [i, r] of v.entries()) {
    if (typeof r !== 'object' || r === null || Array.isArray(r)) return { error: `history element ${i + 1} is not a record` };
    const rec = new Map(Object.entries(r));
    const type = rec.get('type');
    if (type !== 'send' && type !== 'deliver' && type !== 'local') return { error: `history element ${i + 1} has type ${JSON.stringify(type)}, not "send", "deliver" or "local"` };
    if (!rec.has('proc')) return { error: `history element ${i + 1} has no proc` };
    const seq = rec.get('seq');
    if (rec.has('seq') && (typeof seq !== 'number' || !Number.isInteger(seq))) return { error: `history element ${i + 1} has seq ${JSON.stringify(seq)}, not an integer` };
    const label = rec.has('label') ? str(rec.get('label')) : '';
    let flow = rec.has('flow') ? str(rec.get('flow')) : null;
    if (flow === null && re !== null) flow = re.exec(label)?.[1] ?? null;
    out.push({
      type,
      proc: str(rec.get('proc')),
      peer: rec.has('peer') ? str(rec.get('peer')) : null,
      msg: rec.has('msg') ? JSON.stringify(rec.get('msg')) ?? null : null,
      label,
      flow: flow === '' ? null : flow,
      seq: typeof seq === 'number' ? seq : null,
      final: rec.get('final') === true,
    });
  }
  return out;
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (x: number): string => {
  const r = Math.round(x * 10) / 10;
  return Object.is(r, -0) ? '0' : String(r);
};
/** A rough width of text (sans): enough to lay out columns and wrap lines. */
const textW = (s: string, px = 12, bold = false): number => Math.ceil([...s].length * px * (bold ? 0.6 : 0.56));

/** `text` broken into lines of at most `width` (at `px`), at spaces; a word longer than a line stays whole. */
export function wrapText(text: string, width: number, px = 12, bold = false): string[] {
  const out: string[] = [];
  let cur = '';
  for (const w of text.split(/\s+/).filter((x) => x !== '')) {
    const next = cur === '' ? w : `${cur} ${w}`;
    if (cur !== '' && textW(next, px, bold) > width) {
      out.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur !== '' || out.length === 0) out.push(cur);
  return out;
}

export interface Arrow {
  send: number | null;
  deliver: number | null;
  from: string;
  to: string;
  label: string;
  overtaken: boolean;
  flow: string | null;
}

/** The messages of a history: each send paired with the deliver of the same msg (first unmatched one, in order). */
export function arrowsOf(events: HistoryEvent[]): Arrow[] {
  const arrows: Arrow[] = [];
  const open = new Map<string, Arrow[]>();
  events.forEach((e, i) => {
    if (e.type === 'send') {
      const a: Arrow = { send: i, deliver: null, from: e.proc, to: e.peer ?? '', label: e.label, overtaken: false, flow: e.flow };
      arrows.push(a);
      if (e.msg !== null) open.set(e.msg, [...(open.get(e.msg) ?? []), a]);
    } else if (e.type === 'deliver') {
      const q = e.msg !== null ? (open.get(e.msg) ?? []) : [];
      const a = q.shift();
      if (a !== undefined) {
        a.deliver = i;
        if (a.to === '') a.to = e.proc;
        if (a.label === '') a.label = e.label;
        if (a.flow === null) a.flow = e.flow;
      } else arrows.push({ send: null, deliver: i, from: e.peer ?? '', to: e.proc, label: e.label, overtaken: false, flow: e.flow });
    }
  });
  // Overtaken: a later message on the same (sender, receiver) pair arrived first.
  for (const a of arrows) {
    if (a.send === null) continue;
    a.overtaken = arrows.some((b) => b !== a && b.send !== null && a.send !== null && b.from === a.from && b.to === a.to && b.send > a.send && b.deliver !== null && (a.deliver === null || b.deliver < a.deliver));
  }
  return arrows;
}

/** A delivery out of its flow's order: `late` (history index) was delivered at `proc` after `early`, which comes later in the flow. */
export interface OutOfOrder {
  flow: string;
  proc: string;
  early: number;
  late: number;
}

/** The out-of-order deliveries of every flow (see the file comment), in history order of the late delivery. */
export function outOfOrder(events: HistoryEvent[], arrows: Arrow[] = arrowsOf(events)): OutOfOrder[] {
  const firstSent = new Map<string, Map<string, number>>();
  for (const e of events) {
    if (e.type !== 'send' || e.flow === null) continue;
    const m = firstSent.get(e.flow) ?? new Map<string, number>();
    if (!m.has(e.label)) m.set(e.label, m.size);
    firstSent.set(e.flow, m);
  }
  const pairedSend = new Map<number, number>();
  for (const a of arrows) if (a.deliver !== null && a.send !== null) pairedSend.set(a.deliver, a.send);
  const position = (i: number): number | null => {
    const e = events[i];
    if (e === undefined || e.flow === null) return null;
    if (e.seq !== null) return e.seq;
    const s = pairedSend.get(i);
    if (s !== undefined) return position(s);
    return firstSent.get(e.flow)?.get(e.label) ?? null;
  };
  const isFinal = (e: HistoryEvent): boolean => e.type === 'local' && e.final;
  const hasFinal = new Set(events.filter((e) => e.flow !== null && isFinal(e)).map((e) => `${e.flow ?? ''}\0${e.proc}`));
  const seen = new Map<string, { i: number; pos: number }[]>();
  const out: OutOfOrder[] = [];
  events.forEach((e, i) => {
    if (e.flow === null) return;
    const key = `${e.flow}\0${e.proc}`;
    if (!(hasFinal.has(key) ? isFinal(e) : e.type === 'deliver')) return;
    const pos = position(i);
    if (pos === null) return;
    const before = seen.get(key) ?? [];
    const ahead = before.find((d) => d.pos > pos);
    if (ahead !== undefined) out.push({ flow: e.flow, proc: e.proc, early: ahead.i, late: i });
    before.push({ i, pos });
    seen.set(key, before);
  });
  return out;
}

/**
 * The flow colours (stroke, text; light then dark): from the Okabe–Ito colour-blind-safe set,
 * without its vermillion and orange, which mark reorderings. Flows beyond four repeat them.
 */
const FLOW_COLOURS: [string, string, string, string][] = [
  ['#0072b2', '#005b8f', '#56b4e9', '#7cc6f0'],
  ['#009e73', '#007a59', '#2fc79a', '#5ad6b0'],
  ['#cc79a7', '#a3487c', '#e39cc4', '#ebb3d3'],
  ['#b8860b', '#8a6400', '#e8b931', '#f2cd5e'],
];

interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const overlaps = (a: Box, b: Box): boolean => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

/** Whether the segment (x1,y1)-(x2,y2) passes through the box (Liang–Barsky clipping). */
function crosses(x1: number, y1: number, x2: number, y2: number, b: Box): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  for (const [p, q] of [[-dx, x1 - b.x1], [dx, b.x2 - x1], [-dy, y1 - b.y1], [dy, b.y2 - y1]] as const) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
      if (t0 > t1) return false;
    }
  }
  return true;
}

/** Render the space-time diagram of the last state's history. */
export function renderSpaceTime(input: SpaceTimeInput): string | { error: string } {
  const lastStep = input.steps[input.steps.length - 1];
  if (lastStep === undefined) return { error: 'the trace has no states' };
  const ev = historyEvents(lastStep.history, input.flowFromLabel ?? null);
  if (!Array.isArray(ev)) return ev;
  const events = ev;
  // Which state introduced each event: the history grows by appending. Every row is labelled.
  const stepLabel = new Map<number, string>();
  let prev = 0;
  let prefix = true;
  input.steps.forEach((s, k) => {
    const len = Array.isArray(s.history) ? s.history.length : -1;
    if (len < prev) prefix = false;
    if (prefix) for (let r = prev; r < len; r++) stepLabel.set(r, `${k + 1}: ${s.action ?? 'Init'}`);
    prev = Math.max(prev, len);
  });
  if (!prefix) stepLabel.clear();
  const arrows = arrowsOf(events);
  const flows: string[] = [];
  for (const e of events) if (e.flow !== null && !flows.includes(e.flow)) flows.push(e.flow);
  const flowMode = flows.length > 0;
  const flowIdx = (f: string | null): number => (f === null ? -1 : flows.indexOf(f) % FLOW_COLOURS.length);
  const disorder = flowMode ? outOfOrder(events, arrows) : [];
  const procs: string[] = [];
  const addProc = (p: string): void => {
    if (p !== '' && !procs.includes(p)) procs.push(p);
  };
  for (const p of input.processes) addProc(p);
  for (const e of events) {
    addProc(e.proc);
    if (e.peer !== null) addProc(e.peer);
  }
  // An arrow of a flow keeps the flow's colour; its overtaking is said in its label instead.
  const labelOf = (a: Arrow): string =>
    `${a.label}${a.deliver === null ? ' (in flight)' : ''}${a.send === null ? ' (send not in history)' : ''}${flowMode && a.flow !== null && a.overtaken ? ' (overtaken)' : ''}`;
  const localLabels = events.filter((e) => e.type === 'local').map((e) => e.label);
  const widest = Math.max(0, ...arrows.map((a) => textW(labelOf(a))), ...localLabels.map((l) => textW(l)), ...procs.map((p) => textW(p, 13)));
  const colW = Math.min(360, Math.max(170, widest + 48));
  const gutter = stepLabel.size > 0 ? Math.max(0, ...[...stepLabel.values()].map((l) => textW(l, 11))) + 24 : 8;
  const pad = 20;
  // The canvas is as wide as the lifelines need (and never narrower than a short title line);
  // the title, the notes and the legend wrap to it.
  const contentW = gutter + Math.max(1, procs.length) * colW;
  const width = pad * 2 + Math.max(contentW, 420);
  const inner = width - pad * 2;
  const titleLines = wrapText(input.title, inner, 15, true);
  const noteLines = input.notes.flatMap((l) => wrapText(l, inner, 12));
  const titleH = titleLines.length * 19 + noteLines.length * 16 + 4;
  const boxTop = pad + titleH + 14;
  const boxH = 28;
  const rowH = 32;
  const rowsTop = boxTop + boxH + 26;
  const rows = Math.max(1, events.length);
  const bottom = rowsTop + (rows - 1) * rowH + 30;
  const x0 = pad + gutter;
  const xOf = (p: string): number => x0 + colW / 2 + Math.max(0, procs.indexOf(p)) * colW;
  const yOf = (row: number): number => rowsTop + row * rowH;

  // Legend items, laid out in rows that wrap to the width.
  const flowArrow = (k: number): string => `<line class="f${k}" x1="@X" y1="@Y" x2="@X26" y2="@Y" stroke-width="1.8" marker-end="url(#ahf${k})"/>`;
  const legend: { draw: string; text: string }[] = [];
  const kinds = {
    normal: arrows.some((a) => !a.overtaken && a.deliver !== null && (!flowMode || a.flow === null)),
    overtaken: arrows.some((a) => a.overtaken && (!flowMode || a.flow === null)),
    flight: arrows.some((a) => a.deliver === null),
    local: events.some((e) => e.type === 'local' && (!flowMode || e.flow === null)),
  };
  for (const [k, f] of flows.entries()) legend.push({ draw: flowArrow(k % FLOW_COLOURS.length), text: `flow ${f}` });
  if (kinds.normal) legend.push({ draw: '<line class="msg" x1="@X" y1="@Y" x2="@X26" y2="@Y" stroke-width="1.6" marker-end="url(#ah)"/>', text: flowMode ? 'message (no flow)' : 'message' });
  if (kinds.overtaken) legend.push({ draw: '<line class="over" x1="@X" y1="@Y" x2="@X26" y2="@Y" stroke-width="1.6" marker-end="url(#aho)"/>', text: 'overtaken by a later message on its channel' });
  if (kinds.flight) legend.push({ draw: '<line class="fly" x1="@X" y1="@Y" x2="@X23" y2="@Y" stroke-width="1.6" stroke-dasharray="6 4"/><circle class="fly" cx="@X26.5" cy="@Y" r="3.5" stroke-width="1.5"/>', text: 'not delivered by the end of the trace' });
  if (kinds.local) legend.push({ draw: '<circle class="loc" cx="@X13" cy="@Y" r="4.5"/>', text: flowMode ? 'local event (no flow)' : 'local event' });
  if (disorder.length > 0) legend.push({ draw: '<circle class="ooo" cx="@X13" cy="@Y" r="7" stroke-width="2" fill="none"/>', text: 'delivered out of its flow\'s order' });
  const legendRows: { draw: string; text: string; x: number }[][] = [];
  {
    let row: { draw: string; text: string; x: number }[] = [];
    let lx = 0;
    for (const it of legend) {
      const w = 34 + textW(it.text) + 16;
      if (row.length > 0 && lx + w - 16 > inner) {
        legendRows.push(row);
        row = [];
        lx = 0;
      }
      row.push({ ...it, x: pad + lx });
      lx += w;
    }
    if (row.length > 0) legendRows.push(row);
  }
  const legendTop = bottom + 18;
  const height = legendTop + legendRows.length * 22 + (legendRows.length > 0 ? 2 : 0) + pad;

  const o: string[] = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${n(width)}" height="${n(height)}" viewBox="0 0 ${n(width)} ${n(height)}" font-family="ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12">`);
  o.push(`<title>${esc(input.title)}</title>`);
  o.push('<style>');
  o.push('.bg{fill:#ffffff}.fg{fill:#1f2328}.dim{fill:#59636e}.ll{stroke:#8c959f}.guide{stroke:#d0d7de}.box{fill:#f6f8fa;stroke:#8c959f}.halo{paint-order:stroke;stroke:#ffffff;stroke-width:5px;stroke-linejoin:round;stroke-opacity:0.92}');
  if (flowMode) {
    // Messages and local events outside every flow recede, so the flows stand out.
    o.push('.msg{stroke:#8c959f;fill:none}.msgt{fill:#59636e}.over{stroke:#d9480f;fill:none}.overt{fill:#c2410c}.fly{stroke:#8c959f;fill:none}.flyt{fill:#59636e}.loc{fill:#6e7781}.ooo{stroke:#d55e00}.ooot{fill:#c24e00}');
  } else {
    o.push('.msg{stroke:#2f6fdf;fill:none}.msgt{fill:#1f5bc4}.over{stroke:#d9480f;fill:none}.overt{fill:#c2410c}.fly{stroke:#7d8590;fill:none}.flyt{fill:#59636e}.loc{fill:#8250df}');
  }
  const used = FLOW_COLOURS.slice(0, Math.min(FLOW_COLOURS.length, flows.length));
  if (flowMode) o.push(used.map((c, k) => `.f${k}{stroke:${c[0]};fill:none}.f${k}d{fill:${c[0]}}.f${k}t{fill:${c[1]}}`).join(''));
  const dark = flowMode
    ? '.msg{stroke:#6e7681}.msgt{fill:#9198a1}.over{stroke:#ff8a4c}.overt{fill:#ff9d66}.fly{stroke:#6e7681}.flyt{fill:#9198a1}.loc{fill:#8b949e}.ooo{stroke:#ff7a3d}.ooot{fill:#ff8f5a}'
    : '.msg{stroke:#5b9bff}.msgt{fill:#7fb2ff}.over{stroke:#ff8a4c}.overt{fill:#ff9d66}.fly{stroke:#9198a1}.flyt{fill:#9198a1}.loc{fill:#b28cff}';
  const darkFlows = flowMode ? used.map((c, k) => `.f${k}{stroke:${c[2]}}.f${k}d{fill:${c[2]}}.f${k}t{fill:${c[3]}}`).join('') : '';
  o.push(`@media (prefers-color-scheme: dark){.bg{fill:#0d1117}.fg{fill:#e6edf3}.dim{fill:#9198a1}.ll{stroke:#6e7681}.guide{stroke:#262c36}.box{fill:#161b22;stroke:#6e7681}.halo{stroke:#0d1117}${dark}${darkFlows}}`);
  o.push('</style>');
  o.push('<defs>');
  const markers: [string, string][] = [['ah', 'msgt'], ['aho', 'overt'], ['ahf', 'flyt'], ...used.map((_, k): [string, string] => [`ahf${k}`, `f${k}d`])];
  for (const [id, cls] of markers) {
    o.push(`<marker id="${id}" viewBox="0 0 10 10" refX="9.5" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,1 L10,5 L0,9 z" class="${cls}"/></marker>`);
  }
  o.push('</defs>');
  o.push(`<rect class="bg" x="0" y="0" width="${n(width)}" height="${n(height)}" rx="8"/>`);
  titleLines.forEach((l, i) => o.push(`<text class="fg" x="${pad}" y="${pad + 14 + i * 19}" font-size="15" font-weight="600">${esc(l)}</text>`));
  const notesTop = pad + 14 + titleLines.length * 19 - 1;
  noteLines.forEach((l, i) => o.push(`<text class="dim" x="${pad}" y="${notesTop + i * 16}">${esc(l)}</text>`));
  // Row guides and step labels: every row says which step and action added its event.
  for (let r = 0; r < events.length; r++) {
    o.push(`<line class="guide" x1="${n(x0)}" y1="${n(yOf(r))}" x2="${n(x0 + procs.length * colW)}" y2="${n(yOf(r))}" stroke-width="1" stroke-dasharray="2 4"/>`);
    const sl = stepLabel.get(r);
    if (sl !== undefined) o.push(`<text class="dim" x="${n(x0 - 10)}" y="${n(yOf(r) + 4)}" font-size="11" text-anchor="end">${esc(sl)}</text>`);
  }
  // Lifelines and process boxes.
  for (const p of procs) {
    const x = xOf(p);
    const bw = Math.max(64, textW(p, 13) + 24);
    o.push(`<line class="ll" x1="${n(x)}" y1="${n(boxTop + boxH)}" x2="${n(x)}" y2="${n(bottom)}" stroke-width="1.5"/>`);
    o.push(`<rect class="box" x="${n(x - bw / 2)}" y="${n(boxTop)}" width="${n(bw)}" height="${boxH}" rx="5" stroke-width="1"/>`);
    o.push(`<text class="fg" x="${n(x)}" y="${n(boxTop + 18.5)}" font-size="13" font-weight="600" text-anchor="middle">${esc(p)}</text>`);
  }
  if (events.length === 0) o.push(`<text class="dim" x="${n(x0 + 8)}" y="${n(rowsTop + 4)}">(the history is empty)</text>`);

  // Geometry of every arrow first: labels are placed against all of them.
  const geo = arrows.map((a) => {
    const xs = xOf(a.from === '' ? a.to : a.from);
    const xr = xOf(a.to === '' ? a.from : a.to);
    const ys = a.send === null ? rowsTop - 18 : yOf(a.send);
    const yr = a.deliver === null ? bottom - 6 : yOf(a.deliver);
    return { xs, xr, ys, yr };
  });
  const segments: [number, number, number, number][] = geo.map((g) => (g.xs === g.xr ? [g.xs, g.ys, g.xs + 40, (g.ys + g.yr) / 2] : [g.xs, g.ys, g.xr, g.yr]));
  // Labels: local events' labels sit at their dot; an arrow's label near its sender, nudged
  // up or down (a row at most) when that avoids another label or crosses fewer arrows.
  const placed: Box[] = [];
  const labels: string[] = [];
  const boxOf = (x: number, y: number, w: number, anchor: 'start' | 'end'): Box => (anchor === 'start' ? { x1: x - 2, y1: y - 11, x2: x + w + 2, y2: y + 3 } : { x1: x - w - 2, y1: y - 11, x2: x + 2, y2: y + 3 });
  const textCls = (cls: string, flow: string | null): string => (flowMode && flow !== null ? `f${flowIdx(flow)}t` : cls === 'fly' ? 'flyt' : cls === 'over' ? 'overt' : 'msgt');
  const lineCls = (a: Arrow): string => (a.deliver === null ? 'fly' : flowMode && a.flow !== null ? `f${flowIdx(a.flow)}` : a.overtaken ? 'over' : 'msg');
  events.forEach((e, i) => {
    if (e.type !== 'local' || e.label === '') return;
    const x = xOf(e.proc) + 10;
    const y = yOf(i) + 4;
    placed.push(boxOf(x, y, textW(e.label), 'start'));
    labels.push(`<text class="${flowMode && e.flow !== null ? `f${flowIdx(e.flow)}t` : 'fg'} halo" x="${n(x)}" y="${n(y)}">${esc(e.label)}</text>`);
  });
  arrows.forEach((a, k) => {
    const text = labelOf(a);
    const g = geo[k];
    if (text === '' || g === undefined) return;
    const right = g.xr >= g.xs;
    const lx = a.send === null ? g.xr + (right ? -10 : 10) : g.xs + (right ? 10 : -10);
    const ly = a.send === null ? g.yr - 7 : g.ys - 7;
    const anchor: 'start' | 'end' = a.send === null ? (right ? 'end' : 'start') : right ? 'start' : 'end';
    const w = textW(text);
    let best: { dy: number; score: number } | null = null;
    for (const dy of [0, -12, 14, -22, 24]) {
      const b = boxOf(lx, ly + dy, w, anchor);
      const clash = placed.filter((p) => overlaps(p, b)).length;
      const cross = segments.filter((s, j) => j !== k && crosses(s[0], s[1], s[2], s[3], b)).length;
      const score = clash * 100 + cross * 10 + Math.abs(dy) / 4;
      if (best === null || score < best.score) best = { dy, score };
    }
    const y = ly + (best?.dy ?? 0);
    placed.push(boxOf(lx, y, w, anchor));
    labels.push(`<text class="${textCls(lineCls(a), a.flow)} halo" x="${n(lx)}" y="${n(y)}" text-anchor="${anchor}">${esc(text)}</text>`);
  });

  // Messages: the lines first, labels after, so labels sit on top.
  arrows.forEach((a, k) => {
    const g = geo[k];
    if (g === undefined) return;
    const { xs, xr, ys, yr } = g;
    const cls = lineCls(a);
    const marker = cls === 'fly' ? 'ahf' : cls === 'over' ? 'aho' : cls === 'msg' ? 'ah' : `ah${cls}`;
    const dash = a.deliver === null || a.send === null ? ' stroke-dasharray="6 4"' : '';
    const sw = cls.startsWith('f') && cls !== 'fly' ? '1.8' : '1.6';
    if (xs === xr) {
      // A message to itself: a loop out to the right.
      o.push(`<path class="${cls}" d="M${n(xs)},${n(ys)} C${n(xs + 46)},${n(ys)} ${n(xr + 46)},${n(yr)} ${n(xr + 2)},${n(yr)}" stroke-width="${sw}"${dash} marker-end="url(#${marker})"/>`);
    } else {
      // Stop short of the lifeline so the arrowhead touches it.
      const dir = xr > xs ? 1 : -1;
      o.push(`<line class="${cls}" x1="${n(xs)}" y1="${n(ys)}" x2="${n(xr - dir * 2)}" y2="${n(yr)}" stroke-width="${sw}"${dash}${a.deliver === null ? '' : ` marker-end="url(#${marker})"`}/>`);
      if (a.deliver === null) o.push(`<circle class="${cls}" cx="${n(xr - dir * 2)}" cy="${n(yr)}" r="3.5" stroke-width="1.5"/>`);
    }
    if (a.send !== null) o.push(`<circle class="${textCls(cls, a.flow)}" cx="${n(xs)}" cy="${n(ys)}" r="3"/>`);
  });
  events.forEach((e, i) => {
    if (e.type !== 'local') return;
    o.push(`<circle class="${flowMode && e.flow !== null ? `f${flowIdx(e.flow)}d` : 'loc'}" cx="${n(xOf(e.proc))}" cy="${n(yOf(i))}" r="4.5"/>`);
  });
  // Out-of-order deliveries: both events ringed, a bracket left of the lifeline between them, and
  // the words under the late one.
  const marks: string[] = [];
  const brackets = new Map<string, number>();
  for (const d of disorder) {
    const x = xOf(d.proc);
    const k = brackets.get(d.proc) ?? 0;
    brackets.set(d.proc, k + 1);
    const bx = x - 16 - k * 6;
    const y1 = yOf(d.early);
    const y2 = yOf(d.late);
    for (const y of [y1, y2]) marks.push(`<circle class="ooo" cx="${n(x)}" cy="${n(y)}" r="8" stroke-width="2" fill="none"/>`);
    marks.push(`<path class="ooo" d="M${n(x - 9)},${n(y1)} H${n(bx)} V${n(y2)} H${n(x - 9)}" stroke-width="1.6" fill="none" stroke-dasharray="4 2"/>`);
    const what = `delivered out of order${flows.length > 1 ? ` (${d.flow})` : ''}`;
    // Under the bracket's lower end: arrows arrive at the late delivery from above.
    marks.push(`<text class="ooot halo" x="${n(bx + 2)}" y="${n(y2 + 19)}" text-anchor="end" font-weight="600">${esc(what)}</text>`);
  }
  o.push(...labels, ...marks);
  // Legend.
  legendRows.forEach((row, r) => {
    const ly = legendTop + r * 22;
    for (const it of row) {
      o.push(it.draw.replace(/@X(\d+(?:\.\d+)?)/g, (_m, d: string) => n(it.x + Number(d))).replace(/@X/g, n(it.x)).replace(/@Y/g, n(ly)));
      o.push(`<text class="dim" x="${n(it.x + 34)}" y="${n(ly + 4)}">${esc(it.text)}</text>`);
    }
  });
  o.push('</svg>');
  return o.join('\n') + '\n';
}
