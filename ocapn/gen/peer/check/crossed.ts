// PEER-DIAL-7: two peers of the unit with no session dial each other at once, in a network whose
// events a seeded scheduler chooses. One run, and what the requirement promises of it.
import type { Session } from '../../session/index.ts';
import { sturdyRef } from '../../locators/index.ts';
import { Net, loc, bytes, errText } from './net.ts';
import type { UnitModule } from './net.ts';
import { Rng } from './prng.ts';

export interface CrossedResult { readonly diffs: string[]; readonly winner: string; readonly steps: number }

const shown = (x: unknown): string => JSON.stringify(x, (_k, v: unknown) => (typeof v === 'bigint' ? `${v}n` : v));

export function crossedRun(unit: UnitModule, seed: number, flush: boolean): CrossedResult {
  const rng = new Rng(seed);
  const net = new Net(unit);
  const keyRng = new Rng(seed * 7919 + 1);
  const A = net.mk('a', { flush, random: () => keyRng.bytes(32) });
  const B = net.mk('b', { flush, random: () => keyRng.bytes(32) });
  A.register(bytes('o'), A.vat.makeObject(() => 'from a'));
  B.register(bytes('o'), B.vat.makeObject(() => 'from b'));
  const pa = A.enliven(sturdyRef(loc('b'), bytes('o')));
  const pb = B.enliven(sturdyRef(loc('a'), bytes('o')));
  const ra = A.vat.send(pa, ['hi'], { answer: true })!;
  const rb = B.vat.send(pb, ['hi'], { answer: true })!;
  const established = new Set<Session>();
  const ended: Session[] = [];
  const mark = (): void => {
    for (const s of net.sessions()) {
      if (s.state === 'established') established.add(s);
      if (s.state === 'ended' && established.has(s) && !ended.includes(s)) ended.push(s);
    }
  };
  const steps = net.runRandom(rng, undefined, mark);
  const diffs: string[] = [];
  if (net.dials.length !== 0 || net.allDials.length !== 2) diffs.push(`dials: ${net.allDials.length} made, ${net.dials.length} unserved`);
  let winner = '';
  let both = 0;
  for (const p of net.pairs) {
    const ends = [p.dialled.session, p.accepted.session];
    const isBoth = ends.every((s) => s !== undefined && established.has(s));
    if (isBoth) { both += 1; winner = p.from; continue; }
    for (const s of ends) {
      if (s === undefined) continue;
      if (established.has(s)) diffs.push(`${p.from}>${p.to}: a session established on the losing connection`);
      if (s.state !== 'ended') diffs.push(`${p.from}>${p.to}: a session on the losing connection did not end (${s.state})`);
    }
  }
  if (both !== 1) diffs.push(`${both} connections established at both ends`);
  if (ended.length > 0) diffs.push('an established session ended');
  const sa = A.vat.settlement(pa); const sb = B.vat.settlement(pb);
  if (sa.state !== 'fulfilled' || sb.state !== 'fulfilled') diffs.push(`promises: ${shown(sa)} ${shown(sb)}`);
  const xa = A.vat.settlement(ra); const xb = B.vat.settlement(rb);
  if (xa.state !== 'fulfilled' || xa.value !== 'from b') diffs.push(`a's message: ${shown(xa)} ${errText(xa.state === 'broken' ? xa.reason : undefined) ?? ''}`);
  if (xb.state !== 'fulfilled' || xb.value !== 'from a') diffs.push(`b's message: ${shown(xb)}`);
  diffs.push(...net.violations());
  // Once no event is left, `failed` on either dialled Connection changes nothing.
  const before = { out: net.out.length, ea: net.enqueued.get('a'), eb: net.enqueued.get('b'), states: net.sessions().map((s) => s.state).join(), sa: shown(sa), sb: shown(sb) };
  for (const d of net.allDials) { d.conn.failed('late'); d.conn.failed('late'); }
  const after = { out: net.out.length, ea: net.enqueued.get('a'), eb: net.enqueued.get('b'), states: net.sessions().map((s) => s.state).join(), sa: shown(A.vat.settlement(pa)), sb: shown(B.vat.settlement(pb)) };
  if (shown(before) !== shown(after)) diffs.push(`failed after the run changed something: ${shown(before)} -> ${shown(after)}`);
  return { diffs, winner, steps };
}
