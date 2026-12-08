// Reference model of the Exporter (PEER-EXP-1 to PEER-EXP-5, PEER-END-1, PEER-END-2) and a
// generated-case runner: peer `a` serves two gifters (g, h) and two receivers (r, s) played by hand;
// a seeded PRNG chooses deposits, withdrawals (valid, forged, replayed, out of order) and session
// ends; the model predicts every answer `a` sends. Not a check file.
import { publicId } from '../../crypto/index.ts';
import type { KeyPair } from '../../crypto/index.ts';
import { keyPairFromSeed } from '../../crypto/index.ts';
import { descToSyrup, verifyEnvelope } from '../../messages/index.ts';
import type { DescSigEnvelope, DescHandoffGive, DescHandoffReceive } from '../../messages/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import {
  Net, Rng, bytes, sym, E, IO, eRec, deliver, loc, toHex, sameBytes, answerOf, errText, isVoid, ioPos,
  gift, receiveEnv, SEED_G, SEED_H, SEED_R, SEED_S, SEED_M, drawn,
} from './net.ts';
import type { RawPeer, CreatePeer, Answer } from './net.ts';

interface Party {
  readonly name: string;
  readonly raw: RawPeer;
  readonly sid: Uint8Array;
  readonly pub: Uint8Array;
  alive: boolean;
  nextIO: number;
  mark: number;
  /** a's export positions of objects o0..o2 on this session (gifters only). */
  readonly objPos: number[];
}
interface Waiting { readonly receiver: string; readonly pos: number; readonly seq: number }

export interface ExporterRun {
  /** Per drain point: the answers each party received, in order, as text. */
  readonly observed: readonly string[];
  readonly expected: readonly string[];
  readonly actions: readonly string[];
}

const OBJECTS = 3;
const GIFT_IDS: readonly Uint8Array[] = [
  bytes('a'), bytes('b'), bytes('c'), new Uint8Array(0), new Uint8Array(1024).fill(7),
];

/** What the model expects next on each party's link, and the state of the gift table. */
class Model {
  readonly gifts = new Map<string, string>();
  readonly waiting = new Map<string, Waiting & { readonly gifter: string }>();
  readonly used = new Map<string, Set<number>>();
  readonly expect = new Map<string, string[]>();
  seq = 0;
  readonly parties: readonly Party[];
  constructor(parties: readonly Party[]) {
    this.parties = parties;
    for (const p of parties) { this.used.set(p.name, new Set()); this.expect.set(p.name, []); }
  }
  party(name: string): Party {
    const p = this.parties.find((x) => x.name === name);
    if (p === undefined) throw new Error(name);
    return p;
  }
  answer(to: string, pos: number | false, text: string): void {
    if (pos === false || !this.party(to).alive) return;
    this.expect.get(to)!.push(`${pos} ${text}`);
  }
  deposit(x: Party, valid: boolean, id: Uint8Array, obj: number, pos: number | false): void {
    if (!valid) { this.answer(x.name, pos, 'break bad deposit-gift arguments'); return; }
    const key = `${x.name}|${toHex(id)}`;
    if (this.gifts.has(key)) { this.answer(x.name, pos, 'break gift id in use'); return; }
    const w = this.waiting.get(key);
    if (w !== undefined) {
      this.waiting.delete(key);
      this.answer(w.receiver, w.pos, `fulfill obj${obj}`);
    } else this.gifts.set(key, `obj${obj}`);
    this.answer(x.name, pos, 'fulfill void');
  }
  withdraw(y: Party, shapeOk: boolean, env: DescSigEnvelope<DescHandoffReceive>, pos: number): void {
    const refuse = (s: string): void => this.answer(y.name, pos, `break ${s}`);
    if (!shapeOk) { refuse('bad withdraw-gift arguments'); return; }
    const receive = env.signed;
    const give = receive.signedGive.signed;
    if (!sameBytes(receive.receivingSession, y.sid)) { refuse('wrong receiving session'); return; }
    if (!sameBytes(receive.receivingSide, publicId(y.pub))) { refuse('wrong receiving side'); return; }
    if (!verifyEnvelope(give.receiverKey, env)) { refuse('bad handoff-receive signature'); return; }
    const g = this.parties.find((p) => p.alive && sameBytes(p.sid, give.session));
    if (g === undefined) { refuse('unknown gifter session'); return; }
    if (!sameBytes(give.gifterSide, publicId(g.pub))) { refuse('wrong gifter side'); return; }
    if (!verifyEnvelope(g.pub, receive.signedGive)) { refuse('bad handoff-give signature'); return; }
    const used = this.used.get(y.name)!;
    if (used.has(receive.handoffCount)) { refuse('handoff count reused'); return; }
    const key = `${g.name}|${toHex(give.giftId)}`;
    if (this.waiting.has(key)) { refuse('gift already claimed'); return; }
    used.add(receive.handoffCount);
    const held = this.gifts.get(key);
    if (held !== undefined) {
      this.gifts.delete(key);
      this.answer(y.name, pos, `fulfill ${held}`);
      return;
    }
    this.waiting.set(key, { receiver: y.name, pos, seq: this.seq++, gifter: g.name });
  }
  end(x: Party): void {
    x.alive = false;
    for (const k of [...this.gifts.keys()]) if (k.startsWith(`${x.name}|`)) this.gifts.delete(k);
    for (const [k, w] of [...this.waiting]) if (w.receiver === x.name) this.waiting.delete(k);
    this.used.set(x.name, new Set());
    const mine = [...this.waiting].filter(([, w]) => w.gifter === x.name).sort((p, q) => p[1].seq - q[1].seq);
    for (const [k, w] of mine) {
      this.waiting.delete(k);
      this.answer(w.receiver, w.pos, 'break gifter session ended');
    }
  }
}

/** Runs one generated case: `steps` actions chosen by a PRNG seeded with `seed`. */
export function runExporterCase(seed: number, steps: number, createPeer?: CreatePeer): ExporterRun {
  const rng = new Rng(seed);
  const net = new Net(createPeer);
  const a = net.mk('a');
  for (let i = 0; i < OBJECTS; i++) a.register(bytes(`o${i}`), a.vat.makeObject(() => `obj${i}`));
  const mkParty = (name: string, seedHex: string): Party => {
    const raw = net.raw(name, seedHex, 'a');
    raw.start();
    const s = raw.conn.session;
    if (s === undefined || s.sessionId === undefined) throw new Error(`session with ${name} not established`);
    return { name, raw, sid: s.sessionId, pub: raw.kp.publicKey, alive: true, nextIO: 1, mark: net.out.length, objPos: [] };
  };
  const g = mkParty('g', SEED_G);
  const h = mkParty('h', SEED_H);
  const r = mkParty('r', SEED_R);
  const s = mkParty('s', SEED_S);
  const parties = [g, h, r, s];
  const answersOf = (p: Party): Answer[] => {
    const ops = net.opsOn(p.raw.wire, p.mark);
    p.mark = net.out.length;
    const res: Answer[] = [];
    for (const op of ops) { const x = answerOf(op); if (x !== undefined) res.push(x); }
    return res;
  };
  // The gifters fetch the objects they will deposit: a's export positions on their sessions.
  for (const x of [g, h]) {
    for (let i = 0; i < OBJECTS; i++) {
      const k = x.nextIO++;
      x.raw.send(deliver(E(0), [sym('fetch'), bytes(`o${i}`)], false, IO(k)));
      net.drain();
      const ans = answersOf(x).find((y) => y.pos === k);
      const p = ans === undefined ? undefined : ioPos(ans.value);
      if (p === undefined) throw new Error('fetch did not answer an import-object');
      x.objPos.push(p);
    }
  }
  const model = new Model(parties);
  const keys: KeyPair[] = [keyPairFromSeed(drawn('k', 1)), keyPairFromSeed(drawn('k', 2))];
  const observed: string[] = [];
  const expected: string[] = [];
  const actions: string[] = [];
  const label = (y: Party, v: SyrupValue): string => {
    const e = errText(v);
    if (e !== undefined) return e;
    if (isVoid(v)) return 'void';
    const n = ioPos(v);
    if (n === undefined || !y.alive) return '?';
    const k = y.nextIO++;
    y.raw.send(deliver(E(n), [sym('who')], false, IO(k)));
    net.drain();
    const ans = answersOf(y).find((z) => z.pos === k);
    return ans !== undefined && typeof ans.value === 'string' ? ans.value : '?';
  };
  const observe = (): void => {
    net.drain();
    for (const p of parties) {
      const got = answersOf(p).map((x) => `${x.pos} ${x.kind} ${label(p, x.value)}`);
      const want = model.expect.get(p.name)!.splice(0);
      observed.push(`${p.name}: ${got.join(', ')}`);
      expected.push(`${p.name}: ${want.join(', ')}`);
    }
  };
  observe();
  for (let i = 0; i < steps; i++) {
    const roll = rng.next();
    const liveG = [g, h].filter((x) => x.alive);
    const liveR = [r, s].filter((x) => x.alive);
    if (roll < 0.04 && liveG.length > 0 && i > 4) {
      const x = rng.pick(liveG);
      observe();
      actions.push(`end ${x.name}`);
      x.raw.send({ type: 'op:abort', reason: 'bye' });
      model.end(x);
    } else if (roll < 0.06 && liveR.length > 1 && i > 4) {
      const y = rng.pick(liveR);
      observe();
      actions.push(`end ${y.name}`);
      y.raw.send({ type: 'op:abort', reason: 'bye' });
      model.end(y);
    } else if (roll < 0.42 && liveG.length > 0) {
      const x = rng.pick(liveG);
      const id = rng.pick(GIFT_IDS);
      const obj = rng.int(OBJECTS);
      const pos = rng.chance(0.85) ? x.nextIO++ : false;
      const target = eRec(x.objPos[obj]!);
      let args: SyrupValue[] = [sym('deposit-gift'), id, target];
      let valid = true;
      if (rng.chance(0.15)) {
        valid = false;
        const v = rng.int(6);
        args = [
          [sym('deposit-gift'), 'g4', target],
          [sym('deposit-gift'), new Uint8Array(1025), target],
          [sym('deposit-gift'), id],
          [sym('deposit-gift'), id, 'x'],
          [sym('deposit-gift'), id, target, 'extra'],
          [sym('deposit-gift'), 5n, target],
        ][v]!;
      }
      actions.push(`deposit ${x.name} ${toHex(id).slice(0, 8)} obj${obj} ${valid ? '' : 'bad'}`);
      x.raw.send(deliver(E(0), args, false, pos === false ? false : IO(pos)));
      model.deposit(x, valid, id, obj, pos);
    } else if (liveR.length > 0) {
      const y = rng.pick(liveR);
      const other = y === r ? s : r;
      const gp = rng.pick([g, h]);
      const kp = rng.pick(keys);
      const f = (p: number): boolean => rng.chance(p);
      const giveFields = {
        receiverKey: kp.publicKey, exporterLocation: loc('a'), session: gp.sid,
        gifterSide: publicId(gp.pub), giftId: rng.pick(GIFT_IDS),
      };
      const tags: string[] = [];
      if (f(0.06)) { giveFields.session = rng.chance(0.5) ? rng.bytes(32) : rng.pick(parties).sid; tags.push('give.session'); }
      if (f(0.06)) { giveFields.gifterSide = publicId(rng.pick(parties).pub); tags.push('gifterSide'); }
      let signedGive: DescSigEnvelope<DescHandoffGive> = gift(f(0.06) ? (tags.push('give-key'), rng.pick(keys)) : gp.raw.kp, giveFields);
      if (f(0.05)) {
        tags.push('give-tampered');
        signedGive = { ...signedGive, signed: { ...signedGive.signed, giftId: rng.pick(GIFT_IDS) } };
      }
      const recvFields = {
        receivingSession: y.sid, receivingSide: publicId(y.pub), handoffCount: rng.int(6), signedGive,
      };
      if (f(0.06)) { recvFields.receivingSession = rng.chance(0.5) ? other.sid : rng.bytes(32); tags.push('receivingSession'); }
      if (f(0.06)) { recvFields.receivingSide = publicId(rng.pick([other, g, h]).pub); tags.push('receivingSide'); }
      const signer = f(0.06) ? (tags.push('receive-key'), rng.pick([...keys, gp.raw.kp])) : kp;
      const env = receiveEnv(signer, recvFields);
      let args: SyrupValue[] = [sym('withdraw-gift'), descToSyrup(env)];
      let shapeOk = true;
      if (f(0.05)) {
        shapeOk = false;
        tags.push('shape');
        const v = rng.int(4);
        args = [
          [sym('withdraw-gift'), 'x'],
          [sym('withdraw-gift'), descToSyrup(env), 'x'],
          [sym('withdraw-gift')],
          [sym('withdraw-gift'), descToSyrup({ type: 'desc:handoff-receive', ...recvFields })],
        ][v]!;
      }
      const pos = y.nextIO++;
      actions.push(`withdraw ${y.name} from ${gp.name} n=${recvFields.handoffCount} ${tags.join(' ')}`);
      y.raw.send(deliver(E(0), args, false, IO(pos)));
      model.withdraw(y, shapeOk, env, pos);
    }
    // Ends are applied to the model at once, so turns are always run before and after them.
    if (rng.chance(0.7) || i === steps - 1 || rng.next() < 0.2) observe();
    else if (net.turnsOf('a').length > 8) observe();
  }
  observe();
  return { observed, expected, actions };
}
