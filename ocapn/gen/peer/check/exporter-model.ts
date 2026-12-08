// Helper, not a check: a reference model of the Exporter's gift table (PEER-EXP-1 to PEER-EXP-5,
// PEER-END-1, PEER-END-2), and a driver that plays gifters and receivers by hand against a peer
// of this unit and compares every answer with the model's.
import { publicId } from '../../crypto/index.ts';
import type { KeyPair } from '../../crypto/index.ts';
import { signEnvelope, descToSyrup } from '../../messages/index.ts';
import type { DescHandoffGive, DescHandoffReceive } from '../../messages/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { Net, prng, pick, seedOf } from './net.ts';
import type { createPeer } from '../index.ts';
import { loc, bytes, deliver, E, IO, sym, hex, CLOSE } from './vector-harness.ts';

export type Outcome = string; // 'void' | 'gift <obj>' | 'broken <text>' | 'pending'

interface Waiting { x: number; i: number; k: number; key: string; seq: number }
/** The model: gifts held and withdrawals waiting, keyed by (gifter session, gift id). */
export class ExporterModel {
  readonly gifts = new Map<string, string>();
  readonly waiting = new Map<string, Waiting>();
  readonly used = new Map<number, Set<number>>();
  readonly ended = new Set<number>();
  readonly outcomes = new Map<string, Outcome>();
  seq = 0;
  key(j: number, id: string): string { return `${j}/${id}`; }
  set(i: number, k: number, o: Outcome): void { this.outcomes.set(`${i}:${k}`, o); }

  deposit(j: number, k: number, args: 'ok' | 'bad', id: string, obj: string): void {
    if (args === 'bad') { this.set(j, k, 'broken bad deposit-gift arguments'); return; }
    const key = this.key(j, id);
    if (this.gifts.has(key)) { this.set(j, k, 'broken gift id in use'); return; }
    const w = this.waiting.get(key);
    if (w !== undefined) { this.waiting.delete(key); this.set(w.i, w.k, `gift ${obj}`); }
    else this.gifts.set(key, obj);
    this.set(j, k, 'void');
  }
  /** `fault` is the first failing check, or '' for none; the model checks the rest itself. */
  withdraw(i: number, k: number, fault: string, gifter: number, id: string, count: number): void {
    if (fault !== '') { this.set(i, k, `broken ${fault}`); return; }
    if (gifter < 0 || this.ended.has(gifter)) { this.set(i, k, 'broken unknown gifter session'); return; }
    // wrong gifter side / bad give signature are faults given above; then:
    const used = this.used.get(i) ?? new Set<number>();
    if (used.has(count)) { this.set(i, k, 'broken handoff count reused'); return; }
    const key = this.key(gifter, id);
    if (this.waiting.has(key)) { this.set(i, k, 'broken gift already claimed'); return; }
    used.add(count);
    this.used.set(i, used);
    const g = this.gifts.get(key);
    if (g !== undefined) { this.gifts.delete(key); this.set(i, k, `gift ${g}`); return; }
    this.waiting.set(key, { x: i, i, k, key, seq: this.seq++ });
    this.set(i, k, 'pending');
  }
  end(x: number): void {
    this.ended.add(x);
    for (const key of [...this.gifts.keys()]) if (key.startsWith(`${x}/`)) this.gifts.delete(key);
    const rest: Waiting[] = [];
    for (const [key, w] of [...this.waiting]) {
      if (w.x === x) { this.waiting.delete(key); continue; } // dropped, left pending
      if (key.startsWith(`${x}/`)) { this.waiting.delete(key); rest.push(w); }
    }
    rest.sort((p, q) => p.seq - q.seq);
    for (const w of rest) this.set(w.i, w.k, 'broken gifter session ended');
    this.used.delete(x);
  }
}

/** The checks of PEER-EXP-3 after the argument check, in order, as fault names. */
export const WITHDRAW_FAULTS = [
  'wrong receiving session', 'wrong receiving side', 'bad handoff-receive signature',
  'unknown gifter session', 'wrong gifter side', 'bad handoff-give signature',
] as const;

export interface ExporterRun { mismatches: string[]; ops: number; trace: string[]; outcomes: string[]; shown: string[] }

/**
 * Plays `steps` random deposits, withdrawals (valid or with faults, several at once included) and
 * session ends by hand-played peers against peer a, and compares every answer with the model.
 */
export function runExporter(seed: number, steps: number, factory?: typeof createPeer): ExporterRun {
  const rnd = prng(seed);
  const net = new Net(factory);
  const a = net.mk('a');
  const OBJS = ['o0', 'o1', 'o2'];
  for (const o of OBJS) a.register(bytes(o), a.vat.makeObject(() => o));
  const kK: KeyPair = net.key('k', seedOf('k'));
  const kWrong: KeyPair = net.key('w', seedOf('w'));
  const N = 3;
  const raws = Array.from({ length: N }, (_, i) => {
    const r = net.raw(`p${i}`, seedOf(`p${i}-${seed}`), 'a');
    return { r, label: net.WIRES[net.WIRES.length - 1]!.label };
  });
  for (const x of raws) x.r.start();
  const nextK = raws.map(() => 1);
  const model = new ExporterModel();
  // a's export positions of each object on each session, from fetches
  const pos: Map<string, number>[] = raws.map(() => new Map());
  for (let i = 0; i < N; i++) {
    for (const o of OBJS) {
      const k = nextK[i]!++;
      raws[i]!.r.send(deliver(E(0), [sym('fetch'), bytes(o)], false, IO(k)));
      net.go();
      const ans = answerOf(net, raws[i]!.label, k);
      const m = /^fulfill IO(\d+)$/.exec(ans);
      if (m === null) throw new Error(`fetch ${o}: ${ans}`);
      pos[i]!.set(o, Number(m[1]));
    }
  }
  const live = (): number[] => raws.map((_, i) => i).filter((i) => !model.ended.has(i));
  const ids = ['g0', 'g1', 'g2', 'g3'];
  const sid = (i: number): Uint8Array => raws[i]!.r.conn.session!.sessionId!;
  const peerKp = (i: number): KeyPair => raws[i]!.r.kp;
  const queries: { i: number; k: number }[] = [];
  let ops = 0;

  for (let step = 0; step < steps; step++) {
    const L = live();
    const roll = pick(rnd, 20);
    if (roll === 0 && L.length > 2) {
      // a session ends: by the remote peer's abort, by the transport, or by the application
      const x = L[pick(rnd, L.length)]!;
      const how = pick(rnd, 3);
      if (how === 0) raws[x]!.r.send({ type: 'op:abort', reason: 'bye' });
      else if (how === 1) raws[x]!.r.conn.closed();
      else raws[x]!.r.conn.session!.abort('local');
      model.end(x);
      net.go();
      continue;
    }
    const i = L[pick(rnd, L.length)]!;
    const k = nextK[i]!++;
    queries.push({ i, k });
    ops += 1;
    if (roll <= 6) {
      // deposit-gift, sometimes with bad arguments
      const id = ids[pick(rnd, ids.length)]!;
      const obj = OBJS[pick(rnd, OBJS.length)]!;
      const ref = E(pos[i]!.get(obj)!);
      const bad = pick(rnd, 6);
      let args: SyrupValue[];
      if (bad === 0) args = [sym('deposit-gift'), id, ref];
      else if (bad === 1) args = [sym('deposit-gift'), new Uint8Array(1025), ref];
      else if (bad === 2) args = [sym('deposit-gift'), bytes(id)];
      else if (bad === 3) args = [sym('deposit-gift'), bytes(id), ref, 'extra'];
      else if (bad === 4 && pick(rnd, 2) === 0) args = [sym('deposit-gift'), bytes(id), 'not a ref'];
      else args = [sym('deposit-gift'), bytes(id), ref];
      const ok = args.length === 3 && args[1] instanceof Uint8Array && args[1].length <= 1024 && args[2] !== 'not a ref';
      raws[i]!.r.send(deliver(E(0), args, false, IO(k)));
      model.deposit(i, k, ok ? 'ok' : 'bad', id, obj);
    } else if (roll === 7) {
      // an unknown method, or withdraw-gift with bad arguments
      const v = pick(rnd, 4);
      const give = signEnvelope(peerKp(i).privateKey, giveOf(kK, sid(i), peerKp(i), 'g0'));
      const args: SyrupValue[] = v === 0 ? [sym('nope')] : v === 1 ? ['deposit-gift'] : v === 2 ? [sym('withdraw-gift'), 'x'] : [sym('withdraw-gift'), descToSyrup(give)];
      raws[i]!.r.send(deliver(E(0), args, false, IO(k)));
      model.set(i, k, v <= 1 ? 'broken unknown bootstrap method' : 'broken bad withdraw-gift arguments');
    } else {
      // withdraw-gift naming gifter j; faults chosen independently, the first in check order wins
      const id = ids[pick(rnd, ids.length)]!;
      const count = pick(rnd, 5);
      const gsel = pick(rnd, 10);
      const j = gsel === 0 ? -1 : gsel === 1 ? pick(rnd, N) : live()[pick(rnd, live().length)]!;
      const f = (p: number): boolean => pick(rnd, p) === 0;
      const fs = { rs: f(12), rside: f(12), rsig: f(12), gside: f(12), gsig: f(12) };
      const gifterSess = j < 0 ? hex('11'.repeat(32)) : sid(j);
      const gifterKp = j < 0 ? kWrong : peerKp(j);
      const give = signEnvelope(fs.gsig ? kWrong.privateKey : gifterKp.privateKey, {
        ...giveOf(kK, gifterSess, gifterKp, id),
        gifterSide: fs.gside ? publicId(kWrong.publicKey) : publicId(gifterKp.publicKey),
      });
      const receive: DescHandoffReceive = {
        type: 'desc:handoff-receive',
        receivingSession: fs.rs ? sid(L.find((x) => x !== i)!) : sid(i),
        receivingSide: fs.rside ? publicId(kWrong.publicKey) : publicId(peerKp(i).publicKey),
        handoffCount: count, signedGive: give,
      };
      const env = signEnvelope(fs.rsig ? kWrong.privateKey : kK.privateKey, receive);
      raws[i]!.r.send(deliver(E(0), [sym('withdraw-gift'), descToSyrup(env)], false, IO(k)));
      const unknown = j < 0 || model.ended.has(j);
      const fault = fs.rs ? WITHDRAW_FAULTS[0] : fs.rside ? WITHDRAW_FAULTS[1] : fs.rsig ? WITHDRAW_FAULTS[2]
        : unknown ? WITHDRAW_FAULTS[3] : fs.gside ? WITHDRAW_FAULTS[4] : fs.gsig ? WITHDRAW_FAULTS[5] : '';
      model.withdraw(i, k, fault, j, id, count);
    }
    net.go();
  }
  net.go();
  // Compare: an answer the model says fulfils with a gift is checked by asking that object its name.
  const mismatches: string[] = [];
  for (const { i, k } of queries) {
    const want = model.outcomes.get(`${i}:${k}`) ?? 'pending';
    let got = answerOf(net, raws[i]!.label, k);
    const m = /^fulfill IO(\d+)$/.exec(got);
    if (m !== null && model.ended.has(i)) {
      // the receiver's session has ended since: the object can no longer be asked its name
      if (want.startsWith('gift ')) continue;
    } else if (m !== null) {
      const q = nextK[i]!++;
      raws[i]!.r.send(deliver(E(Number(m[1])), ['who'], false, IO(q)));
      net.go();
      const who = /^fulfill "(.*)"$/.exec(answerOf(net, raws[i]!.label, q));
      got = who === null ? got : `gift ${who[1]!}`;
    }
    if (got.startsWith('break err(')) got = `broken ${String(JSON.parse(got.slice('break err('.length, -1)))}`;
    if (got.startsWith('fulfill ')) got = got.slice('fulfill '.length);
    if (got !== want) mismatches.push(`p${i} answer IO${k}: want ${want}, got ${got}`);
  }
  return { mismatches, ops, trace: net.trace, outcomes: [...model.outcomes.values()], shown: net.OUT.map((x) => net.show(x)) };
}

function giveOf(k: KeyPair, session: Uint8Array, gifter: KeyPair, id: string): DescHandoffGive {
  return { type: 'desc:handoff-give', receiverKey: k.publicKey, exporterLocation: loc('a'), session, gifterSide: publicId(gifter.publicKey), giftId: bytes(id) };
}

/** The last answer peer a sent on wire `label` to the resolver IO(k) of the hand-played peer, shown without the target, or 'pending'. */
export function answerOf(net: Net, label: string, k: number): string {
  let ans = 'pending';
  for (const [l, op] of net.OUT) {
    if (l !== label || op === CLOSE || op.type !== 'op:deliver' || op.to.type !== 'desc:export' || op.to.position !== k) continue;
    const [verb, v] = op.args;
    if (verb === sym('fulfill')) ans = `fulfill ${net.show(v)}`;
    else if (verb === sym('break')) ans = `break ${net.show(v)}`;
  }
  return ans;
}
