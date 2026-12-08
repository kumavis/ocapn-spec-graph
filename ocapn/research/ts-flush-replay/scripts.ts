// Replays the hand-built schedules row by row: (a) the two diagrams' runs, (b) the two four-vat
// runs of the replacement rule, (c) the four-vat run of REVIEW.md section 5 under PR #277's rule.
// Usage: node scripts.ts [--trace]
import { build, World, describe } from './sched.ts';
import { bounce, handoff, fourVat } from './scenarios.ts';
import type { Scenario } from './sched.ts';

const TRACE = process.argv.includes('--trace');
const F = Symbol.for('fulfill');
const isMsg = (m: string) => (_W: World, op: any) => op.type === 'op:deliver' && op.args[0] === m;
const isFlush = (_W: World, op: any) => op.type === 'op:flush';
const isFulfill = (_W: World, op: any) => op.type === 'op:deliver' && op.args[0] === F;
const isSym = (s: string) => (_W: World, op: any) => op.type === 'op:deliver' && op.args[0] === Symbol.for(s);
/** A response to a flush the receiving vat sent: an op:deliver to one of its confirmation resolvers. */
const isResponse = (from: string, to: string) => (W: World, op: any) =>
  op.type === 'op:deliver' && op.to.type === 'desc:export' && W.flushes.has(`${to}>${from}:${op.to.position}`);

type Pred = (W: World, op: any) => boolean;
interface Ctx { W: World; sc: Scenario; notes: string[]; row: string }
function recv(c: Ctx, from: string, to: string, pred: Pred, what: string) {
  const q = c.W.chan.get(`${from}>${to}`)!;
  const i = q.findIndex((op) => pred(c.W, op));
  if (i < 0) { c.notes.push(`row ${c.row}: no ${what} on ${from}>${to} (queue: ${q.map(describe).join(' | ') || 'empty'})`); return undefined; }
  let op;
  for (let k = 0; k <= i; k++) { op = q[0]; c.W.do({ k: 'recv', from, to }, c.sc.app); }
  return op;
}
function turn(c: Ctx, vat: string, n = 1) {
  for (let k = 0; k < n; k++) {
    if (c.W.vats.get(vat).turns.length === 0) { c.notes.push(`row ${c.row}: no turn at ${vat}`); return; }
    c.W.do({ k: 'turn', vat }, c.sc.app);
  }
}
const turns = (c: Ctx, vat: string) => { while (c.W.vats.get(vat).turns.length > 0) c.W.do({ k: 'turn', vat }, c.sc.app); };
const app = (c: Ctx, id: string) => c.W.do({ k: 'app', vat: 'A', id }, c.sc.app);
const queue = (c: Ctx, from: string, to: string) => c.W.chan.get(`${from}>${to}`)!;
const has = (c: Ctx, from: string, to: string, pred: Pred) => queue(c, from, to).some((op) => pred(c.W, op));
function expect(c: Ctx, ok: boolean, what: string) { if (!ok) c.notes.push(`row ${c.row}: expected ${what}`); }

type Row = [string, (c: Ctx) => void];
function runScript(title: string, sc: Scenario, opt: { flush: boolean; mode?: 'pr277' }, rows: Row[]) {
  const W = build(sc, { ...opt, trace: TRACE });
  const c: Ctx = { W, sc, notes: [], row: '' };
  const delivAt: string[] = [];
  for (const [id, f] of rows) {
    c.row = id;
    const before = W.wire.length;
    f(c);
    const d = W.delivered.filter((x) => ['z', 'w'].includes(x[1])).map((x) => `${x[1]}@${x[0]}`).join(' ');
    delivAt.push(`${id}:${d}`);
    if (TRACE) { console.log(`-- row ${id}`); for (const l of W.wire.slice(before)) console.log('   ', l); }
  }
  const atScriptEnd = W.delivered.filter((x) => ['z', 'w'].includes(x[1])).map((x) => `${x[1]}@${x[0]}`).join(', ') || 'none';
  const v1 = W.e2eViolation();
  W.quiesce();
  const v2 = W.e2eViolation();
  const problems = W.doneProblems(sc.msgs);
  const order = W.delivered.filter((x) => ['z', 'w'].includes(x[1])).map((x) => `${x[1]}@${x[0]}`).join(', ');
  console.log(`${title} [${opt.flush ? 'flush on' : 'flush off'}${opt.mode ? ', PR #277 rule' : ''}]: ${rows.length} rows; at the script's end delivered ${atScriptEnd}; ` +
    `after quiescence ${order}; ${v1 ?? v2 ? `ORDER LOST: ${v1 ?? v2}` : 'order kept'}; ${W.ops} operations; ${problems.length ? `problems: ${problems.join(', ')}` : 'every message delivered, every flush answered, no session ended'}`);
  for (const n of c.notes) console.log('   note:', n);
  return { lost: !!(v1 ?? v2), notes: c.notes.length };
}

// ---------- (a) the two diagrams ----------
// object-on-holders-own-vat.json: trace steps 2..9 of OrderingProps.bounce.off.witness.E2EFifoBounce.
const bounceRows: Row[] = [
  ['2', (c) => app(c, 'x')],
  ['3', (c) => app(c, 'z')],
  ['4', (c) => { recv(c, 'A', 'B', isMsg('x'), 'x'); }],
  ['5', (c) => { turn(c, 'B'); }],
  ['6', (c) => { recv(c, 'B', 'A', (W, op) => isFulfill(W, op) || isFlush(W, op), 'notification or flush'); }],
  ['7', (c) => { turn(c, 'A'); }],
  ['8', (c) => app(c, 'w')],
  ['9', (c) => { if (c.W.vats.get('A').turns.length) turn(c, 'A'); }],
];
// object-on-third-peer.json: trace steps 2..14 of OrderingProps.handoff.off.witness.E2EFifoHandoff.
const handoffRows: Row[] = [
  ['2', (c) => app(c, 'x')],
  ['3', (c) => app(c, 'z')],
  ['4', (c) => { recv(c, 'A', 'B', isMsg('x'), 'x'); }],
  ['5', (c) => { turn(c, 'B'); }],
  ['6', (c) => { if (has(c, 'B', 'C', isSym('deposit-gift'))) { recv(c, 'B', 'C', isSym('deposit-gift'), 'deposit'); turn(c, 'C'); } }],
  ['7', (c) => { recv(c, 'B', 'A', (W, op) => isFulfill(W, op) || isFlush(W, op), 'notification or flush'); turns(c, 'A'); }],
  ['8', (c) => { if (has(c, 'A', 'C', isSym('withdraw-gift'))) { recv(c, 'A', 'C', isSym('withdraw-gift'), 'withdraw'); turn(c, 'C'); } }],
  ['12', (c) => app(c, 'w')],
  ['13', (c) => { if (has(c, 'A', 'C', isMsg('w'))) recv(c, 'A', 'C', isMsg('w'), 'w'); }],
  ['14', (c) => { if (c.W.vats.get('C').turns.length) turn(c, 'C'); }],
];

// ---------- (b) REPLACEMENT-RUN.md, 20 rows ----------
const run1: Row[] = [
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
    expect(c, !!op && op.args[1].label === Symbol.for('desc:import-promise') && !has(c, 'B', 'C', isSym('deposit-gift')), 'B to pass its own new promise nB (desc:import-promise), no deposit'); }],
  ['11', (c) => { recv(c, 'D', 'C', isMsg('y3'), 'y3'); turn(c, 'C'); }],
  ['12', (c) => { recv(c, 'D', 'C', isFlush, 'flush 3'); turn(c, 'C'); expect(c, has(c, 'C', 'D', isResponse('C', 'D')), 'response 3 on C>D'); }],
  ['13', (c) => { const n = queue(c, 'C', 'D').length; recv(c, 'B', 'C', isMsg('z'), 'z'); expect(c, queue(c, 'C', 'D').length === n && !c.W.delivered.some((d) => d[1] === 'z'), 'z to wait at C'); }],
  ['14', (c) => { recv(c, 'B', 'C', isResponse('B', 'C'), 'response 2'); turn(c, 'C');
    const op = queue(c, 'C', 'B').find((o) => isFulfill(c.W, o));
    expect(c, !!op && op.args[1].label === Symbol.for('desc:import-promise'), 'C to pass its own new promise nC'); }],
  ['15', (c) => { recv(c, 'C', 'D', isResponse('C', 'D'), 'response 3'); turns(c, 'D'); expect(c, has(c, 'D', 'C', isFulfill), '"nC := P4" on D>C'); }],
  ['16', (c) => { recv(c, 'B', 'A', isFulfill, '"nA := nB"'); turn(c, 'A'); expect(c, has(c, 'A', 'B', isMsg('w')), 'w sent on A>B'); }],
  ['17', (c) => { recv(c, 'C', 'B', isFulfill, '"nB := nC"'); turn(c, 'B'); expect(c, !has(c, 'B', 'A', isFlush), 'no flush to A'); }],
  ['18', (c) => { recv(c, 'A', 'B', isMsg('w'), 'w'); expect(c, has(c, 'B', 'C', isMsg('w')), 'w forwarded on B>C'); }],
  ['19', (c) => { recv(c, 'D', 'C', isFulfill, '"nC := P4"'); turns(c, 'C'); expect(c, c.W.delivered.some((d) => d[1] === 'z'), 'c2 to receive z'); }],
  ['20', (c) => { recv(c, 'B', 'C', isMsg('w'), 'w'); turns(c, 'C'); expect(c, c.W.delivered.some((d) => d[1] === 'w'), 'c2 to receive w'); }],
];

// ---------- (b) REPLACEMENT-RUN-2.md, 22 rows (third-party handoff through the peer transcription) ----------
const run2: Row[] = [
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
    expect(c, queue(c, 'B', 'A').some((o) => isFulfill(c.W, o) && o.args[1].label === Symbol.for('desc:sig-envelope')), 'a handoff give to A on B>A'); }],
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
    expect(c, !!op && op.args[1].label === Symbol.for('desc:import-object'), 'C to pass c2, an object it hosts'); }],
  ['22', (c) => { recv(c, 'C', 'B', isFulfill, '"nB := c2"'); turn(c, 'B'); }],
];

// ---------- (c) REVIEW.md section 5, 22 rows (PR #277's rule; and the same rows under the project's rule) ----------
const review5: Row[] = [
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

const results: Record<string, { lost: boolean; notes: number }> = {};
results.bounceOff = runScript('(a) object-on-holders-own-vat', bounce, { flush: false }, bounceRows);
results.bounceOn = runScript('(a) object-on-holders-own-vat', bounce, { flush: true }, bounceRows);
results.handoffOff = runScript('(a) object-on-third-peer', handoff, { flush: false }, handoffRows);
results.handoffOn = runScript('(a) object-on-third-peer', handoff, { flush: true }, handoffRows);
results.run1 = runScript('(b) REPLACEMENT-RUN.md', fourVat, { flush: true }, run1);
results.run2 = runScript('(b) REPLACEMENT-RUN-2.md', fourVat, { flush: true }, run2);
results.run1pr = runScript('(c) REPLACEMENT-RUN.md rows', fourVat, { flush: true, mode: 'pr277' }, run1);
results.run2pr = runScript('(c) REPLACEMENT-RUN-2.md rows', fourVat, { flush: true, mode: 'pr277' }, run2);
results.r5pr = runScript('(c) REVIEW.md section 5', fourVat, { flush: true, mode: 'pr277' }, review5);
results.r5 = runScript('(c) REVIEW.md section 5 rows', fourVat, { flush: true }, review5);
results.r5off = runScript('(c) REVIEW.md section 5 rows', fourVat, { flush: false }, review5);
