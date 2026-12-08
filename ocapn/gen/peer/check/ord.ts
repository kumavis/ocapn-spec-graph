// PEER-ORD-1 and PEER-ORD-2: the families of the node's "Message order", built in one network of
// peers of the unit (v owns V; b, c, d are B, C, D), each run a seeded choice of events.
import { Ref } from '../../session/index.ts';
import type { Value, ValueList } from '../../session/index.ts';
import { sturdyRef } from '../../locators/index.ts';
import { Net, loc, bytes } from './net.ts';
import type { UnitModule } from './net.ts';
import { Rng } from './prng.ts';

export const FAMILIES = [
  'a-object', 'a-presence', 'b1', 'b2', 'b3', 'c-V-carol', 'c-V-bob', 'c-C-carol', 'c-C-bob', 'c-C-D',
] as const;
export type Family = typeof FAMILIES[number];

export interface OrdResult {
  /** What PEER-ORD-1 promises and the run broke. */
  readonly diffs: string[];
  /** Some object received a later message before an earlier one. */
  readonly lost: boolean;
  readonly logs: Record<string, string[]>;
}

const isM = (v: Value | undefined): v is string => typeof v === 'string' && /^m\d+$/.test(v);

export function ordRun(unit: UnitModule, family: Family, k: number, answer: boolean, seed: number, flush: boolean): OrdResult {
  const net = new Net(unit);
  const V = net.mk('v', { flush }); const B = net.mk('b', { flush });
  const C = net.mk('c', { flush }); const D = net.mk('d', { flush });
  const logs: Record<string, string[]> = {};
  const logged = (name: string, args: ValueList): boolean => {
    if (!isM(args[0])) return false;
    (logs[name] ??= []).push(args[0]);
    return true;
  };
  const refs: Record<string, Ref | undefined> = {};
  const get = (n: string): Ref => { const r = refs[n]; if (r === undefined) throw new Error(`no ref ${n}`); return r; };

  // Objects. bob's and carol's behaviour for x and for the call bob makes are the family's choice.
  refs['vo'] = V.vat.makeObject((args) => { logged('vo', args); return true; });
  refs['vcarol'] = V.vat.makeObject((args) => {
    if (logged('vcarol', args)) return true;
    return family === 'c-V-carol' ? get('vcarol') : get('t');
  });
  refs['bo2'] = B.vat.makeObject((args) => { logged('bo2', args); return true; });
  refs['bob'] = B.vat.makeObject((args) => {
    if (logged('bob', args)) return true;
    switch (family) {
      case 'b1': return get('bo2');
      case 'b2': return args[0]!;
      case 'b3': return get('b:co');
      case 'c-V-carol': case 'c-V-bob': {
        const target = args[0];
        if (!(target instanceof Ref)) throw new Error('x carries no presence');
        return B.vat.send(target, ['c'], { answer: true })!;
      }
      default: return B.vat.send(get('b:carol'), ['c'], { answer: true })!;
    }
  });
  refs['co'] = C.vat.makeObject((args) => { logged('co', args); return true; });
  refs['ccarol'] = C.vat.makeObject((args) => {
    if (logged('ccarol', args)) return true;
    return family === 'c-C-carol' ? get('ccarol') : family === 'c-C-bob' ? get('c:bob') : get('c:do');
  });
  refs['do'] = D.vat.makeObject((args) => { logged('do', args); return true; });
  B.register(bytes('bob'), get('bob'));
  B.register(bytes('bo2'), get('bo2'));
  C.register(bytes('co'), get('co'));
  C.register(bytes('carol'), get('ccarol'));
  D.register(bytes('do'), get('do'));

  // The presences the family names, each got by its holder's enliven, events then run until none is left
  // (one presence at a time, so that the setup itself crosses no dials).
  const presences: [string, ReturnType<typeof V.enliven>, string][] = [];
  const hold = (name: string, holder: typeof V, owner: string, swiss: string): void => {
    presences.push([name, holder.enliven(sturdyRef(loc(owner), bytes(swiss))), name]);
    net.go();
  };
  if (family === 'a-presence') hold('r', V, 'b', 'bo2');
  if (family !== 'a-object' && family !== 'a-presence') hold('t', V, 'b', 'bob');
  if (family === 'b3') hold('b:co', B, 'c', 'co');
  if (family.startsWith('c-C')) hold('b:carol', B, 'c', 'carol');
  if (family === 'c-C-bob') hold('c:bob', C, 'b', 'bob');
  if (family === 'c-C-D') hold('c:do', C, 'd', 'do');
  const diffs: string[] = [];
  for (const [name, p] of presences) {
    const holder = name.startsWith('b:') ? B : name.startsWith('c:') ? C : V;
    const s = holder.vat.settlement(p);
    if (s.state !== 'fulfilled' || !(s.value instanceof Ref)) { diffs.push(`setup: ${name} ${s.state}`); return { diffs, lost: false, logs }; }
    refs[name] = s.value;
  }

  // The run: the application's sends are events too (x first, then m1 to mk), and everything else.
  const sends: (() => void)[] = [];
  let r: Ref | undefined = family === 'a-object' ? get('vo') : family === 'a-presence' ? get('r') : undefined;
  if (r === undefined) {
    const xargs: Value[] = family === 'b2' ? [get('vo')] : family.startsWith('c-V') ? [get('vcarol')] : ['x'];
    sends.push(() => { r = V.vat.send(get('t'), xargs, { answer: true })!; });
  }
  for (let i = 1; i <= k; i++) sends.push(() => { V.vat.send(r!, [`m${i}`], answer ? { answer: true } : {}); });
  let next = 0;
  const app = (): boolean => { sends[next]!(); next += 1; return next < sends.length; };
  net.runRandom(new Rng(seed), app);

  // What PEER-ORD-1 promises.
  let lost = false;
  for (const [o, log] of Object.entries(logs)) {
    log.forEach((m, p) => {
      const j = Number(m.slice(1));
      for (let i = 1; i < j; i++) if (!log.slice(0, p).includes(`m${i}`)) lost = true;
    });
    if (lost) diffs.push(`${o} received ${log.join(',')}`);
  }
  const all = Object.values(logs).some((log) => Array.from({ length: k }, (_v, i) => `m${i + 1}`).every((m) => log.includes(m)));
  if (!all) diffs.push(`no object received all of m1..m${k}: ${JSON.stringify(logs)}`);
  const endedSessions = net.sessions().filter((s) => s.state === 'ended');
  if (endedSessions.length > 0) diffs.push(`${endedSessions.length} sessions ended (${endedSessions.map((s) => s.endReason).join(',')})`);
  if (net.out.some((e) => e.item !== 'close' && e.item.type === 'op:abort')) diffs.push('an op:abort was sent');
  if (net.dials.length > 0) diffs.push('a dial left unserved');
  if (next < sends.length) diffs.push('the application did not send everything');
  diffs.push(...net.violations());
  return { diffs, lost, logs };
}
