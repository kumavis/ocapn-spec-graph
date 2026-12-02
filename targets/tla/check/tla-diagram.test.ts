// Space-time diagrams: reading the history, pairing messages, rendering, and the diagram command.
import './host.ts';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import test from 'node:test';
import { arrowsOf, historyEvents, outOfOrder, renderSpaceTime, type SpaceTimeStep, wrapText } from '../spacetime.ts';
import { type Fixture } from '../../../workflow/tools/check/fixture.ts';
import { makeTlaFixture } from './tla-fixture.ts';

const send = (proc: string, peer: string, msg: number, label: string): Record<string, unknown> => ({ type: 'send', proc, peer, msg, label });
const deliver = (proc: string, peer: string, msg: number, label: string): Record<string, unknown> => ({ type: 'deliver', proc, peer, msg, label });

/** A history in which m1 is overtaken by m2 on the channel a → b, c does a local step, and m3 is still in flight at the end. */
function steps(): SpaceTimeStep[] {
  const h: unknown[] = [];
  const out: SpaceTimeStep[] = [{ action: null, history: [] }];
  const add = (action: string, ...e: unknown[]): void => {
    h.push(...e);
    out.push({ action, history: [...h] });
  };
  add('Send', send('a', 'b', 1, 'm1'));
  add('Send', send('a', 'b', 2, 'm2'));
  add('Deliver', deliver('b', 'a', 2, 'm2'));
  add('Tick', { type: 'local', proc: 'c', label: 'tick <&>' });
  add('Deliver', deliver('b', 'a', 1, 'm1'));
  add('Send', send('b', 'c', 3, 'm3'));
  return out;
}

test('diagram: history events are read from a sequence of records, with clear errors otherwise', () => {
  assert.deepEqual(historyEvents([send('a', 'b', 1, 'x'), { type: 'local', proc: 'c' }]), [
    { type: 'send', proc: 'a', peer: 'b', msg: '1', label: 'x', flow: null, seq: null, final: false },
    { type: 'local', proc: 'c', peer: null, msg: null, label: '', flow: null, seq: null, final: false },
  ]);
  assert.deepEqual(historyEvents([{ type: 'local', proc: 'c', flow: 'r1', seq: 2, final: true, label: 'use' }]), [
    { type: 'local', proc: 'c', peer: null, msg: null, label: 'use', flow: 'r1', seq: 2, final: true },
  ]);
  assert.deepEqual(historyEvents([{ type: 'send', proc: 'a', label: 'put k on ref-7' }, { type: 'send', proc: 'a', label: 'other' }], ' on (\\S+)$'), [
    { type: 'send', proc: 'a', peer: null, msg: null, label: 'put k on ref-7', flow: 'ref-7', seq: null, final: false },
    { type: 'send', proc: 'a', peer: null, msg: null, label: 'other', flow: null, seq: null, final: false },
  ], 'the flow from the label');
  assert.deepEqual(historyEvents({ $set: [] }), { error: 'the history variable is not a sequence' });
  assert.deepEqual(historyEvents([1]), { error: 'history element 1 is not a record' });
  assert.deepEqual(historyEvents([{ type: 'recv', proc: 'a' }]), { error: 'history element 1 has type "recv", not "send", "deliver" or "local"' });
  assert.deepEqual(historyEvents([{ type: 'send' }]), { error: 'history element 1 has no proc' });
  assert.deepEqual(historyEvents([{ type: 'send', proc: 'a', seq: 'one' }]), { error: 'history element 1 has seq "one", not an integer' });
});

test('diagram: sends pair with deliveries by msg; an arrow overtaken on its channel, one in flight, a delivery without a send', () => {
  const ev = historyEvents([
    send('a', 'b', 1, 'm1'),
    send('a', 'b', 2, 'm2'),
    send('a', 'c', 3, 'm3'),
    deliver('b', 'a', 2, 'm2'),
    deliver('c', 'a', 3, 'm3'),
    deliver('b', 'a', 1, 'm1'),
    send('a', 'b', 4, 'm4'),
    send('a', 'b', 5, 'm5'),
    deliver('b', 'a', 5, 'm5'),
    deliver('b', 'x', 9, 'ghost'),
  ]);
  assert.ok(Array.isArray(ev));
  const arrows = arrowsOf(ev).map((a) => [a.label, a.send, a.deliver, a.from, a.to, a.overtaken]);
  assert.deepEqual(arrows, [
    ['m1', 0, 5, 'a', 'b', true],
    ['m2', 1, 3, 'a', 'b', false],
    ['m3', 2, 4, 'a', 'c', false],
    ['m4', 6, null, 'a', 'b', true],
    ['m5', 7, 8, 'a', 'b', false],
    ['ghost', null, 9, 'x', 'b', false],
  ]);
});

test('diagram: the SVG is self-contained, deterministic, adapts to dark mode, and draws what the history holds', () => {
  const input = { title: 'chan · Props.x — Fifo violated', notes: ['bound: N = 2'], steps: steps(), processes: ['c'] };
  const svg = renderSpaceTime(input);
  assert.equal(typeof svg, 'string');
  if (typeof svg !== 'string') return;
  assert.equal(renderSpaceTime({ ...input, steps: steps() }), svg, 'the same input gives the same bytes');
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="\d+(\.\d)?" height="\d+(\.\d)?" viewBox="0 0 /);
  assert.ok(svg.endsWith('</svg>\n'));
  assert.doesNotMatch(svg, /<script|href="http|@import|xlink:href/, 'nothing external');
  assert.match(svg, /@media \(prefers-color-scheme: dark\)/);
  assert.match(svg, /<title>chan · Props\.x — Fifo violated<\/title>/);
  assert.match(svg, />bound: N = 2</);
  // lifelines in the order given, then by first appearance
  const boxes = [...svg.matchAll(/font-size="13" font-weight="600" text-anchor="middle">([^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(boxes, ['c', 'a', 'b']);
  // m1 overtaken (its own colour), m2 a normal arrow, m3 in flight (dashed, no arrowhead)
  assert.equal([...svg.matchAll(/<line class="over" [^>]*marker-end="url\(#aho\)"/g)].length, 2, 'the overtaken arrow and its legend');
  assert.equal([...svg.matchAll(/<line class="msg" [^>]*marker-end="url\(#ah\)"/g)].length, 2, 'the normal arrow and its legend');
  assert.match(svg, /<line class="fly" [^>]*stroke-dasharray="6 4"\/>/);
  assert.match(svg, />m3 \(in flight\)</);
  assert.match(svg, /<circle class="loc" /);
  assert.match(svg, />tick &lt;&amp;&gt;</, 'labels are escaped');
  // step labels: the state (1-based, as TLC numbers them) and the action that added each event
  for (const l of ['2: Send', '3: Send', '4: Deliver', '5: Tick', '6: Deliver', '7: Send']) assert.ok(svg.includes(`>${l}<`), l);
  assert.match(svg, />overtaken by a later message on its channel</);
  assert.doesNotMatch(svg, /class="f\d|class="ooo|flow /, 'no flow: no flow colours, legend entries or marks');
  assert.doesNotMatch(svg, /NaN|undefined/);
});

test('diagram: every row names its step and action, also when one step adds several events', () => {
  const h = [send('a', 'b', 1, 'm1'), deliver('b', 'a', 1, 'm1'), { type: 'local', proc: 'b', label: 'handle m1' }];
  const svg = renderSpaceTime({ title: 't', notes: [], steps: [{ action: null, history: [] }, { action: 'Send', history: h.slice(0, 1) }, { action: 'Receive', history: h }], processes: [] });
  assert.ok(typeof svg === 'string');
  assert.deepEqual([...svg.matchAll(/font-size="11" text-anchor="end">([^<]+)</g)].map((m) => m[1]), ['2: Send', '3: Receive', '3: Receive']);
});

test('diagram: the title and notes wrap to the width the lifelines need; the canvas does not grow with them', () => {
  const base = { title: 'chan · Props — Fifo violated', steps: steps(), processes: [] };
  const short = renderSpaceTime({ ...base, notes: ['bound: N = 2'] });
  const long = renderSpaceTime({ ...base, notes: [`bound: ${'N = 2 messages, three processes, every interleaving; '.repeat(8)}`] });
  assert.ok(typeof short === 'string' && typeof long === 'string');
  const width = (svg: string): string => /width="([\d.]+)"/.exec(svg)?.[1] ?? '';
  assert.equal(width(long), width(short));
  const noteLines = (svg: string): number => [...svg.matchAll(/<text class="dim" x="20" /g)].length;
  assert.equal(noteLines(short), 1);
  assert.ok(noteLines(long) >= 3, 'the bound takes several lines');
  assert.deepEqual(wrapText('aaa bbb ccc', 50), ['aaa bbb', 'ccc']);
  assert.deepEqual(wrapText('averyveryverylongword x', 20), ['averyveryverylongword', 'x']);
});

test('diagram: an arrow label near its sender moves up or down a little when that keeps it off another arrow', () => {
  // c → a crosses the place right above b's send, where b → c's label would go.
  const h = [send('c', 'a', 1, 'first'), send('b', 'c', 2, 'second'), deliver('a', 'c', 1, 'first'), deliver('c', 'b', 2, 'second')];
  const svg = renderSpaceTime({ title: 't', notes: [], steps: [{ action: null, history: h }], processes: ['a', 'b', 'c'] });
  assert.ok(typeof svg === 'string');
  const y = (label: string): number => Number(new RegExp(`y="([\\d.]+)"[^>]*>${label}<`).exec(svg)?.[1]);
  const row = (k: number): number => Number([...svg.matchAll(/<line class="guide" x1="[\d.]+" y1="([\d.]+)"/g)][k]?.[1]);
  assert.equal(y('first'), row(0) - 7, 'nothing in the way: just above its send');
  assert.equal(y('second'), row(1) - 7 - 12, 'nudged up, off the c → a arrow');
});

/** A history in which a flow's messages take different routes: r2, sent after r1, arrives first at c. */
const relayed = (): Record<string, unknown>[] => [
  send('a', 'b', 1, 'put 1 on ref'),
  send('a', 'b', 9, 'unrelated'),
  deliver('b', 'a', 1, 'put 1 on ref'),
  send('b', 'c', 2, 'put 1 on ref'),
  send('a', 'c', 3, 'put 2 on ref'),
  deliver('c', 'a', 3, 'put 2 on ref'),
  deliver('c', 'b', 2, 'put 1 on ref'),
  deliver('b', 'a', 9, 'unrelated'),
];

test('diagram: flows: deliveries out of a flow\'s order across channels, by first-send order, seq, or final local events', () => {
  const withFlow = relayed().map((r) => (String(r['label']).endsWith(' on ref') ? { ...r, flow: 'ref' } : r));
  let ev = historyEvents(withFlow);
  assert.ok(Array.isArray(ev));
  assert.deepEqual(arrowsOf(ev).map((a) => [a.label, a.flow, a.overtaken]), [
    ['put 1 on ref', 'ref', false],
    ['unrelated', null, false],
    ['put 1 on ref', 'ref', false],
    ['put 2 on ref', 'ref', false],
  ], 'no channel carries both: nothing is overtaken on its channel');
  assert.deepEqual(outOfOrder(ev), [{ flow: 'ref', proc: 'c', early: 5, late: 6 }], 'put 1 (first sent) reaches c after put 2');
  // The same from the labels.
  ev = historyEvents(relayed(), ' on (\\S+)$');
  assert.ok(Array.isArray(ev));
  assert.deepEqual(outOfOrder(ev), [{ flow: 'ref', proc: 'c', early: 5, late: 6 }]);
  // seq decides over first-send order: here put 2 comes first in the flow, so c's order is right.
  const seqd = withFlow.map((r) => (r['flow'] === 'ref' ? { ...r, seq: String(r['label']).includes('put 2') ? 1 : 2 } : r));
  ev = historyEvents(seqd);
  assert.ok(Array.isArray(ev));
  assert.deepEqual(outOfOrder(ev), []);
  // Final local events: where a process has them, they alone are its deliveries of the flow.
  const finals = [
    ...withFlow,
    { type: 'local', proc: 'c', label: 'use 1', flow: 'ref', seq: 0, final: true },
    { type: 'local', proc: 'c', label: 'use 2', flow: 'ref', seq: 1, final: true },
  ];
  ev = historyEvents(finals);
  assert.ok(Array.isArray(ev));
  assert.deepEqual(outOfOrder(ev), [], 'c used them in order, whatever order they arrived in');
  [finals[8], finals[9]] = [finals[9] ?? {}, finals[8] ?? {}];
  ev = historyEvents(finals);
  assert.ok(Array.isArray(ev));
  assert.deepEqual(outOfOrder(ev), [{ flow: 'ref', proc: 'c', early: 8, late: 9 }]);
});

test('diagram: flows: one colour per flow with a legend entry, the rest recedes, out-of-order deliveries marked', () => {
  const input = { title: 't', notes: [], steps: [{ action: null, history: relayed() }], processes: ['a', 'b', 'c'], flowFromLabel: ' on (\\S+)$' };
  const svg = renderSpaceTime(input);
  assert.ok(typeof svg === 'string');
  assert.equal(renderSpaceTime(input), svg, 'deterministic');
  assert.equal([...svg.matchAll(/<line class="f0" [^>]*marker-end="url\(#ahf0\)"/g)].length, 4, 'the flow\'s three arrows and its legend entry');
  assert.match(svg, /\.f0\{stroke:#0072b2;fill:none\}/);
  assert.match(svg, /@media \(prefers-color-scheme: dark\)\{[^}]*\}?.*\.f0\{stroke:#56b4e9\}/s);
  assert.match(svg, />flow ref</);
  assert.match(svg, />message \(no flow\)</);
  assert.equal([...svg.matchAll(/<circle class="ooo" [^>]*r="8"/g)].length, 2, 'both deliveries ringed');
  assert.match(svg, /<path class="ooo" d="M[^"]+"/, 'the bracket between them');
  assert.match(svg, />delivered out of order</);
  assert.match(svg, />delivered out of its flow&#39;s order<|>delivered out of its flow's order</);
  assert.doesNotMatch(svg, /NaN|undefined/);
});

test('diagram: an empty history, a lasso note, and a history that is not a sequence', () => {
  const empty = renderSpaceTime({ title: 't', notes: ['the behaviour then returns to state 1 and repeats'], steps: [{ action: null, history: [] }], processes: [] });
  assert.ok(typeof empty === 'string' && empty.includes('(the history is empty)') && empty.includes('returns to state 1'));
  assert.deepEqual(renderSpaceTime({ title: 't', notes: [], steps: [{ action: null, history: 3 }], processes: [] }), { error: 'the history variable is not a sequence' });
  assert.deepEqual(renderSpaceTime({ title: 't', notes: [], steps: [], processes: [] }), { error: 'the trace has no states' });
});

async function withChan(fn: (f: Fixture) => void | Promise<void>): Promise<void> {
  const f = await makeTlaFixture({}, { noJar: true });
  try {
    await fn(f);
  } finally {
    f.cleanup();
  }
}

/** A trace file as check writes one: states with the action and the variables. */
function traceJson(history: unknown[][]): string {
  return JSON.stringify(history.map((h, i) => ({ action: i === 0 ? null : 'Step', vars: { history: h, x: i } })), null, 2) + '\n';
}

test('diagram command: renders every trace of a unit next to it, or the named ones into --out', async () => {
  await withChan((f) => {
    const h1 = [send('a', 'b', 1, 'm1')];
    f.write('gen/chan/traces/ChanProps.reorder.InOrder.json', traceJson([[], h1, [...h1, deliver('b', 'a', 1, 'm1')]]));
    f.write('gen/chan/traces/ChanProps.Fifo.json', traceJson([[], h1]));
    let r = f.run('diagram', 'chan');
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout, 'wrote gen/chan/traces/ChanProps.Fifo.svg\nwrote gen/chan/traces/ChanProps.reorder.InOrder.svg\n');
    const svg = f.read('gen/chan/traces/ChanProps.reorder.InOrder.svg');
    assert.match(svg, /<title>chan · ChanProps\.reorder — InOrder: counterexample found \(expected: a reachability witness\)<\/title>/, 'the cfg expects this violation');
    assert.match(svg, />bound: N = 2 messages, reordering allowed</, 'the bound from the cfg');
    assert.match(f.read('gen/chan/traces/ChanProps.Fifo.svg'), /<title>chan · ChanProps — Fifo violated<\/title>/);
    // again: the same bytes
    f.run('diagram', 'chan');
    assert.equal(f.read('gen/chan/traces/ChanProps.reorder.InOrder.svg'), svg);
    const out = path.join(f.root, 'out');
    r = f.run('diagram', 'chan', 'gen/chan/traces/ChanProps.Fifo.json', '--out', out);
    assert.equal(r.code, 0);
    assert.deepEqual(fs.readdirSync(out), ['ChanProps.Fifo.svg']);
    const j = JSON.parse(f.run('--json', 'diagram', 'chan', 'gen/chan/traces/ChanProps.Fifo.json', `--out=${path.join(f.root, 'out2')}`).stdout);
    assert.deepEqual(j, { ok: true, written: ['out2/ChanProps.Fifo.svg'], errors: [] });
  });
});

test('diagram command: a trace without the history variable, one that is not a trace, and the node\'s history variable name', async () => {
  await withChan((f) => {
    f.write('gen/chan/traces/A.P.json', JSON.stringify([{ action: null, vars: { x: 1 } }]));
    f.write('gen/chan/traces/B.P.json', '{"not": "a trace"}');
    f.write('gen/chan/traces/C.P.json', '[');
    const r = f.run('diagram', 'chan');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /diagram: gen\/chan\/traces\/A\.P\.json: the trace has no variable 'history' \(the node's diagram: \{ history: <var> \} names the history variable\)/);
    assert.match(r.stderr, /diagram: gen\/chan\/traces\/B\.P\.json is not a trace \(an array of \{ action, vars \}\)/);
    assert.match(r.stderr, /diagram: gen\/chan\/traces\/C\.P\.json: /);
    f.edit('spec/nodes/chan.md', 'checked-only: [CHAN-FIFO-1]', 'checked-only: [CHAN-FIFO-1]\ndiagram: { history: x }');
    f.write('gen/chan/traces/A.P.json', JSON.stringify([{ action: null, vars: { x: [send('p', 'q', 1, 'hello')] } }]));
    const r2 = f.run('diagram', 'chan', 'gen/chan/traces/A.P.json');
    assert.equal(r2.code, 0, r2.stderr);
    assert.match(f.read('gen/chan/traces/A.P.svg'), />hello \(in flight\)</);
  });
});

test('diagram command: the node\'s flowFromLabel puts messages in flows and marks deliveries out of order', async () => {
  await withChan((f) => {
    f.edit('spec/nodes/chan.md', 'checked-only: [CHAN-FIFO-1]', 'checked-only: [CHAN-FIFO-1]\ndiagram: { processes: [a, b], flowFromLabel: "^(m)[0-9]+$" }');
    const h = [send('a', 'b', 1, 'm1'), send('a', 'b', 2, 'm2'), deliver('b', 'a', 2, 'm2'), deliver('b', 'a', 1, 'm1')];
    f.write('gen/chan/traces/ChanProps.reorder.InOrder.json', traceJson([[], h.slice(0, 1), h.slice(0, 2), h.slice(0, 3), h]));
    const r = f.run('diagram', 'chan');
    assert.equal(r.code, 0, r.stderr);
    const svg = f.read('gen/chan/traces/ChanProps.reorder.InOrder.svg');
    assert.match(svg, />flow m</);
    assert.match(svg, />m1 \(overtaken\)</, 'overtaken on its channel: said in the label, the arrow keeps its flow\'s colour');
    assert.match(svg, />delivered out of order</);
  });
});
