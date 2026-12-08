// Hand-built schedules of the old protocol's failure modes, as row scripts over the scheduler:
//   (a) the two diagrams (research/diagrams/object-on-holders-own-vat.json, object-on-third-peer.json),
//       whose rows follow trace steps of OrderingProps.bounce / handoff .off.witness.E2EFifo*;
//   (b) research/pr277-four-party/REPLACEMENT-RUN.md (20 rows) and REPLACEMENT-RUN-2.md (22 rows);
//   (c) research/pr277-four-party/REVIEW.md section 5 (22 rows, PR #277's rule loses the order);
//   (d) the first violating schedules research/ts-flush-replay/sample.log found for PR #277's rule
//       in pingpong3 and the four-vat scenario (transcription, control mode).
// A row names the operation it receives by what it is (the workload message, a flush, a
// confirmation...), not by queue position; a row whose operation is not queued is recorded as a
// note and skipped, and the schedule ends by running every vat to quiescence in a fixed order.
import { build, World, describe, parseSchedule, stepLabel } from './sched.ts';
import type { Scenario, Options, Step } from './sched.ts';
import { symbol } from '../gen/syrup/index.ts';

const F = symbol('fulfill');
type Pred = (W: World, op: any) => boolean;
const isMsg = (m: string): Pred => (_W, op) => op.type === 'op:deliver' && op.args[0] === m;
const isFlush: Pred = (_W, op) => op.type === 'op:flush';
const isFulfill: Pred = (_W, op) => op.type === 'op:deliver' && op.args[0] === F;
const isSym = (s: string): Pred => (_W, op) => op.type === 'op:deliver' && op.args[0] === symbol(s);
/** A confirmation of a flush the receiving vat sent: an op:deliver to one of its confirmation resolvers. */
const isResponse = (from: string, to: string): Pred => (W, op) =>
  op.type === 'op:deliver' && op.to.type === 'desc:export' && W.flushes.has(`${to}>${from}:${op.to.position}`);

interface Ctx { W: World; sc: Scenario; notes: string[]; row: string; steps: Step[] }
const doStep = (c: Ctx, s: Step) => { c.W.do(s, c.sc.app); c.steps.push(s); };
function recv(c: Ctx, from: string, to: string, pred: Pred, what: string) {
  const q = c.W.chan.get(`${from}>${to}`)!;
  const i = q.findIndex((op) => pred(c.W, op));
  if (i < 0) { c.notes.push(`row ${c.row}: no ${what} on ${from}>${to} (queue: ${q.map(describe).join(' | ') || 'empty'})`); return; }
  for (let k = 0; k <= i; k++) doStep(c, { k: 'recv', from, to });
}
function turn(c: Ctx, vat: string, n = 1) {
  for (let k = 0; k < n; k++) {
    if (c.W.vats.get(vat)!.turns.length === 0) { c.notes.push(`row ${c.row}: no turn at ${vat}`); return; }
    doStep(c, { k: 'turn', vat });
  }
}
const turns = (c: Ctx, vat: string) => { while (c.W.vats.get(vat)!.turns.length > 0) doStep(c, { k: 'turn', vat }); };
const app = (c: Ctx, id: string) => doStep(c, { k: 'app', vat: 'A', id });
const queue = (c: Ctx, from: string, to: string) => c.W.chan.get(`${from}>${to}`)!;
const has = (c: Ctx, from: string, to: string, pred: Pred) => queue(c, from, to).some((op) => pred(c.W, op));
function expect(c: Ctx, ok: boolean, what: string) { if (!ok) c.notes.push(`row ${c.row}: expected ${what}`); }

export type Row = [string, (c: Ctx) => void];
export interface ScriptResult {
  title: string; flush: boolean; mode?: string;
  /** z and w (the reference under test's messages) as delivered: `z@c2` ... */
  atEnd: string[]; afterQuiescence: string[];
  lost: string | undefined; notes: string[]; problems: string[]; ops: number; steps: Step[];
}
const zw = (W: World, msgs = ['z', 'w']) => W.delivered.filter((x) => msgs.includes(x[1])).map((x) => `${x[1]}@${x[0]}`);

export function runRows(title: string, sc: Scenario, opt: Options, rows: Row[]): ScriptResult {
  const W = build(sc, opt);
  const c: Ctx = { W, sc, notes: [], row: '', steps: [] };
  for (const [id, f] of rows) { c.row = id; f(c); }
  const atEnd = zw(W);
  const v1 = W.e2eViolation();
  W.quiesce();
  const v2 = W.e2eViolation();
  const r: ScriptResult = { title, flush: opt.flush === true, atEnd, afterQuiescence: zw(W), lost: v1 ?? v2, notes: c.notes, problems: W.doneProblems(sc.msgs), ops: W.ops, steps: c.steps };
  if (opt.mode) r.mode = opt.mode;
  return r;
}

/** Replays a schedule (`app A:x; recv A>B; turn B; ...`). strict: every step must be enabled; otherwise a step that is not is skipped and noted. */
export function runSchedule(title: string, sc: Scenario, opt: Options, schedule: string, strict: boolean): ScriptResult {
  const W = build(sc, opt);
  const notes: string[] = [], steps: Step[] = [];
  parseSchedule(schedule).forEach((s, i) => {
    const ok = s.k === 'recv' ? W.chan.get(`${s.from}>${s.to}`)!.length > 0 : s.k === 'turn' ? W.vats.get(s.vat)!.turns.length > 0 : !W.appDone.has(s.id);
    if (!ok) {
      if (strict) throw new Error(`${title}: step ${i + 1} (${stepLabel(s)}) is not enabled`);
      notes.push(`step ${i + 1} (${stepLabel(s)}) not enabled, skipped`);
      return;
    }
    W.do(s, sc.app); steps.push(s);
  });
  const atEnd = zw(W);
  const v1 = W.e2eViolation();
  W.quiesce(sc.app);
  for (const a of sc.app) if (!W.appDone.has(a.id) && a.pre(W)) { W.do({ k: 'app', vat: a.vat, id: a.id }, sc.app); W.quiesce(sc.app); }
  const v2 = W.e2eViolation();
  const r: ScriptResult = { title, flush: opt.flush === true, atEnd, afterQuiescence: zw(W), lost: v1 ?? v2, notes, problems: W.doneProblems(sc.msgs), ops: W.ops, steps };
  if (opt.mode) r.mode = opt.mode;
  return r;
}

// ---------- (a) the two diagrams ----------
/** object-on-holders-own-vat.json: trace steps 2..9 of OrderingProps.bounce.off.witness.E2EFifoBounce. */
export const bounceRows: Row[] = [
  ['2', (c) => app(c, 'x')],
  ['3', (c) => app(c, 'z')],
  ['4', (c) => { recv(c, 'A', 'B', isMsg('x'), 'x'); }],
  ['5', (c) => { turn(c, 'B'); }],
  ['6', (c) => { recv(c, 'B', 'A', (W, op) => isFulfill(W, op) || isFlush(W, op), 'notification or flush'); }],
  ['7', (c) => { turn(c, 'A'); }],
  ['8', (c) => app(c, 'w')],
  ['9', (c) => { if (c.W.vats.get('A')!.turns.length) turn(c, 'A'); }],
];
/** object-on-third-peer.json: trace steps 2..14 of OrderingProps.handoff.off.witness.E2EFifoHandoff. */
export const handoffRows: Row[] = [
  ['2', (c) => app(c, 'x')],
  ['3', (c) => app(c, 'z')],
  ['4', (c) => { recv(c, 'A', 'B', isMsg('x'), 'x'); }],
  ['5', (c) => { turn(c, 'B'); }],
  ['6', (c) => { if (has(c, 'B', 'C', isSym('deposit-gift'))) { recv(c, 'B', 'C', isSym('deposit-gift'), 'deposit'); turn(c, 'C'); } }],
  ['7', (c) => { recv(c, 'B', 'A', (W, op) => isFulfill(W, op) || isFlush(W, op), 'notification or flush'); turns(c, 'A'); }],
  ['8', (c) => { if (has(c, 'A', 'C', isSym('withdraw-gift'))) { recv(c, 'A', 'C', isSym('withdraw-gift'), 'withdraw'); turn(c, 'C'); } }],
  ['12', (c) => app(c, 'w')],
  ['13', (c) => { if (has(c, 'A', 'C', isMsg('w'))) recv(c, 'A', 'C', isMsg('w'), 'w'); }],
  ['14', (c) => { if (c.W.vats.get('C')!.turns.length) turn(c, 'C'); }],
];

// ---------- (b) REPLACEMENT-RUN.md, 20 rows ----------
export const run1: Row[] = [
  ['1', (c) => app(c, 'x')],
  ['2', (c) => { recv(c, 'A', 'B', isMsg('x'), 'x'); turn(c, 'B'); expect(c, has(c, 'B', 'C', isMsg('y1')) && has(c, 'B', 'A', isFlush), 'y1 on B>C and flush 1 on B>A'); }],
  ['3', (c) => { recv(c, 'B', 'C', isMsg('y1'), 'y1'); turn(c, 'C'); expect(c, has(c, 'C', 'D', isMsg('y2')) && has(c, 'C', 'B', isFlush), 'y2 on C>D and flush 2 on C>B'); }],
  ['4', (c) => app(c, 'z')],
  ['5', (c) => { recv(c, 'B', 'A', isFlush, 'flush 1'); turn(c, 'A'); expect(c, has(c, 'A', 'B', isResponse('A', 'B')), 'response 1 on A>B'); }],
  ['6', (c) => { const n = queue(c, 'A', 'B').length; app(c, 'w'); expect(c, queue(c, 'A', 'B').length === n, 'w to wait at A'); }],
  ['7', (c) => { recv(c, 'C', 'D', isMsg('y2'), 'y2'); turn(c, 'D'); expect(c, has(c, 'D', 'C', isMsg('y3')) && has(c, 'D', 'C', isFlush), 'y3 and flush 3 on D>C'); }],
  ['8', (c) => { recv(c, 'A', 'B', isMsg('z'), 'z'); expect(c, has(c, 'B', 'C', isMsg('z')), 'z forwarded on B>C'); }],
  ['9', (c) => { recv(c, 'C', 'B', isFlush, 'flush 2'); turn(c, 'B'); expect(c, has(c, 'B', 'C', isResponse('B', 'C')), 'response 2 on B>C'); }],
  ['10', (c) => { recv(c, 'A', 'B', isResponse('A', 'B'), 'response 1'); turn(c, 'B');
    const op = queue(c, 'B', 'A').find((o) => isFulfill(c.W, o));
    expect(c, !!op && op.args[1].label === symbol('desc:import-promise') && !has(c, 'B', 'C', isSym('deposit-gift')), 'B to pass its own new promise nB (desc:import-promise), no deposit'); }],
  ['11', (c) => { recv(c, 'D', 'C', isMsg('y3'), 'y3'); turn(c, 'C'); }],
  ['12', (c) => { recv(c, 'D', 'C', isFlush, 'flush 3'); turn(c, 'C'); expect(c, has(c, 'C', 'D', isResponse('C', 'D')), 'response 3 on C>D'); }],
  ['13', (c) => { const n = queue(c, 'C', 'D').length; recv(c, 'B', 'C', isMsg('z'), 'z'); expect(c, queue(c, 'C', 'D').length === n && !c.W.delivered.some((d) => d[1] === 'z'), 'z to wait at C'); }],
  ['14', (c) => { recv(c, 'B', 'C', isResponse('B', 'C'), 'response 2'); turn(c, 'C');
    const op = queue(c, 'C', 'B').find((o) => isFulfill(c.W, o));
    expect(c, !!op && op.args[1].label === symbol('desc:import-promise'), 'C to pass its own new promise nC'); }],
  ['15', (c) => { recv(c, 'C', 'D', isResponse('C', 'D'), 'response 3'); turns(c, 'D'); expect(c, has(c, 'D', 'C', isFulfill), '"nC := P4" on D>C'); }],
  ['16', (c) => { recv(c, 'B', 'A', isFulfill, '"nA := nB"'); turn(c, 'A'); expect(c, has(c, 'A', 'B', isMsg('w')), 'w sent on A>B'); }],
  ['17', (c) => { recv(c, 'C', 'B', isFulfill, '"nB := nC"'); turn(c, 'B'); expect(c, !has(c, 'B', 'A', isFlush), 'no flush to A'); }],
  ['18', (c) => { recv(c, 'A', 'B', isMsg('w'), 'w'); expect(c, has(c, 'B', 'C', isMsg('w')), 'w forwarded on B>C'); }],
  ['19', (c) => { recv(c, 'D', 'C', isFulfill, '"nC := P4"'); turns(c, 'C'); expect(c, c.W.delivered.some((d) => d[1] === 'z'), 'c2 to receive z'); }],
  ['20', (c) => { recv(c, 'B', 'C', isMsg('w'), 'w'); turns(c, 'C'); expect(c, c.W.delivered.some((d) => d[1] === 'w'), 'c2 to receive w'); }],
];

// ---------- (b) REPLACEMENT-RUN-2.md, 22 rows (row 18 is a note in the run, not an action) ----------
export const run2: Row[] = [
  ['1', (c) => app(c, 'x')],
  ['2', (c) => { recv(c, 'A', 'B', isMsg('x'), 'x'); turn(c, 'B'); }],
  ['3', (c) => { recv(c, 'B', 'C', isMsg('y1'), 'y1'); turn(c, 'C'); }],
  ['4', (c) => app(c, 'z')],
  ['5', (c) => { recv(c, 'B', 'A', isFlush, 'flush 1'); turn(c, 'A'); }],
  ['6', (c) => app(c, 'w')],
  ['7', (c) => { recv(c, 'C', 'D', isMsg('y2'), 'y2'); turn(c, 'D'); }],
  ['8', (c) => { recv(c, 'A', 'B', isMsg('z'), 'z'); }],
  ['9', (c) => { recv(c, 'A', 'B', isResponse('A', 'B'), 'response 1'); turn(c, 'B');
    const q = queue(c, 'B', 'C'); const iz = q.findIndex((o) => isMsg('z')(c.W, o)); const id = q.findIndex((o) => isSym('deposit-gift')(c.W, o));
    expect(c, iz >= 0 && id > iz, 'the deposit of P2 behind z on B>C');
    expect(c, queue(c, 'B', 'A').some((o) => isFulfill(c.W, o) && o.args[1].label === symbol('desc:sig-envelope')), 'a handoff give to A on B>A'); }],
  ['10', (c) => { recv(c, 'D', 'C', isMsg('y3'), 'y3'); turn(c, 'C'); }],
  ['11', (c) => { recv(c, 'D', 'C', isFlush, 'flush 3'); turn(c, 'C'); }],
  ['12', (c) => { recv(c, 'B', 'A', isFulfill, 'the give'); turns(c, 'A');
    const q = queue(c, 'A', 'C'); const iw = q.findIndex((o) => isSym('withdraw-gift')(c.W, o)); const iw2 = q.findIndex((o) => isMsg('w')(c.W, o));
    expect(c, iw >= 0 && iw2 > iw, 'withdraw then w on A>C'); }],
  ['13', (c) => { recv(c, 'A', 'C', isSym('withdraw-gift'), 'withdraw'); turn(c, 'C'); }],
  ['14', (c) => { recv(c, 'A', 'C', isMsg('w'), 'w'); expect(c, !c.W.delivered.some((d) => d[1] === 'w'), 'w to wait'); }],
  ['15', (c) => { const n = queue(c, 'C', 'D').length; recv(c, 'B', 'C', isMsg('z'), 'z'); expect(c, queue(c, 'C', 'D').length === n, 'z to wait at nC'); }],
  ['16', (c) => { recv(c, 'B', 'C', isSym('deposit-gift'), 'deposit'); turns(c, 'C'); expect(c, !c.W.delivered.some((d) => d[1] === 'w' || d[1] === 'z'), 'z and w to wait at nC'); }],
  ['17', (c) => { recv(c, 'C', 'D', isResponse('C', 'D'), 'response 3'); turns(c, 'D'); }],
  ['19', (c) => { recv(c, 'D', 'C', isFulfill, '"nC := P4"'); turns(c, 'C'); }],
  ['20', (c) => { recv(c, 'C', 'B', isFlush, 'flush 2'); turn(c, 'B'); }],
  ['21', (c) => { recv(c, 'B', 'C', isResponse('B', 'C'), 'response 2'); turn(c, 'C');
    const op = queue(c, 'C', 'B').find((o) => isFulfill(c.W, o));
    expect(c, !!op && op.args[1].label === symbol('desc:import-object'), 'C to pass c2, an object it hosts'); }],
  ['22', (c) => { recv(c, 'C', 'B', isFulfill, '"nB := c2"'); turn(c, 'B'); }],
];

// ---------- (c) REVIEW.md section 5, 22 rows ----------
export const review5: Row[] = [
  ['1', (c) => app(c, 'x')],
  ['2', (c) => { recv(c, 'A', 'B', isMsg('x'), 'x'); turn(c, 'B'); }],
  ['3', (c) => { recv(c, 'B', 'C', isMsg('y1'), 'y1'); turn(c, 'C'); }],
  ['4', (c) => app(c, 'z')],
  ['5', (c) => { recv(c, 'B', 'A', isFlush, 'flush1'); turn(c, 'A'); }],
  ['6', (c) => app(c, 'w')],
  ['7', (c) => { recv(c, 'C', 'D', isMsg('y2'), 'y2'); turn(c, 'D'); }],
  ['8', (c) => { recv(c, 'A', 'B', isMsg('z'), 'z'); }],
  ['9', (c) => { recv(c, 'C', 'B', isFlush, 'flush2'); turn(c, 'B'); }],
  ['10', (c) => { recv(c, 'A', 'B', isResponse('A', 'B'), 'confirm1'); turn(c, 'B'); }],
  ['11', (c) => { recv(c, 'D', 'C', isMsg('y3'), 'y3'); turn(c, 'C'); }],
  ['12', (c) => { recv(c, 'D', 'C', isFlush, 'flush3'); turn(c, 'C'); }],
  ['13', (c) => { recv(c, 'B', 'C', isMsg('z'), 'z_P2'); }],
  ['14', (c) => { recv(c, 'B', 'C', isResponse('B', 'C'), 'confirm2'); turn(c, 'C'); }],
  ['15', (c) => { recv(c, 'C', 'D', isResponse('C', 'D'), 'confirm3'); turns(c, 'D'); }],
  ['16', (c) => { recv(c, 'B', 'A', isFulfill, 'fulfill_nrA1'); turns(c, 'A'); }],
  ['17', (c) => { if (has(c, 'B', 'C', isSym('deposit-gift'))) recv(c, 'B', 'C', isSym('deposit-gift'), 'deposit_g1'); turns(c, 'C');
    if (has(c, 'A', 'C', isSym('withdraw-gift'))) recv(c, 'A', 'C', isSym('withdraw-gift'), 'withdraw1'); turns(c, 'C'); }],
  ['18', (c) => { recv(c, 'D', 'C', isFulfill, 'fulfill_nrC3'); turns(c, 'C'); }],
  ['20', (c) => { if (has(c, 'A', 'C', isMsg('w'))) { recv(c, 'A', 'C', isMsg('w'), 'w_P2'); turns(c, 'C'); } }],
  ['21', (c) => { if (has(c, 'C', 'D', isMsg('z'))) recv(c, 'C', 'D', isMsg('z'), 'z_P3'); turns(c, 'D'); }],
  ['22', (c) => { if (has(c, 'D', 'C', isMsg('z'))) { recv(c, 'D', 'C', isMsg('z'), 'z_P4'); turns(c, 'C'); } }],
];

// ---------- (d) research/ts-flush-replay/sample.log: first violations of PR #277's rule ----------
export const samplePingpong3Pr277 = 'app A:x; recv A>B; turn B; recv B>A; turn A; recv A>B; turn B; recv B>A; app A:z; turn A; recv B>A; recv B>A; turn A; app A:w; recv B>A; recv A>B; recv A>B; recv A>B; turn B; recv B>A; recv B>A; recv B>A; turn A; recv A>B; recv A>B; turn B; recv A>B; turn B; recv A>B; recv B>A; turn A; recv B>A; recv A>B; recv A>B; recv B>A; recv A>B; turn A; recv B>A; turn A';
export const sampleFourVatPr277 = 'app A:x; app A:z; app A:w; recv A>B; turn B; recv B>C; turn C; recv B>A; recv C>D; recv C>B; turn D; turn A; recv D>C; recv B>A; recv C>B; turn C; recv C>D; recv A>B; turn D; turn B; recv A>B; recv C>D; recv D>C; recv A>B; turn C; recv A>B; recv C>D; turn D; recv B>C; recv C>D; turn B; recv C>D; recv B>C; recv B>A; turn A; turn C; recv D>C; recv D>C; recv B>C; recv A>C; turn A; recv C>B; recv C>D; recv B>A; turn C; turn C; recv C>B; recv B>C; turn B; recv D>C; turn D; turn B; recv B>C; recv D>C; turn C';
