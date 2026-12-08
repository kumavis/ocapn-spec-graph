// Comparison cases for `specgraph compare peer` (not checks). Each case uses the generation it is
// given through its createPeer only, and returns plain data: what the peers emitted (shown as the
// vectors show it), settlements, and the order objects received messages in.
import type * as Unit from '../index.ts';
import { sturdyRef } from '../../locators/index.ts';
import type { Ref } from '../../session/index.ts';
import { TABLES } from './vectors-data.ts';
import { TableRunner, loc, bytes } from './vector-harness.ts';
import { Net, prng, pick } from './net.ts';
import { runExporter } from './exporter-model.ts';
import { runOrdCase, CHOICES } from './ord-net.ts';
import type { Family } from './ord-net.ts';
import { depositsThenWithdrawals, givesThenDial, requestsThenFail } from './nq-scenarios.ts';

export interface CompareCase { name: string; ids: readonly string[]; run(unit: typeof Unit): unknown }

const EXPORTER_IDS = ['PEER-EXP-1', 'PEER-EXP-2', 'PEER-EXP-3', 'PEER-EXP-4', 'PEER-EXP-5', 'PEER-END-1', 'PEER-END-2',
  'PEER-CONN-1', 'PEER-CONN-2', 'PEER-CONN-4', 'PEER-CONN-5', 'PEER-KEY-1', 'PEER-KEY-2', 'PEER-REF-1'] as const;
const ORD_IDS = ['PEER-ORD-1', 'PEER-ORD-2', 'PEER-CONN-1', 'PEER-CONN-2', 'PEER-CONN-4', 'PEER-CONN-6', 'PEER-KEY-1', 'PEER-KEY-2',
  'PEER-TURN-1', 'PEER-REF-1', 'PEER-REF-2', 'PEER-DIAL-1', 'PEER-DIAL-2', 'PEER-DIAL-3', 'PEER-GIVE-1', 'PEER-GIVE-2',
  'PEER-RCV-1', 'PEER-RCV-2', 'PEER-RCV-3', 'PEER-RCV-4', 'PEER-EXP-1', 'PEER-EXP-2', 'PEER-EXP-3', 'PEER-EXP-4'] as const;
const DIAL_IDS = ['PEER-DIAL-1', 'PEER-DIAL-2', 'PEER-DIAL-3', 'PEER-DIAL-4', 'PEER-REF-1', 'PEER-REF-2', 'PEER-REF-3',
  'PEER-CONN-1', 'PEER-CONN-2', 'PEER-CONN-4', 'PEER-KEY-1', 'PEER-API-1'] as const;

/** Random enlivens between two peers of the unit and an unreachable one, with refusals, run to the end. */
function dialCase(unit: typeof Unit, seed: number): unknown {
  const rnd = prng(seed);
  const net = new Net(unit.createPeer);
  const a = net.mk('a');
  const b = net.mk('b');
  for (const s of ['o1', 'o2']) b.register(bytes(s), b.vat.makeObject((args) => [s, ...args]));
  const ps: Ref[] = [];
  const qs: Ref[] = [];
  for (let step = 0; step < 12; step++) {
    const k = pick(rnd, 6);
    if (k <= 2) {
      const p = a.enliven(sturdyRef(loc(pick(rnd, 3) === 0 ? 'z' : 'b'), bytes(['o1', 'o2', 'nope'][pick(rnd, 3)]!)));
      ps.push(p);
      if (pick(rnd, 2) === 0) qs.push(a.vat.send(p, [`m${step}`], { answer: true })!);
    } else if (k === 3) {
      const i = net.DIALS.findIndex((d) => d.peer.designator === 'z');
      if (i >= 0) net.refuse(i, `refused ${step}`);
    } else if (k === 4) {
      const i = net.DIALS.findIndex((d) => d.peer.designator === 'b');
      if (i >= 0) net.connect(i);
    } else {
      const evs = net.events();
      if (evs.length > 0) evs[pick(rnd, evs.length)]!();
    }
  }
  net.go();
  return { out: net.OUT.map((x) => net.show(x)), promises: ps.map((p) => net.st('a', p)), answers: qs.map((q) => net.st('a', q)), dials: net.DIALS.length };
}

export function* cases(seed: number, count: number): Iterable<CompareCase> {
  let n = 0;
  for (const t of TABLES) {
    if (n >= count) return;
    n += 1;
    const ids = [...new Set(t.rows.flatMap((r) => r.ids))];
    yield {
      name: `vectors ${t.name}`, ids,
      run: (unit) => { const r = new TableRunner(t, unit.createPeer); return t.rows.map((row) => ({ row: row.id, ...r.observe(row.id) })); },
    };
  }
  const rnd = prng(seed);
  const families: Family[] = ['a', 'b', 'c'];
  let i = 0;
  while (n < count) {
    const s = Math.floor(rnd() * 2 ** 31);
    const kind = i % 10;
    i += 1;
    n += 1;
    if (kind < 3) {
      yield { name: `exporter ${i} seed ${s}`, ids: EXPORTER_IDS, run: (unit) => runExporter(s, 30, unit.createPeer).shown };
    } else if (kind < 7) {
      const family = families[pick(rnd, 3)]!;
      const choices: readonly string[] = CHOICES[family];
      const choice = choices[pick(rnd, choices.length)]!;
      const c = { family, choice, k: 2 + pick(rnd, 4), answer: pick(rnd, 2) === 0, seed: s, flush: pick(rnd, 4) !== 0 };
      yield {
        name: `ord ${i} ${family} ${choice} k${c.k} ${c.answer ? 'answer' : 'no-answer'} ${c.flush ? 'flush' : 'no-flush'} seed ${s}`, ids: ORD_IDS,
        run: (unit) => { const r = runOrdCase(c, unit.createPeer); return { log: r.log, sessionEnded: r.sessionEnded }; },
      };
    } else {
      yield { name: `dial ${i} seed ${s}`, ids: DIAL_IDS, run: (unit) => dialCase(unit, s) };
    }
  }
}

export function* bench(): Iterable<{ name: string; sizes: readonly number[]; run(unit: typeof Unit, n: number): unknown }> {
  yield { name: 'PEER-NQ-2 deposits then withdrawals', sizes: [12, 96], run: (unit, n) => depositsThenWithdrawals(n, unit.createPeer)() };
  yield { name: 'PEER-NQ-2 gives then dial', sizes: [12, 96], run: (unit, n) => givesThenDial(n, unit.createPeer)() };
  yield { name: 'PEER-NQ-2 requests then dial failed', sizes: [200, 1600], run: (unit, n) => requestsThenFail(n, unit.createPeer)() };
}
