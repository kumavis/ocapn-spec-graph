// PEER-ORD-1 and PEER-ORD-2: the families of "Order on one reference", built in a network of peers
// of the unit, then run with random events until none is left. The peer that owns V is 'v'; B, C and
// D are 'b', 'c' and 'd'. Every application object logs each message m1..mk it receives.
import { Harness, bytes, loc } from './harness.ts';
import type { CreatePeer } from './harness.ts';
import { prng, runRandom, SessionWatch, linkDiscipline } from './network.ts';
import type { AppQueue } from './network.ts';
import { sturdyRef } from '../../locators/index.ts';
import type { Peer } from '../index.ts';
import { Ref } from '../../session/index.ts';
import type { Value, ValueList } from '../../session/index.ts';

/** The families and their choices: (a) local or remote; (b1) to (b3); (c) Q = V or C, and what carol returns. */
export const FAMILIES = [
  'a-local', 'a-remote', 'b1', 'b2', 'b3', 'c-V-carol', 'c-V-bob', 'c-C-carol', 'c-C-bob', 'c-C-D',
] as const;
export type Family = typeof FAMILIES[number];

export interface OrderOutcome {
  /** What the run violated of PEER-ORD-1 (empty when nothing). */
  readonly problems: readonly string[];
  /** Whether some object received a later message before an earlier one. */
  readonly lostOrder: boolean;
  /** Each object's log of m1..mk, in order received: 'name:m1,m2'. */
  readonly logs: readonly string[];
  /** What the peers emitted during the run, shown. */
  readonly transcript: readonly string[];
}

export function orderRun(createPeer: CreatePeer, family: Family, seed: number, k: number, answer: boolean, flush: boolean | undefined, wantTranscript = false): OrderOutcome {
  const h = new Harness(createPeer, false);
  const log = new Map<string, string[]>();
  const note = (name: string, args: ValueList): boolean => {
    const m = args[0];
    if (typeof m === 'string' && /^m\d+$/.test(m)) {
      const l = log.get(name) ?? [];
      l.push(m);
      log.set(name, l);
      return true;
    }
    return false;
  };
  const obj = (p: Peer, name: string, onOther: (args: ValueList) => Value = () => true): Ref =>
    p.vat.makeObject((args) => (note(name, args) ? true : onOther(args)));
  const fetchOf = (p: Peer, peerName: string, swiss: string): Ref => {
    const pr = p.enliven(sturdyRef(loc(peerName), bytes(swiss)));
    h.go();
    const s = p.vat.settlement(pr);
    if (s.state !== 'fulfilled' || typeof s.value !== 'object' || s.value === null || Array.isArray(s.value)) {
      throw new Error(`setup: ${swiss} not fulfilled`);
    }
    const v: unknown = s.value;
    if (!(v instanceof Ref)) throw new Error(`setup: ${swiss} is not a Ref`);
    return v;
  };

  const V = h.mk('v', flush);
  let r: Ref | undefined;
  const apps: AppQueue = [];
  const fam: string = family;
  if (fam === 'a-local') {
    r = obj(V, 'vo');
  } else if (fam === 'a-remote') {
    const B = h.mk('b', flush);
    B.register(bytes('bo'), obj(B, 'bo'));
    r = fetchOf(V, 'b', 'bo');
  } else {
    const B = h.mk('b', flush);
    let onX: (args: ValueList) => Value = () => true;
    B.register(bytes('bob'), obj(B, 'bob', (args) => (args[0] === 'x' ? onX(args) : true)));
    const t = fetchOf(V, 'b', 'bob');
    let xArgs: Value[] = ['x'];
    if (fam === 'b1') {
      const o2 = obj(B, 'o2');
      onX = () => o2;
    } else if (fam === 'b2') {
      xArgs = ['x', obj(V, 'vo')];
      onX = (args) => args[1] ?? false;
    } else if (fam === 'b3') {
      const C = h.mk('c', flush);
      C.register(bytes('co'), obj(C, 'co'));
      const co = fetchOf(B, 'c', 'co');
      onX = () => co;
    } else {
      // (c): bob sends to a presence of carol (of Q) with answer: true and returns that promise.
      const Qname = fam.startsWith('c-V') ? 'v' : 'c';
      const Q = Qname === 'v' ? V : h.mk('c', flush);
      let carolReturns: () => Value = () => true;
      const carol = obj(Q, 'carol', (args) => (args[0] === 'c' ? carolReturns() : true));
      Q.register(bytes('carol'), carol);
      const carolOnB = fetchOf(B, Qname, 'carol');
      if (fam.endsWith('-carol')) {
        carolReturns = () => carol;
      } else if (fam.endsWith('-bob')) {
        const bobOnQ = Qname === 'v' ? t : fetchOf(Q, 'b', 'bob');
        carolReturns = () => bobOnQ;
      } else {
        const D = h.mk('d', flush);
        D.register(bytes('dobj'), obj(D, 'dobj'));
        const dOnC = fetchOf(Q, 'd', 'dobj');
        carolReturns = () => dOnC;
      }
      onX = () => B.vat.send(carolOnB, ['c'], { answer: true }) ?? false;
    }
    apps.push(() => {
      const x = V.vat.send(t, xArgs, { answer: true });
      if (x === undefined) throw new Error('send with answer: true returned no promise');
      r = x;
    });
  }
  for (let i = 1; i <= k; i++) {
    apps.push(() => {
      if (r === undefined) throw new Error('no reference yet');
      V.vat.send(r, [`m${i}`], answer ? { answer: true } : {});
    });
  }
  // The family starts with nothing queued and the setup's output forgotten.
  if (h.DIALS.length !== 0) throw new Error('setup left a dial pending');
  for (const n of Object.keys(h.TURNS)) if ((h.TURNS[n]?.length ?? 0) !== 0) throw new Error('setup left a turn');
  h.OUT = [];
  const watch = new SessionWatch(h);
  watch.look();
  runRandom(h, prng(seed), [apps], () => watch.look());
  watch.look();

  const problems: string[] = [];
  let lostOrder = false;
  for (const s of watch.seen) if (s.state === 'ended') problems.push(`a session ended: ${s.endReason ?? ''}`);
  if (h.DIALS.length !== 0) problems.push('a dial was not served');
  for (const [name, l] of log) {
    for (let j = 0; j < l.length; j++) {
      const mj = Number(l[j]!.slice(1));
      for (let i = 1; i < mj; i++) {
        const at = l.indexOf(`m${i}`);
        if (at < 0 || at > j) { lostOrder = true; problems.push(`${name} got m${mj} before m${i}: ${l.join(',')}`); }
      }
    }
  }
  const all = Array.from({ length: k }, (_, i) => `m${i + 1}`);
  if (![...log.values()].some((l) => all.every((m) => l.includes(m)))) {
    problems.push(`no object received all of m1..m${k}: ${[...log].map(([n, l]) => `${n}:${l.join(',')}`).join(' ')}`);
  }
  const ld = linkDiscipline(h);
  if (ld !== undefined) problems.push(ld);
  return {
    problems: [...new Set(problems)], lostOrder, logs: [...log].map(([n, l]) => `${n}:${l.join(',')}`).sort(),
    transcript: wantTranscript ? h.OUT.map((x) => h.show(x)) : [],
  };
}

