// The Exporter's gift table (PEER-EXP-2 to PEER-EXP-5, PEER-END-1, PEER-END-2) against a reference
// model, over random sequences of deposits, withdrawals and session ends.
//
// Peer 'a' is the Exporter. Gifters 'g' and 'h' and receivers 'r' and 's' are peers of the unit
// whose applications send `deposit-gift` and `withdraw-gift` by hand to the bootstrap object of their
// session with 'a' (the Contract lets an application use that Ref as any other). A peer's n-th
// session gets the key pair of its n-th draw (PEER-KEY-1, PEER-KEY-2: these peers draw nothing else),
// which is how the gives and receives are signed. Each operation is followed by running everything
// (Harness.go), and then every answer whose session is still up is compared with the model.
import { Harness, bytes, loc, kpOf, hex } from './harness.ts';
import type { CreatePeer } from './harness.ts';
import { prng, below, choose, linkDiscipline } from './network.ts';
import type { Rand } from './network.ts';
import { sturdyRef } from '../../locators/index.ts';
import { publicId, keyPairFromSeed } from '../../crypto/index.ts';
import type { KeyPair } from '../../crypto/index.ts';
import { signEnvelope } from '../../messages/index.ts';
import type { DescHandoffGive, DescHandoffReceive, DescSigEnvelope } from '../../messages/index.ts';
import { symbol } from '../../syrup/index.ts';
import type { Peer } from '../index.ts';
import { Ref } from '../../session/index.ts';
import type { Session } from '../../session/index.ts';

const OBJECTS = ['o0', 'o1', 'o2', 'o3'];
const GIFT_IDS = ['g0', 'g1', 'g2', 'g3'];
const RECEIVER_KEY = keyPairFromSeed(hex('c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7'));
const OTHER_KEY = keyPairFromSeed(hex('833fe62409237b9d62ec77587520911e9a759cec1d19755b7da901b96dca3d42'));

interface Inc {
  readonly id: string;           // 'g#1': peer and incarnation
  readonly peer: string;
  readonly mine: Session;        // the session as the gifter or receiver sees it
  readonly theirs: Session;      // the same session at 'a'
  readonly kp: KeyPair;
  readonly presences: readonly Ref[];
}

type Expect = { readonly s: 'pending' } | { readonly s: 'fulfilled'; readonly name: string } | { readonly s: 'broken'; readonly reason: string };

interface Withdrawal { readonly n: number; readonly recv: Inc; expect: Expect; readonly q: Ref; readonly probe: Ref; observable: boolean }
interface Deposit { readonly n: number; readonly gifter: Inc; readonly expect: Expect; readonly q: Ref }

export const WITHDRAW_VARIANTS = [
  'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'wrongSession', 'wrongSide', 'badRcvSig', 'unknownGifter', 'wrongGifterSide', 'badGiveSig',
] as const;

export interface GiftOutcome {
  readonly problems: readonly string[];
  readonly trace: readonly string[];
  /** How often the run met each situation the checks must cover. */
  readonly hits: Readonly<Record<string, number>>;
  /** What the peers emitted, shown. */
  readonly transcript: readonly string[];
}

export function giftRun(createPeer: CreatePeer, seed: number, steps: number): GiftOutcome {
  const r: Rand = prng(seed);
  const h = new Harness(createPeer, false);
  const a = h.mk('a');
  OBJECTS.forEach((name) => a.register(bytes(name), a.vat.makeObject(() => name)));
  const peers: Record<string, Peer> = {};
  const incCount: Record<string, number> = {};
  const current: Record<string, Inc> = {};
  const allGifterIncs: Inc[] = [];
  for (const name of ['g', 'h', 'r', 's']) { peers[name] = h.mk(name); incCount[name] = 0; }

  // ----- the model -----
  const gifts = new Map<string, string>();                   // `${inc}|${gid}` -> object name
  const waiting = new Map<string, Withdrawal>();             // `${inc}|${gid}` -> withdrawal
  const state = new Map<string, 'live' | 'kept' | 'dropped'>(); // gifter incarnation -> state
  const used = new Map<string, Set<number>>();               // receiving incarnation -> counts used
  const withdrawals: Withdrawal[] = [];
  const deposits: Deposit[] = [];
  const trace: string[] = [];
  const problems: string[] = [];
  const hits: Record<string, number> = {
    'gift outlives its gifter session': 0,
    'withdrawal waiting when the gifter session ends': 0,
    'withdrawal for an ended session that does not hold the gift': 0,
    'withdrawal after the last gift of an ended session': 0,
    'withdrawal waits, then a deposit': 0,
    'waiting withdrawal dropped with its receiving session': 0,
  };
  const everKept = new Set<string>();

  function connect(name: string): Inc {
    const p = peers[name]!;
    const fetched = OBJECTS.map((o) => p.enliven(sturdyRef(loc('a'), bytes(o))));
    h.go();
    incCount[name] = incCount[name]! + 1;
    const served = [...h.SERVED].reverse().find((s) => s.from === name);
    const mine = served?.dialled.session;
    const theirs = served?.accepted.session;
    if (mine === undefined || theirs === undefined || mine.state !== 'established') throw new Error(`setup: ${name} has no session`);
    // The presences on this session of a's objects (the values the enliven promises were fulfilled with).
    const presences = fetched.map((f) => {
      const st = p.vat.settlement(f);
      if (st.state !== 'fulfilled' || !(st.value instanceof Ref)) throw new Error('setup: fetch not fulfilled with a Ref');
      return st.value;
    });
    const inc: Inc = { id: `${name}#${incCount[name]!}`, peer: name, mine, theirs, kp: kpOf(name, incCount[name]!), presences };
    current[name] = inc;
    if (name === 'g' || name === 'h') { allGifterIncs.push(inc); state.set(inc.id, 'live'); } else used.set(inc.id, new Set());
    return inc;
  }
  const live = (name: string): Inc => {
    const c = current[name];
    return c !== undefined && c.mine.state === 'established' && c.theirs.state === 'established' ? c : connect(name);
  };

  function deposit(): void {
    const G = live(choose(r, ['g', 'h']));
    const gid = choose(r, GIFT_IDS);
    const obj = below(r, OBJECTS.length);
    const bad = below(r, 12) === 0;
    const p = peers[G.peer]!;
    const idBytes = bad ? new Uint8Array(1025) : bytes(gid);
    const q = p.vat.send(G.mine.bootstrap(), [symbol('deposit-gift'), idBytes, G.presences[obj]!], { answer: true });
    if (q === undefined) throw new Error('no answer promise');
    const key = `${G.id}|${gid}`;
    let expect: Expect;
    if (bad) expect = { s: 'broken', reason: 'bad deposit-gift arguments' };
    else if (gifts.has(key)) expect = { s: 'broken', reason: 'gift id in use' };
    else {
      const w = waiting.get(key);
      if (w !== undefined) {
        waiting.delete(key);
        w.expect = { s: 'fulfilled', name: OBJECTS[obj]! };
        if (w.observable) hits['withdrawal waits, then a deposit']! += 1;
      } else gifts.set(key, OBJECTS[obj]!);
      expect = { s: 'fulfilled', name: 'void' };
    }
    deposits.push({ n: deposits.length, gifter: G, expect, q });
    trace.push(`deposit ${G.id} ${bad ? 'BAD' : gid} ${OBJECTS[obj]!} -> ${show(expect)}`);
  }

  function withdraw(): void {
    const X = live(choose(r, ['r', 's']));
    const variant = choose(r, WITHDRAW_VARIANTS);
    const G = allGifterIncs.length > 0 && variant !== 'unknownGifter' ? choose(r, allGifterIncs) : undefined;
    const gid = choose(r, GIFT_IDS);
    const count = below(r, 5);
    const giveFields: Omit<DescHandoffGive, 'type'> = {
      receiverKey: RECEIVER_KEY.publicKey,
      exporterLocation: loc('a'),
      session: G !== undefined ? G.theirs.sessionId! : hex('11'.repeat(32)),
      gifterSide: variant === 'wrongGifterSide' ? publicId(OTHER_KEY.publicKey) : publicId((G?.kp ?? OTHER_KEY).publicKey),
      giftId: bytes(gid),
    };
    const giveKey = variant === 'badGiveSig' ? OTHER_KEY : (G?.kp ?? OTHER_KEY);
    const give: DescSigEnvelope<DescHandoffGive> = signEnvelope(giveKey.privateKey, { type: 'desc:handoff-give', ...giveFields });
    const other = current[X.peer === 'r' ? 's' : 'r'] ?? current['g'];
    const receive: DescHandoffReceive = {
      type: 'desc:handoff-receive',
      receivingSession: variant === 'wrongSession' ? (other?.theirs.sessionId ?? hex('22'.repeat(32))) : X.theirs.sessionId!,
      receivingSide: variant === 'wrongSide' ? publicId(OTHER_KEY.publicKey) : publicId(X.kp.publicKey),
      handoffCount: count,
      signedGive: give,
    };
    const env = signEnvelope(variant === 'badRcvSig' ? OTHER_KEY.privateKey : RECEIVER_KEY.privateKey, receive);
    const p = peers[X.peer]!;
    const q = p.vat.send(X.mine.bootstrap(), [symbol('withdraw-gift'), env], { answer: true });
    if (q === undefined) throw new Error('no answer promise');
    const probe = p.vat.send(q, ['who'], { answer: true });
    if (probe === undefined) throw new Error('no answer promise');
    // The model: PEER-EXP-3's checks in order, then PEER-EXP-4.
    const key = `${G?.id ?? '?'}|${gid}`;
    const gstate = G === undefined ? 'dropped' : state.get(G.id)!;
    const usedX = used.get(X.id)!;
    let reason: string | undefined;
    if (variant === 'wrongSession') reason = 'wrong receiving session';
    else if (variant === 'wrongSide') reason = 'wrong receiving side';
    else if (variant === 'badRcvSig') reason = 'bad handoff-receive signature';
    else if (gstate === 'dropped') {
      reason = 'unknown gifter session';
      if (G !== undefined && everKept.has(G.id)) hits['withdrawal after the last gift of an ended session']! += 1;
    }
    else if (variant === 'wrongGifterSide') reason = 'wrong gifter side';
    else if (variant === 'badGiveSig') reason = 'bad handoff-give signature';
    else if (usedX.has(count)) reason = 'handoff count reused';
    else if (waiting.has(key)) reason = 'gift already claimed';
    else if (gstate === 'kept' && !gifts.has(key)) {
      reason = 'gifter session ended';
      hits['withdrawal for an ended session that does not hold the gift']! += 1;
    }
    const w: Withdrawal = { n: withdrawals.length, recv: X, expect: { s: 'pending' }, q, probe, observable: true };
    if (reason !== undefined) w.expect = { s: 'broken', reason };
    else {
      usedX.add(count);
      const held = gifts.get(key);
      if (held !== undefined) {
        gifts.delete(key);
        w.expect = { s: 'fulfilled', name: held };
        if (gstate === 'kept') hits['gift outlives its gifter session']! += 1;
        if (gstate === 'kept' && ![...gifts.keys()].some((k) => k.startsWith(`${G!.id}|`))) state.set(G!.id, 'dropped');
      } else waiting.set(key, w);
    }
    withdrawals.push(w);
    trace.push(`withdraw#${w.n} on ${X.id} of ${G?.id ?? 'unknown'} ${gid} count ${count} ${variant} -> ${show(w.expect)}`);
  }

  function endSession(): void {
    const name = choose(r, ['g', 'h', 'r', 's']);
    const c = current[name];
    if (c === undefined || c.mine.state !== 'established') return;
    c.mine.abort('bye');
    if (name === 'g' || name === 'h') {
      // PEER-END-1: kept when it holds a gift, else dropped; PEER-END-2: the withdrawals waiting
      // under it are broken by its end turn.
      const holds = [...gifts.keys()].some((k) => k.startsWith(`${c.id}|`));
      state.set(c.id, holds ? 'kept' : 'dropped');
      if (holds) everKept.add(c.id);
      for (const [k, w] of [...waiting]) {
        if (k.startsWith(`${c.id}|`)) {
          waiting.delete(k);
          w.expect = { s: 'broken', reason: 'gifter session ended' };
          hits['withdrawal waiting when the gifter session ends']! += 1;
        }
      }
    } else {
      // PEER-END-1: the withdrawals waiting that were received on it are dropped (left pending).
      for (const [k, w] of [...waiting]) {
        if (w.recv === c) { waiting.delete(k); w.observable = false; hits['waiting withdrawal dropped with its receiving session']! += 1; }
      }
    }
    trace.push(`end ${c.id} -> ${state.get(c.id) ?? 'receiver'}`);
  }

  function show(e: Expect): string {
    return e.s === 'pending' ? 'pending' : e.s === 'fulfilled' ? `fulfilled ${e.name}` : `broken err(${JSON.stringify(e.reason)})`;
  }

  function compare(step: number): void {
    for (const w of withdrawals) {
      if (!w.observable || w.recv.mine.state !== 'established') continue;
      const got = h.st(w.recv.peer, w.q);
      const want = w.expect.s === 'fulfilled' ? 'fulfilled ref:import-object' : show(w.expect);
      if (got !== want) problems.push(`step ${step}: withdrawal #${w.n} answer is ${got}, the model says ${show(w.expect)}`);
      if (w.expect.s === 'fulfilled') {
        const pr = h.st(w.recv.peer, w.probe);
        if (pr !== `fulfilled ${JSON.stringify(w.expect.name)}`) problems.push(`step ${step}: withdrawal #${w.n} reached ${pr}, the model says ${w.expect.name}`);
      }
    }
    for (const d of deposits) {
      if (d.gifter.mine.state !== 'established') continue;
      const got = h.st(d.gifter.peer, d.q);
      if (got !== show(d.expect)) problems.push(`step ${step}: deposit #${d.n} answer is ${got}, the model says ${show(d.expect)}`);
    }
  }

  connect('g'); connect('h'); connect('r'); connect('s');
  for (let i = 0; i < steps && problems.length === 0; i++) {
    const x = below(r, 100);
    if (x < 35) deposit(); else if (x < 85) withdraw(); else endSession();
    h.go();
    compare(i);
  }
  const ld = linkDiscipline(h);
  if (ld !== undefined) problems.push(ld);
  if (problems.length > 0) problems.push(`trace: ${trace.join(' | ')}`);
  return { problems, trace, hits, transcript: h.OUT.map((x) => h.show(x)) };
}
