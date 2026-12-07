// Draws a walked counterexample of this directory (traces/*.txt, as trace.py prints it) as a
// space-time diagram, with the renderer of the tla target.
//
//   node diagram.ts traces/wide_pp3_e2e.txt "<title>" > traces/wide_pp3_e2e.svg
//
// One lifeline per vat. Each wire message is an arrow from its send to its receipt (the k-th send
// on a session pairs with the k-th receipt on it: sessions are FIFO). The two application
// messages whose order the guarantee is about, z then w, sent by A on the answer of x, form one
// flow; a message still on the wire when the trace ends is dashed.
import fs from 'node:fs';
import { renderSpaceTime } from '../../../targets/tla/spacetime.ts';

const [file, title] = process.argv.slice(2);
if (file === undefined) throw new Error('usage: node diagram.ts <trace.txt> [title]');
const lines = fs.readFileSync(file, 'utf8').split('\n');

const FLOW = 'A on the answer of x';
const SEQ: Record<string, number> = { z: 1, w: 2 };

/** `<res,A,<q,A,<m,x>>>` and the like: the application message whose answer the reference is. */
function answerOf(s: string): string {
  const m = /<m,(\w+)>/.exec(s);
  return m ? `answer of ${m[1]}` : s;
}
function target(to: string): string {
  const obj = /pos=<obj,(\w+)>/.exec(to);
  return obj ? obj[1]! : answerOf(to);
}
function label(body: string): { label: string; app: string | null } {
  const op = /op=(\w+)/.exec(body)?.[1];
  if (op === 'deliver') {
    const msg = /msg=(\w+)/.exec(body)![1]!;
    return { label: `${msg} → ${target(/to=(\[[^\]]*\])/.exec(body)![1]!)}`, app: msg };
  }
  if (op === 'flush') return { label: `op:flush for ${answerOf(/to=(\S+)/.exec(body)![1]!)}`, app: null };
  if (op === 'confirm') return { label: `flush response for ${answerOf(/to=(\S+)/.exec(body)![1]!)}`, app: null };
  if (op === 'fulfill') {
    return { label: `shorter reference for ${answerOf(/to=(\S+)/.exec(body)![1]!)}: ${target(/val=(\[[^\]]*\])/.exec(body)![1]!)}`, app: null };
  }
  return { label: body, app: null };
}

type Rec = Record<string, unknown>;
const history: Rec[] = [];
const steps: { action: string | null; history: Rec[] }[] = [];
const sent = new Map<string, number>();
const received = new Map<string, number>();
const flowOf = (app: string | null): Rec => (app !== null && app in SEQ ? { flow: FLOW, seq: SEQ[app] } : {});
let action: string | null = null;

let routedW = 0;
for (const line of lines) {
  const head = /^\s*(\d+) (.+)$/.exec(line);
  if (head) {
    // A numbered line opens state n: close the state before it with what it added.
    if (head[1] !== '1') steps.push({ action, history: history.slice() });
    action = head[2] === 'Initial predicate' ? null : head[2]!;
    continue;
  }
  const wire = /^\s+(send|recv) (\w+)->(\w+) \[(.*)\]$/.exec(line);
  if (wire) {
    const [, dir, from, to, body] = wire;
    const chan = `${from}->${to}`;
    const count = dir === 'send' ? sent : received;
    const k = (count.get(chan) ?? 0) + 1;
    count.set(chan, k);
    const l = label(body!);
    history.push(dir === 'send'
      ? { type: 'send', proc: from, peer: to, msg: `${chan}#${k}`, label: l.label, ...flowOf(l.app) }
      : { type: 'deliver', proc: to, peer: from, msg: `${chan}#${k}`, label: l.label, ...flowOf(l.app) });
    continue;
  }
  const local = /^\s+\[(\w+)\] (.+)$/.exec(line);
  if (local) {
    const [, vat, what] = local;
    const run = /^deliver (\w+) to (\w+)$/.exec(what!);
    if (run) history.push({ type: 'local', proc: vat, label: `${run[2]} receives ${run[1]}`, ...flowOf(run[1]!), ...(run[1]! in SEQ ? { final: true } : {}) });
    else if (what === 'op:flush turn') history.push({ type: 'local', proc: vat, label: 'handles op:flush' });
    else if (what === 'flush-confirm turn') history.push({ type: 'local', proc: vat, label: 'handles flush response' });
    else if (what === 'route w') history.push({ type: 'local', proc: vat, label: routedW++ === 0 ? 'w queued at a new promise' : 'w moves along the chain', ...flowOf('w') });
  }
}
steps.push({ action, history: history.slice() });

const svg = renderSpaceTime({
  title: title ?? file,
  notes: [
    'A sends z, then w, on the answer of x. The guarantee (ORD-E2E-1) is that they reach their object in that order.',
    'At the end w has been received by a2 while z is still on the wire (dashed), two hops from a2.',
  ],
  steps,
  processes: ['A', 'B'],
});
if (typeof svg !== 'string') throw new Error(svg.error);
process.stdout.write(svg);
