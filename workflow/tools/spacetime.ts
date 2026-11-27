// Space-time (Lamport) diagrams of a model's history, as self-contained SVG.
//
// The convention: the model keeps a history variable, a sequence of records
//   [type |-> "send" | "deliver" | "local", proc |-> <process>, peer |-> <process> (optional),
//    msg |-> <id>, label |-> <string>]
// and a send and a deliver with the same msg form one message. The diagram has one vertical
// lifeline per process, time running downward (one row per history event), an arrow per message
// from its send to its delivery, a dot per local event. An arrow overtaken by a later message on
// the same (sender, receiver) pair — delivered after it, or not at all — is drawn in a colour of
// its own, so reorderings stand out; a message still in flight at the end is dashed.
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
}

export interface SpaceTimeStep {
  /** The action that led to this state (null for the initial state). */
  action: string | null;
  /** The history variable's value in this state. */
  history: unknown;
}

export interface SpaceTimeInput {
  title: string;
  /** Lines under the title (the bound, a lasso's return). */
  notes: string[];
  /** The states of the trace, in order; the last one's history is drawn. */
  steps: SpaceTimeStep[];
  /** Lifeline order; processes not listed follow in order of first appearance. */
  processes: string[];
}

const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : JSON.stringify(v) ?? '');

/** A history value (a sequence of records) as events; a string saying what is wrong otherwise. */
export function historyEvents(v: unknown): HistoryEvent[] | { error: string } {
  if (!Array.isArray(v)) return { error: 'the history variable is not a sequence' };
  const out: HistoryEvent[] = [];
  for (const [i, r] of v.entries()) {
    if (typeof r !== 'object' || r === null || Array.isArray(r)) return { error: `history element ${i + 1} is not a record` };
    const rec = new Map(Object.entries(r));
    const type = rec.get('type');
    if (type !== 'send' && type !== 'deliver' && type !== 'local') return { error: `history element ${i + 1} has type ${JSON.stringify(type)}, not "send", "deliver" or "local"` };
    if (!rec.has('proc')) return { error: `history element ${i + 1} has no proc` };
    out.push({
      type,
      proc: str(rec.get('proc')),
      peer: rec.has('peer') ? str(rec.get('peer')) : null,
      msg: rec.has('msg') ? JSON.stringify(rec.get('msg')) ?? null : null,
      label: rec.has('label') ? str(rec.get('label')) : '',
    });
  }
  return out;
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (x: number): string => {
  const r = Math.round(x * 10) / 10;
  return Object.is(r, -0) ? '0' : String(r);
};
/** A rough width of text at the label size (12px sans): enough to lay out columns. */
const textW = (s: string, px = 12): number => Math.ceil([...s].length * px * 0.56);

export interface Arrow {
  send: number | null;
  deliver: number | null;
  from: string;
  to: string;
  label: string;
  overtaken: boolean;
}

/** The messages of a history: each send paired with the deliver of the same msg (first unmatched one, in order). */
export function arrowsOf(events: HistoryEvent[]): Arrow[] {
  const arrows: Arrow[] = [];
  const open = new Map<string, Arrow[]>();
  events.forEach((e, i) => {
    if (e.type === 'send') {
      const a: Arrow = { send: i, deliver: null, from: e.proc, to: e.peer ?? '', label: e.label, overtaken: false };
      arrows.push(a);
      if (e.msg !== null) open.set(e.msg, [...(open.get(e.msg) ?? []), a]);
    } else if (e.type === 'deliver') {
      const q = e.msg !== null ? (open.get(e.msg) ?? []) : [];
      const a = q.shift();
      if (a !== undefined) {
        a.deliver = i;
        if (a.to === '') a.to = e.proc;
        if (a.label === '') a.label = e.label;
      } else arrows.push({ send: null, deliver: i, from: e.peer ?? '', to: e.proc, label: e.label, overtaken: false });
    }
  });
  // Overtaken: a later message on the same (sender, receiver) pair arrived first.
  for (const a of arrows) {
    if (a.send === null) continue;
    a.overtaken = arrows.some((b) => b !== a && b.send !== null && a.send !== null && b.from === a.from && b.to === a.to && b.send > a.send && b.deliver !== null && (a.deliver === null || b.deliver < a.deliver));
  }
  return arrows;
}

/** Render the space-time diagram of the last state's history. */
export function renderSpaceTime(input: SpaceTimeInput): string | { error: string } {
  const lastStep = input.steps[input.steps.length - 1];
  if (lastStep === undefined) return { error: 'the trace has no states' };
  const ev = historyEvents(lastStep.history);
  if (!Array.isArray(ev)) return ev;
  const events = ev;
  // Which state introduced each event: the history grows by appending.
  const stepLabel = new Map<number, string>();
  let prev = 0;
  let prefix = true;
  input.steps.forEach((s, k) => {
    const len = Array.isArray(s.history) ? s.history.length : -1;
    if (len < prev) prefix = false;
    if (prefix && len > prev) stepLabel.set(prev, `${k + 1}: ${s.action ?? 'Init'}`);
    prev = Math.max(prev, len);
  });
  if (!prefix) stepLabel.clear();
  const arrows = arrowsOf(events);
  const procs: string[] = [];
  const addProc = (p: string): void => {
    if (p !== '' && !procs.includes(p)) procs.push(p);
  };
  for (const p of input.processes) addProc(p);
  for (const e of events) {
    addProc(e.proc);
    if (e.peer !== null) addProc(e.peer);
  }
  const labelOf = (a: Arrow): string => `${a.label}${a.deliver === null ? ' (in flight)' : ''}${a.send === null ? ' (send not in history)' : ''}`;
  const localLabels = events.filter((e) => e.type === 'local').map((e) => e.label);
  const widest = Math.max(0, ...arrows.map((a) => textW(labelOf(a))), ...localLabels.map((l) => textW(l)), ...procs.map((p) => textW(p, 13)));
  const colW = Math.min(360, Math.max(170, widest + 48));
  const gutter = stepLabel.size > 0 ? Math.max(0, ...[...stepLabel.values()].map((l) => textW(l, 11))) + 24 : 8;
  const pad = 20;
  const titleH = 22 + input.notes.length * 17;
  const boxTop = pad + titleH + 14;
  const boxH = 28;
  const rowH = 32;
  const rowsTop = boxTop + boxH + 26;
  const rows = Math.max(1, events.length);
  const bottom = rowsTop + (rows - 1) * rowH + 30;
  const kinds = { normal: arrows.some((a) => !a.overtaken && a.deliver !== null), overtaken: arrows.some((a) => a.overtaken), flight: arrows.some((a) => a.deliver === null), local: localLabels.length > 0 };
  const legendItems = [kinds.normal ? 'normal' : '', kinds.overtaken ? 'overtaken' : '', kinds.flight ? 'flight' : '', kinds.local ? 'local' : ''].filter((x) => x !== '');
  const legendTop = bottom + 18;
  const height = legendTop + (legendItems.length > 0 ? 24 : 0) + pad;
  const contentW = gutter + Math.max(1, procs.length) * colW;
  const titleW = Math.max(textW(input.title, 15), ...input.notes.map((l) => textW(l, 12)));
  const legendW = legendItems.length * 60 + (kinds.normal ? textW('message') : 0) + (kinds.overtaken ? textW('overtaken by a later message on its channel') : 0) + (kinds.flight ? textW('not delivered by the end of the trace') : 0) + (kinds.local ? textW('local event') : 0);
  const width = pad * 2 + Math.max(contentW, titleW, legendW);
  const x0 = pad + gutter;
  const xOf = (p: string): number => x0 + colW / 2 + Math.max(0, procs.indexOf(p)) * colW;
  const yOf = (row: number): number => rowsTop + row * rowH;
  const o: string[] = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${n(width)}" height="${n(height)}" viewBox="0 0 ${n(width)} ${n(height)}" font-family="ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12">`);
  o.push(`<title>${esc(input.title)}</title>`);
  o.push('<style>');
  o.push('.bg{fill:#ffffff}.fg{fill:#1f2328}.dim{fill:#59636e}.ll{stroke:#8c959f}.guide{stroke:#d0d7de}.box{fill:#f6f8fa;stroke:#8c959f}.halo{paint-order:stroke;stroke:#ffffff;stroke-width:6px;stroke-linejoin:round}');
  o.push('.msg{stroke:#2f6fdf;fill:none}.msgt{fill:#1f5bc4}.over{stroke:#d9480f;fill:none}.overt{fill:#c2410c}.fly{stroke:#7d8590;fill:none}.flyt{fill:#59636e}.loc{fill:#8250df}');
  o.push('@media (prefers-color-scheme: dark){.bg{fill:#0d1117}.fg{fill:#e6edf3}.dim{fill:#9198a1}.ll{stroke:#6e7681}.guide{stroke:#262c36}.box{fill:#161b22;stroke:#6e7681}.halo{stroke:#0d1117}.msg{stroke:#5b9bff}.msgt{fill:#7fb2ff}.over{stroke:#ff8a4c}.overt{fill:#ff9d66}.fly{stroke:#9198a1}.flyt{fill:#9198a1}.loc{fill:#b28cff}}');
  o.push('</style>');
  o.push('<defs>');
  for (const [id, cls] of [['ah', 'msgt'], ['aho', 'overt'], ['ahf', 'flyt']] as const) {
    o.push(`<marker id="${id}" viewBox="0 0 10 10" refX="9.5" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,1 L10,5 L0,9 z" class="${cls}"/></marker>`);
  }
  o.push('</defs>');
  o.push(`<rect class="bg" x="0" y="0" width="${n(width)}" height="${n(height)}" rx="8"/>`);
  o.push(`<text class="fg" x="${pad}" y="${pad + 14}" font-size="15" font-weight="600">${esc(input.title)}</text>`);
  input.notes.forEach((l, i) => o.push(`<text class="dim" x="${pad}" y="${pad + 14 + 18 + i * 17}">${esc(l)}</text>`));
  // Row guides and step labels.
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
  // Messages: the line first, labels after, so labels sit on top.
  const labels: string[] = [];
  for (const a of arrows) {
    const cls = a.overtaken ? 'over' : a.deliver === null ? 'fly' : 'msg';
    const marker = a.overtaken ? 'aho' : a.deliver === null ? 'ahf' : 'ah';
    const xs = xOf(a.from === '' ? a.to : a.from);
    const xr = xOf(a.to === '' ? a.from : a.to);
    const ys = a.send === null ? rowsTop - 18 : yOf(a.send);
    const yr = a.deliver === null ? bottom - 6 : yOf(a.deliver);
    const dash = a.deliver === null || a.send === null ? ' stroke-dasharray="6 4"' : '';
    if (xs === xr) {
      // A message to itself: a loop out to the right.
      o.push(`<path class="${cls}" d="M${n(xs)},${n(ys)} C${n(xs + 46)},${n(ys)} ${n(xr + 46)},${n(yr)} ${n(xr + 2)},${n(yr)}" stroke-width="1.6"${dash} marker-end="url(#${marker})"/>`);
    } else {
      // Stop short of the lifeline so the arrowhead touches it.
      const dir = xr > xs ? 1 : -1;
      o.push(`<line class="${cls}" x1="${n(xs)}" y1="${n(ys)}" x2="${n(xr - dir * 2)}" y2="${n(yr)}" stroke-width="1.6"${dash}${a.deliver === null ? '' : ` marker-end="url(#${marker})"`}/>`);
      if (a.deliver === null) o.push(`<circle class="${cls}" cx="${n(xr - dir * 2)}" cy="${n(yr)}" r="3.5" stroke-width="1.5"/>`);
    }
    if (a.send !== null) o.push(`<circle class="${cls === 'fly' ? 'flyt' : cls === 'over' ? 'overt' : 'msgt'}" cx="${n(xs)}" cy="${n(ys)}" r="3"/>`);
    const text = labelOf(a);
    if (text !== '') {
      const right = xr >= xs;
      const lx = a.send === null ? xr + (right ? -10 : 10) : xs + (right ? 10 : -10);
      const ly = a.send === null ? yr - 7 : ys - 7;
      const anchor = a.send === null ? (right ? 'end' : 'start') : right ? 'start' : 'end';
      labels.push(`<text class="${cls === 'fly' ? 'flyt' : cls === 'over' ? 'overt' : 'msgt'} halo" x="${n(lx)}" y="${n(ly)}" text-anchor="${anchor}">${esc(text)}</text>`);
    }
  }
  events.forEach((e, i) => {
    if (e.type !== 'local') return;
    const x = xOf(e.proc);
    o.push(`<circle class="loc" cx="${n(x)}" cy="${n(yOf(i))}" r="4.5"/>`);
    if (e.label !== '') labels.push(`<text class="fg halo" x="${n(x + 10)}" y="${n(yOf(i) + 4)}">${esc(e.label)}</text>`);
  });
  o.push(...labels);
  // Legend.
  let lx = pad;
  const ly = legendTop;
  const item = (draw: string, text: string): void => {
    o.push(draw.replace(/@X/g, n(lx)).replace(/@Y/g, n(ly)));
    o.push(`<text class="dim" x="${n(lx + 34)}" y="${n(ly + 4)}">${esc(text)}</text>`);
    lx += 34 + textW(text) + 16;
  };
  if (kinds.normal) item(`<line class="msg" x1="@X" y1="@Y" x2="${n(lx + 26)}" y2="@Y" stroke-width="1.6" marker-end="url(#ah)"/>`, 'message');
  if (kinds.overtaken) item(`<line class="over" x1="@X" y1="@Y" x2="${n(lx + 26)}" y2="@Y" stroke-width="1.6" marker-end="url(#aho)"/>`, 'overtaken by a later message on its channel');
  if (kinds.flight) item(`<line class="fly" x1="@X" y1="@Y" x2="${n(lx + 23)}" y2="@Y" stroke-width="1.6" stroke-dasharray="6 4"/><circle class="fly" cx="${n(lx + 26.5)}" cy="@Y" r="3.5" stroke-width="1.5"/>`, 'not delivered by the end of the trace');
  if (kinds.local) item(`<circle class="loc" cx="${n(lx + 13)}" cy="@Y" r="4.5"/>`, 'local event');
  o.push('</svg>');
  return o.join('\n') + '\n';
}
