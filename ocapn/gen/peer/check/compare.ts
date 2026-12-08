// Comparison cases for `specgraph compare peer` (not checks). Each case runs one generation of the
// unit through its contract (unit.createPeer) and returns what it emitted and answered, shown as plain
// strings. Families, with `count` spread over them after the vector tables:
//   - every vector table, run as its script (12 cases, always first);
//   - crossed dials (PEER-DIAL-7), flushing on and off;
//   - the PEER-ORD-1 families, flushing on, and family (b2) flushing off (PEER-ORD-2);
//   - random gift-table sequences (Exporter), random dial runs, random Gifter runs, random Receiver runs.
import type * as Unit from '../index.ts';
import { VECTORS } from './vectors.ts';
import { Harness, runCell, bytes, loc, kpOf, deliver, E, A, IO, sym, gift, SEED_G, SEED_R, SEED_M } from './harness.ts';
import { prng, below } from './network.ts';
import { crossedRun } from './crossed.ts';
import { orderRun, FAMILIES } from './order.ts';
import { giftRun } from './gifts.ts';
import { dialRun } from './dials.ts';
import { giverRun, receiverRun } from './handoff.ts';
import { sturdyRef } from '../../locators/index.ts';
import { publicId, keyPairFromSeed } from '../../crypto/index.ts';
import { signEnvelope, descToSyrup } from '../../messages/index.ts';

export interface CompareCase { name: string; ids: readonly string[]; run(unit: typeof Unit): unknown }

const DIAL_IDS = ['PEER-API-1', 'PEER-CONN-1', 'PEER-CONN-2', 'PEER-CONN-3', 'PEER-CONN-4', 'PEER-CONN-5', 'PEER-KEY-1', 'PEER-KEY-2',
  'PEER-DIAL-1', 'PEER-DIAL-2', 'PEER-DIAL-3', 'PEER-DIAL-4', 'PEER-DIAL-5', 'PEER-DIAL-6', 'PEER-REF-1', 'PEER-REF-2', 'PEER-END-1',
  'PEER-END-2', 'PEER-TURN-1'];
const EXPORTER_IDS = ['PEER-API-1', 'PEER-CONN-1', 'PEER-CONN-2', 'PEER-CONN-4', 'PEER-CONN-5', 'PEER-KEY-1', 'PEER-KEY-2', 'PEER-DIAL-1',
  'PEER-DIAL-3', 'PEER-REF-1', 'PEER-REF-2', 'PEER-EXP-1', 'PEER-EXP-2', 'PEER-EXP-3', 'PEER-EXP-4', 'PEER-EXP-5', 'PEER-END-1',
  'PEER-END-2', 'PEER-TURN-1'];
const HANDOFF_IDS = ['PEER-GIVE-1', 'PEER-GIVE-2', 'PEER-RCV-1', 'PEER-RCV-2', 'PEER-RCV-3', 'PEER-RCV-4', 'PEER-EXP-1', 'PEER-EXP-2',
  'PEER-EXP-3', 'PEER-EXP-4'];

function vectorTable(table: string): CompareCase {
  const rows = VECTORS.filter((r) => r.table === table);
  const ids = [...new Set(rows.flatMap((r) => r.ids))];
  return {
    name: `vectors ${table}`,
    ids,
    run(unit) {
      const h = new Harness(unit.createPeer);
      const out: unknown[] = [];
      for (const row of rows) {
        h.OUT = [];
        runCell(h, row.step, false);
        out.push([row.id, h.OUT.map((x) => h.show(x)), h.digest(), row.then === null ? null : runCell(h, row.then, true) === true]);
      }
      return out;
    },
  };
}

export function* cases(seed: number, count: number): Iterable<CompareCase> {
  const tables = [...new Set(VECTORS.map((r) => r.table))];
  let made = 0;
  for (const t of tables) { if (made >= count) return; yield vectorTable(t); made += 1; }
  const r = prng(seed);
  const kinds = ['crossed', 'order', 'order', 'order', 'gifts', 'dials', 'giver', 'receiver'] as const;
  for (let i = 0; made < count; i++, made++) {
    const kind = kinds[i % kinds.length]!;
    const s = 1 + below(r, 1_000_000);
    if (kind === 'crossed') {
      const flush = below(r, 2) === 0;
      yield {
        name: `crossed ${flush ? 'flush' : 'noflush'} seed ${s} #${i}`,
        ids: [...DIAL_IDS, 'PEER-DIAL-7', 'PEER-CONN-6'],
        run: (unit) => crossedRun(unit.createPeer, s, flush, true).summary,
      };
    } else if (kind === 'order') {
      const fam = FAMILIES[below(r, FAMILIES.length)]!;
      const k = 2 + below(r, 3);
      const answer = below(r, 2) === 0;
      const flush = fam === 'b2' && below(r, 4) === 0 ? undefined : true;
      yield {
        name: `order ${fam} k ${k} answer ${String(answer)} flush ${String(flush)} seed ${s} #${i}`,
        ids: [...DIAL_IDS, ...HANDOFF_IDS, 'PEER-CONN-6', 'PEER-ORD-1', 'PEER-ORD-2'],
        run: (unit) => { const o = orderRun(unit.createPeer, fam, s, k, answer, flush, true); return [o.logs, o.transcript]; },
      };
    } else if (kind === 'gifts') {
      yield { name: `gifts seed ${s} #${i}`, ids: EXPORTER_IDS, run: (unit) => giftRun(unit.createPeer, s, 25).transcript };
    } else if (kind === 'dials') {
      yield { name: `dials seed ${s} #${i}`, ids: DIAL_IDS, run: (unit) => dialRun(unit.createPeer, s, 40).transcript };
    } else if (kind === 'giver') {
      yield { name: `giver seed ${s} #${i}`, ids: [...EXPORTER_IDS, 'PEER-GIVE-1', 'PEER-GIVE-2'], run: (unit) => giverRun(unit.createPeer, s, 10).transcript };
    } else {
      yield { name: `receiver seed ${s} #${i}`, ids: [...DIAL_IDS, 'PEER-RCV-1', 'PEER-RCV-2', 'PEER-RCV-3', 'PEER-RCV-4'], run: (unit) => receiverRun(unit.createPeer, s, 30).transcript };
    }
  }
}

/** The workloads of PEER-NQ-2, each built and run at size n. */
export function bench(): Iterable<{ name: string; sizes: readonly number[]; run(unit: typeof Unit, n: number): unknown }> {
  return [
    {
      name: 'n deposits then n withdrawals',
      sizes: [10, 80],
      run(unit, n) {
        const h = new Harness(unit.createPeer, false);
        const a = h.mk('a');
        a.register(bytes('obj'), a.vat.makeObject(() => 'obj'));
        const g = h.raw('g', SEED_G, 'a');
        const rr = h.raw('r', SEED_R, 'a');
        g.start(); rr.start();
        g.send(deliver(E(0), [sym('fetch'), bytes('obj')], false, IO(1)));
        h.go();
        const k = keyPairFromSeed(Uint8Array.from(Array(32).fill(4)));
        for (let i = 0; i < n; i++) g.send(deliver(E(0), [sym('deposit-gift'), bytes(`g${i}`), E(1)], false, false));
        h.go();
        for (let i = 0; i < n; i++) {
          const give = gift(g.kp, { receiverKey: k.publicKey, exporterLocation: loc('a'), session: g.conn.session!.sessionId!, gifterSide: publicId(g.kp.publicKey), giftId: bytes(`g${i}`) });
          const env = signEnvelope(k.privateKey, { type: 'desc:handoff-receive', receivingSession: rr.conn.session!.sessionId!, receivingSide: publicId(rr.kp.publicKey), handoffCount: i, signedGive: give });
          rr.send(deliver(E(0), [sym('withdraw-gift'), descToSyrup(env)], false, IO(i + 1)));
        }
        h.go();
        return h.OUT.length;
      },
    },
    {
      name: 'n gives for one Exporter, then the dial opened',
      sizes: [10, 80],
      run(unit, n) {
        const h = new Harness(unit.createPeer, false);
        const a = h.mk('a');
        a.register(bytes('keep'), a.vat.makeObject(() => true));
        const g = h.raw('g', SEED_G, 'a');
        g.start();
        g.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false));
        h.go();
        for (let i = 0; i < n; i++) {
          const d = gift(g.kp, { receiverKey: kpOf('a', 1).publicKey, exporterLocation: loc('x'), session: Uint8Array.from(Array(32).fill(1)), gifterSide: publicId(g.kp.publicKey), giftId: bytes(`g${i}`) });
          g.send(deliver(A(0), [descToSyrup(d)], false, false));
        }
        h.go();
        h.raw('x', SEED_M, 'a', 0).start();
        h.go();
        return h.OUT.length;
      },
    },
    {
      name: 'n requests on one dial, then the dial failed',
      sizes: [500, 4000],
      run(unit, n) {
        const h = new Harness(unit.createPeer, false);
        const a = h.mk('a');
        for (let i = 0; i < n; i++) a.enliven(sturdyRef(loc('z'), bytes(`s${i}`)));
        h.refuse(0, 'no route');
        return h.DIALLED.length;
      },
    },
  ];
}
