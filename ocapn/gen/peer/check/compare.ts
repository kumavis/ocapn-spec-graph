// Comparison cases for `specgraph compare peer` (written from the spec alone, like the checks).
// Families: every vector row (its script run up to it); generated exporter runs; generated gifter
// runs; generated receiver runs; generated dial, sturdyref and close runs among peers made by mk.
import type * as Unit from '../index.ts';
import { sturdyRef } from '../../locators/index.ts';
import type { Ref } from '../../session/index.ts';
import { SCRIPTS } from './vectors.ts';
import { makeScope, runRow } from './vector-runner.ts';
import { runExporterCase } from './exporter-model.ts';
import { runGifterCase } from './gifter-model.ts';
import { runReceiverCase } from './receiver-model.ts';
import { depositsThenWithdrawals, givesThenDialOpened, requestsThenDialFailed } from './scenarios.ts';
import { Net, Rng, bytes, loc, settled } from './net.ts';

export interface CompareCase { name: string; ids: readonly string[]; run(unit: typeof Unit): unknown; }

const SESSION_IDS = ['PEER-API-1', 'PEER-CONN-1', 'PEER-CONN-2', 'PEER-CONN-4', 'PEER-KEY-1', 'PEER-KEY-2'];
const EXPORTER_IDS = [...SESSION_IDS, 'PEER-REF-1', 'PEER-EXP-1', 'PEER-EXP-2', 'PEER-EXP-3', 'PEER-EXP-4', 'PEER-EXP-5',
  'PEER-END-1', 'PEER-END-2', 'PEER-CONN-5', 'PEER-TURN-1'];
const GIFTER_IDS = [...SESSION_IDS, 'PEER-REF-1', 'PEER-GIVE-1', 'PEER-GIVE-2'];
const RECEIVER_IDS = [...SESSION_IDS, 'PEER-REF-1', 'PEER-RCV-1', 'PEER-RCV-2', 'PEER-RCV-3', 'PEER-RCV-4',
  'PEER-DIAL-1', 'PEER-DIAL-2', 'PEER-DIAL-3', 'PEER-DIAL-4', 'PEER-CONN-3', 'PEER-TURN-1'];
const NETWORK_IDS = [...SESSION_IDS, 'PEER-CONN-3', 'PEER-CONN-5', 'PEER-DIAL-1', 'PEER-DIAL-2', 'PEER-DIAL-3',
  'PEER-DIAL-4', 'PEER-DIAL-5', 'PEER-DIAL-6', 'PEER-REF-1', 'PEER-REF-2', 'PEER-REF-3', 'PEER-END-1', 'PEER-END-2',
  'PEER-CLOSE-1', 'PEER-CLOSE-2', 'PEER-TURN-1'];

function vectorCases(): CompareCase[] {
  const res: CompareCase[] = [];
  for (const s of SCRIPTS) {
    const ids = new Set<string>(SESSION_IDS);
    s.rows.forEach((row, k) => {
      for (const id of row.ids) ids.add(id);
      res.push({
        name: `vector ${row.id}`,
        ids: [...ids].sort(),
        run(unit) {
          const scope = makeScope(unit.createPeer);
          for (let i = 0; i < k; i++) runRow(scope, s.rows[i]!);
          return runRow(scope, row);
        },
      });
    });
  }
  return res;
}

/** Peers a, b, c made by mk; a random mix of enliven, connect, refuse, delivery steps and close. */
function networkRun(seed: number, steps: number, createPeer: typeof Unit.createPeer): unknown {
  const rng = new Rng(seed);
  const net = new Net(createPeer);
  const names = ['a', 'b', 'c'];
  for (const n of names) {
    const p = net.mk(n);
    p.register(bytes('o'), p.vat.makeObject(() => `from ${n}`));
  }
  const held: [string, Ref][] = [];
  for (let i = 0; i < steps; i++) {
    const r = rng.int(10);
    if (r < 3) {
      const from = rng.pick(names);
      const to = rng.pick(['a', 'b', 'c', 'z']);
      held.push([from, net.peer(from).enliven(sturdyRef(loc(to, rng.chance(0.3) ? [['port', String(i)]] : false), bytes(rng.pick(['o', 'p']))))]);
    } else if (r < 5 && net.dials.length > 0) {
      const k = rng.int(net.dials.length);
      if (net.peers.has(net.dials[k]!.peer.designator) && rng.chance(0.8)) net.connect(k); else net.refuse(k, `refused ${i}`);
    } else if (r < 8) {
      const w = net.wires.filter((x) => x.q.length > 0);
      if (w.length > 0) net.deliverOne(rng.pick(w));
    } else if (r < 9) {
      net.turn(rng.pick(names));
    } else if (rng.chance(0.15)) {
      net.peer(rng.pick(names)).close(`closed ${i}`);
    } else if (held.length > 0) {
      const [from, p] = rng.pick(held);
      net.peer(from).vat.send(p, ['hi', BigInt(i)], { answer: rng.chance(0.5) });
    }
  }
  while (net.dials.length > 0) net.refuse(0, 'end');
  net.go();
  return {
    calls: net.calls.map((c) => JSON.stringify(c)),
    settlements: held.map(([from, p]) => `${from} ${settled(net.peer(from), p)}`),
  };
}

export function* cases(seed: number, count: number): Iterable<CompareCase> {
  const rng = new Rng(seed);
  let made = 0;
  for (const c of vectorCases()) {
    if (made >= count) return;
    made += 1;
    yield c;
  }
  const rest = count - made;
  const families: [string, number][] = [['exporter', 0.3], ['gifter', 0.2], ['receiver', 0.25], ['network', 0.25]];
  const quota = families.map(([f, w]) => [f, Math.floor(rest * w)] as const);
  let extra = rest - quota.reduce((s, [, q]) => s + q, 0);
  for (const [family, q0] of quota) {
    const q = q0 + (extra > 0 ? 1 : 0);
    if (extra > 0) extra -= 1;
    for (let i = 0; i < q && made < count; i++) {
      const s = rng.int(2 ** 31);
      made += 1;
      if (family === 'exporter') {
        const steps = 1 + rng.int(40);
        yield { name: `exporter ${i} seed ${s} steps ${steps}`, ids: EXPORTER_IDS, run: (unit) => runExporterCase(s, steps, unit.createPeer).observed };
      } else if (family === 'gifter') {
        const steps = 1 + rng.int(30);
        yield { name: `gifter ${i} seed ${s} steps ${steps}`, ids: GIFTER_IDS, run: (unit) => { const r = runGifterCase(s, steps, unit.createPeer); return { problems: r.problems, trace: r.trace }; } };
      } else if (family === 'receiver') {
        const steps = 1 + rng.int(40);
        yield { name: `receiver ${i} seed ${s} steps ${steps}`, ids: RECEIVER_IDS, run: (unit) => { const r = runReceiverCase(s, steps, unit.createPeer); return { problems: r.problems, trace: r.trace }; } };
      } else {
        const steps = 1 + rng.int(60);
        yield { name: `network ${i} seed ${s} steps ${steps}`, ids: NETWORK_IDS, run: (unit) => networkRun(s, steps, unit.createPeer) };
      }
    }
  }
}

export function bench(): Iterable<{ name: string; sizes: readonly number[]; run(unit: typeof Unit, n: number): unknown }> {
  const one = (f: (c: typeof Unit.createPeer) => (n: number) => { run(): void; verify(): void }) =>
    (unit: typeof Unit, n: number): unknown => { const s = f(unit.createPeer)(n); s.run(); return n; };
  return [
    { name: 'PEER-NQ-2 deposits then withdrawals', sizes: [25, 200], run: one(depositsThenWithdrawals) },
    { name: 'PEER-NQ-2 gives then dial opened', sizes: [25, 200], run: one(givesThenDialOpened) },
    { name: 'PEER-NQ-2 requests then dial failed', sizes: [250, 2000], run: one(requestsThenDialFailed) },
  ];
}
