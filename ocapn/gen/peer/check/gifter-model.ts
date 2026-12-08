// Generated cases for the Gifter (PEER-GIVE-1, PEER-GIVE-2, PEER-KEY-2): peer `a` holds imports and
// questions of session X (with x, played by hand) and sends values holding them, its own objects
// and plain data to two receivers played by hand, interleaved with other traffic on X. The checker
// derives from the requirements what every emitted give and deposit must be. Not a check file.
import { publicId } from '../../crypto/index.ts';
import { verifyEnvelope, encodeOp } from '../../messages/index.ts';
import type { Op, DescHandoffGive, DescSigEnvelope } from '../../messages/index.ts';
import { isSymbol, isRecord } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { Ref } from '../../session/index.ts';
import type { Value, Session } from '../../session/index.ts';
import {
  Net, Rng, bytes, sym, E, A, ioRec, deliver, toHex, sameBytes, descriptorsIn, isGiveEnvelope, drawn,
  SEED_G, SEED_R, SEED_S,
} from './net.ts';
import type { CreatePeer, RawPeer } from './net.ts';

/** One slot of a value sent to a receiver that must become a give: an import (position on X) or a question. */
type Slot = { readonly kind: 'import'; readonly pos: number } | { readonly kind: 'question'; readonly pos: number };

export interface GifterRun {
  /** Requirement violations found, as text (empty when the run conforms). */
  readonly problems: readonly string[];
  /** Number of gives emitted. */
  readonly gives: number;
  /** Every operation emitted, as `<wire> <hex of its encoding>`, for comparison. */
  readonly trace: readonly string[];
}

function encHex(op: Op): string {
  return toHex(encodeOp(op));
}

export function runGifterCase(seed: number, steps: number, createPeer?: CreatePeer): GifterRun {
  const rng = new Rng(seed);
  const net = new Net(createPeer);
  const a = net.mk('a');
  const problems: string[] = [];
  const imports: Ref[] = [];
  a.register(bytes('keep'), a.vat.makeObject((args) => {
    for (const v of args) if (v instanceof Ref) imports.push(v);
    return true;
  }));
  const x = net.raw('x', SEED_G, 'a');
  const r = net.raw('r', SEED_R, 'a');
  const q = net.raw('q', SEED_S, 'a');
  for (const p of [x, r, q]) p.start();
  const X = x.conn.session;
  const receivers: [RawPeer, Session][] = [];
  for (const p of [r, q]) {
    const s = p.conn.session;
    if (s === undefined) throw new Error('no session');
    receivers.push([p, s]);
  }
  if (X === undefined || X.sessionId === undefined) throw new Error('no session with x');
  const IMPORT_POS = [5, 6, 7];
  x.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false));
  x.send(deliver(A(0), IMPORT_POS.map(ioRec), false, false));
  net.drain();
  if (imports.length !== 3 || imports.some((i) => i.type !== 'import-object')) throw new Error('imports not received');
  const local = a.vat.makeObject(() => 'local');
  const questions: { ref: Ref; pos: number }[] = [];
  // Each send to a receiver: the out index before the call, the wire, and the slots that must become gives.
  const sends: { readonly before: number; readonly wire: RawPeer; readonly slots: readonly Slot[] }[] = [];
  const start = net.out.length;
  for (let i = 0; i < steps; i++) {
    const roll = rng.next();
    if (roll < 0.15) {
      const before = net.out.length;
      const ref = a.vat.send(X.bootstrap(), [sym('make'), BigInt(i)], { answer: true });
      const ops = net.opsOn(x.wire, before);
      const d = ops.find((o) => o.type === 'op:deliver' && o.answerPos !== false);
      if (ref !== undefined && d !== undefined && d.type === 'op:deliver' && d.answerPos !== false) questions.push({ ref, pos: d.answerPos });
    } else if (roll < 0.3) {
      if (rng.chance(0.5)) a.vat.send(rng.pick(imports), ['m', BigInt(i)]);
      else a.vat.send(X.bootstrap(), ['ping', BigInt(i), rng.pick(imports)]);
    } else if (roll < 0.4) {
      net.drain();
    } else {
      const [w, S] = rng.pick(receivers);
      const slots: Slot[] = [];
      const item = (depth: number): Value => {
        const c = rng.int(depth > 0 ? 5 : 6);
        if (c === 0 || c === 1) { const k = rng.int(3); slots.push({ kind: 'import', pos: IMPORT_POS[k]! }); return imports[k]!; }
        if (c === 2 && questions.length > 0) { const qq = rng.pick(questions); slots.push({ kind: 'question', pos: qq.pos }); return qq.ref; }
        if (c === 3) return local;
        if (c === 5) return [item(depth + 1), item(depth + 1)];
        return `s${i}`;
      };
      const args: Value[] = [];
      const n = 1 + rng.int(4);
      for (let j = 0; j < n; j++) args.push(item(0));
      const before = net.out.length;
      a.vat.send(S.bootstrap(), args, rng.chance(0.3) ? { answer: true } : {});
      sends.push({ before, wire: w, slots });
    }
  }
  net.drain();

  // ---- the checker ----
  const startOp = net.opsOn(x.wire)[0];
  if (startOp === undefined || startOp.type !== 'op:start-session') { problems.push('no start on X'); return { problems, gives: 0, trace: [] }; }
  const kT = startOp.sessionPubkey; // K(T).publicKey: the key a presented on X
  const deposits: { idx: number; giftId: string; target: SyrupValue | undefined; ok: boolean }[] = [];
  const carriers: { idx: number; wire: RawPeer; op: Op }[] = [];
  for (let i = start; i < net.out.length; i++) {
    const e = net.out[i]!;
    if (e.item === 'close') continue;
    const op = e.item;
    if (e.wire === x.wire && op.type === 'op:deliver' && op.args.length > 0 && isSymbol(op.args[0]!, 'deposit-gift')) {
      const id = op.args[1];
      deposits.push({
        idx: i, giftId: id instanceof Uint8Array ? toHex(id) : '?', target: op.args[2],
        ok: op.to.type === 'desc:export' && op.to.position === 0 && op.answerPos === false && op.resolveMe === false && op.args.length === 3,
      });
      continue;
    }
    for (const [w] of receivers) {
      if (e.wire === w.wire && op.type === 'op:deliver') carriers.push({ idx: i, wire: w, op });
      if (e.wire === w.wire && op.type === 'op:deliver' && op.args.length > 0 && isSymbol(op.args[0]!, 'deposit-gift')) problems.push('a deposit was sent to a receiver');
    }
  }
  if (carriers.length !== sends.length) problems.push(`expected ${sends.length} sends to receivers, saw ${carriers.length}`);
  let gives = 0;
  const seen = new Set<string>();
  for (let i = 0; i < Math.min(carriers.length, sends.length); i++) {
    const c = carriers[i]!;
    const s = sends[i]!;
    if (c.wire !== s.wire) { problems.push(`send ${i} went to the wrong receiver`); continue; }
    if (c.idx < s.before) problems.push(`send ${i} emitted before it was made`);
    const gs: DescSigEnvelope<DescHandoffGive>[] = [];
    if (c.op.type === 'op:deliver') for (const v of c.op.args) for (const d of descriptorsIn(v)) if (isGiveEnvelope(d)) gs.push(d);
    if (gs.length !== s.slots.length) { problems.push(`send ${i}: ${s.slots.length} references of X, ${gs.length} gives`); continue; }
    const wantTargets = s.slots.map((sl) => `${sl.kind === 'import' ? 'desc:export' : 'desc:answer'} ${sl.pos}`).sort();
    const gotTargets: string[] = [];
    for (const g of gs) {
      gives += 1;
      const f = g.signed;
      const id = toHex(f.giftId);
      if (seen.has(id)) problems.push(`gift id ${id} given twice`);
      seen.add(id);
      if (!sameBytes(f.receiverKey, c.wire.kp.publicKey)) problems.push(`send ${i}: receiverKey is not S.peerPublicKey`);
      if (f.exporterLocation.transport !== x.location.transport || f.exporterLocation.designator !== x.location.designator
        || JSON.stringify(f.exporterLocation.hints) !== JSON.stringify(x.location.hints)) problems.push(`send ${i}: exporterLocation is not T.peerLocation`);
      if (!sameBytes(f.session, X.sessionId)) problems.push(`send ${i}: session is not T.sessionId`);
      if (!sameBytes(f.gifterSide, publicId(kT))) problems.push(`send ${i}: gifterSide is not publicId(K(T).publicKey)`);
      if (!verifyEnvelope(kT, g)) problems.push(`send ${i}: give not signed with K(T)`);
      const ds = deposits.filter((d) => d.giftId === id);
      if (ds.length !== 1) { problems.push(`send ${i}: ${ds.length} deposits of gift ${id}`); continue; }
      const d = ds[0]!;
      if (!d.ok) problems.push(`send ${i}: deposit is not [deposit-gift id ref] to X's bootstrap with no answer`);
      if (d.idx > c.idx) problems.push(`send ${i}: deposit of ${id} after the operation carrying its give`);
      if (d.idx < s.before) problems.push(`send ${i}: deposit of ${id} before the send was made`);
      const t = d.target;
      if (t !== undefined && isRecord(t) && typeof t.label === 'symbol') {
        const p = t.fields[0];
        gotTargets.push(`${Symbol.keyFor(t.label) ?? '?'} ${typeof p === 'bigint' ? Number(p) : '?'}`);
      } else gotTargets.push('?');
    }
    gotTargets.sort();
    if (JSON.stringify(gotTargets) !== JSON.stringify(wantTargets)) problems.push(`send ${i}: deposited ${gotTargets.join(',')} for ${wantTargets.join(',')}`);
  }
  if (deposits.length !== gives) problems.push(`${deposits.length} deposits for ${gives} gives`);
  // PEER-KEY-2: draws are 32 bytes each, three session keys then one gift id per deposit, in deposit order.
  const draws = net.calls.filter((c) => c.kind === 'random');
  if (draws.some((c) => c.kind === 'random' && c.length !== 32)) problems.push('random called with a length other than 32');
  if (draws.length !== 3 + gives) problems.push(`${draws.length} draws for 3 sessions and ${gives} gift ids`);
  deposits.forEach((d, j) => {
    if (d.giftId !== toHex(drawn('a', 4 + j))) problems.push(`deposit ${j} gift id is not draw ${4 + j}`);
  });
  const trace = net.out.slice(start).map((e) => `${e.wire.label} ${e.item === 'close' ? 'close' : encHex(e.item)}`);
  return { problems, gives, trace };
}
