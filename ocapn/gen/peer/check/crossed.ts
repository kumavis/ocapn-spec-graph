// PEER-DIAL-7, crossed dials: two peers a and b with no session; each application enlivens a
// sturdyref of the other and sends one message to the promise it got, before any event; then random
// events until none is left. crossedRun returns what the run violated (empty when nothing).
import { Harness, bytes, loc } from './harness.ts';
import type { CreatePeer } from './harness.ts';
import { prng, runRandom, SessionWatch, linkDiscipline } from './network.ts';
import { sturdyRef } from '../../locators/index.ts';
import type { Ref } from '../../session/index.ts';

export interface CrossedOutcome {
  readonly problems: readonly string[];
  /** A plain summary of the run, for comparison cases. */
  readonly summary: readonly string[];
}

export function crossedRun(createPeer: CreatePeer, seed: number, flush: boolean, wantSummary = false): CrossedOutcome {
  const h = new Harness(createPeer, false);
  // Flushing off: the option false on even seeds, absent on odd ones.
  const f = flush ? true : seed % 2 === 0 ? false : undefined;
  const a = h.mk('a', f);
  const b = h.mk('b', f);
  a.register(bytes('o'), a.vat.makeObject(() => 'from a'));
  b.register(bytes('o'), b.vat.makeObject(() => 'from b'));
  const pa = a.enliven(sturdyRef(loc('b'), bytes('o')));
  const pb = b.enliven(sturdyRef(loc('a'), bytes('o')));
  const ra = a.vat.send(pa, [], { answer: true });
  const rb = b.vat.send(pb, [], { answer: true });
  const problems: string[] = [];
  if (ra === undefined || rb === undefined) return { problems: ['send with answer: true returned no promise'], summary: [] };
  const watch = new SessionWatch(h);
  watch.look();
  runRandom(h, prng(seed), [], () => watch.look());
  watch.look();
  // Both dials are served.
  if (h.DIALLED.length !== 2) problems.push(`${h.DIALLED.length} dials were made, not 2`);
  if (h.DIALS.length !== 0 || h.SERVED.length !== h.DIALLED.length) problems.push('a dial was not served');
  // On exactly one of the two connections a session is established at both ends.
  const both = h.SERVED.filter((s) => s.dialled.session?.state === 'established' && s.accepted.session?.state === 'established');
  if (both.length !== 1) problems.push(`${both.length} connections have a session established at both ends`);
  // Every session opened on the other connection ends without having been established.
  for (const s of h.SERVED) {
    if (both.includes(s)) continue;
    for (const x of [s.dialled.session, s.accepted.session]) {
      if (x === undefined) continue;
      if (x.state !== 'ended') problems.push(`a session on the other connection is ${x.state}`);
      if (watch.everEstablished.has(x)) problems.push('a session on the other connection was established');
    }
  }
  // No session that became established ends.
  for (const x of watch.everEstablished) if (x.state === 'ended') problems.push(`an established session ended: ${x.endReason ?? ''}`);
  // Both requests run on the established session: both promises fulfilled, both messages answered by
  // the other peer's object, no request fails.
  const show = (p: string, r: Ref): string => h.st(p, r);
  if (show('a', pa) !== 'fulfilled ref:import-object') problems.push(`a's promise: ${show('a', pa)}`);
  if (show('b', pb) !== 'fulfilled ref:import-object') problems.push(`b's promise: ${show('b', pb)}`);
  if (show('a', ra) !== 'fulfilled "from b"') problems.push(`a's message: ${show('a', ra)}`);
  if (show('b', rb) !== 'fulfilled "from a"') problems.push(`b's message: ${show('b', rb)}`);
  const ld = linkDiscipline(h);
  if (ld !== undefined) problems.push(ld);
  if (!wantSummary) return { problems, summary: [] };
  const summary = [
    `kept:${both.map((s) => `${s.from}>${s.to}`).join(',')}`,
    ...h.SERVED.map((s) => `${s.from}>${s.to} ${s.dialled.session?.state ?? 'none'}/${s.dialled.session?.endReason ?? '-'} ${s.accepted.session?.state ?? 'none'}/${s.accepted.session?.endReason ?? '-'}`),
    show('a', pa), show('b', pb), show('a', ra), show('b', rb),
    ...h.OUT.map((x) => h.show(x)),
  ];
  return { problems, summary };
}
