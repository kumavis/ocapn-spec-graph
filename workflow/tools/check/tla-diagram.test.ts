// Space-time diagrams: reading the history, pairing messages, rendering, and the diagram command.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import test from 'node:test';
import { arrowsOf, historyEvents, renderSpaceTime, type SpaceTimeStep } from '../spacetime.ts';
import { type Fixture } from './fixture.ts';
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
    { type: 'send', proc: 'a', peer: 'b', msg: '1', label: 'x' },
    { type: 'local', proc: 'c', peer: null, msg: null, label: '' },
  ]);
  assert.deepEqual(historyEvents({ $set: [] }), { error: 'the history variable is not a sequence' });
  assert.deepEqual(historyEvents([1]), { error: 'history element 1 is not a record' });
  assert.deepEqual(historyEvents([{ type: 'recv', proc: 'a' }]), { error: 'history element 1 has type "recv", not "send", "deliver" or "local"' });
  assert.deepEqual(historyEvents([{ type: 'send' }]), { error: 'history element 1 has no proc' });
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
