// Helpers of the adversary tests of hole session-0027 (not a check file): the
// reviewer's shared helper `h.ts`, ported. What fixtures.ts already has (keys,
// locators, descriptor and operation builders) is taken from there; this file
// adds the reviewer's recorded vat (`world`), the start operations it used, the
// deep-frozen test, and typed stand-ins for the reviewer's untyped reads.
import { peerLocator } from '../../locators/index.ts';
import { buildStartSession, descFromSyrup } from '../../messages/index.ts';
import type { Op, Descriptor } from '../../messages/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { createVat, Ref } from '../index.ts';
import type { SessionOptions, VatOptions, Turn, Value } from '../index.ts';
import { kp, SEED_S, SEED_P, SEED_X, LOC_S, LOC_P } from './fixtures.ts';

export const LOC_X = peerLocator('tcp-testing-only', 'peer-x');
export const START_S = buildStartSession(kp(SEED_S).privateKey, LOC_S);
export const START_P = buildStartSession(kp(SEED_P).privateKey, LOC_P);
export const START_C = buildStartSession(kp(SEED_X).privateKey, LOC_X);

/** The UTF-8 bytes of a string. */
export const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);

/** descFromSyrup, as the reviewer's `td`. */
export const td = (d: SyrupValue): Descriptor => descFromSyrup(d);

/** One operation a named session emitted, as the reviewer recorded it: `{ [name]: op }`. */
export type Named = Record<string, Op>;

/** A vat with a turn queue and a recorder of what each session emits. */
export function world(vatExtra: Partial<Omit<VatOptions, 'enqueue'>> = {}) {
  const turns: Turn[] = [];
  const out: Named[] = [];
  const ends: string[] = [];
  const V = createVat({ enqueue: (t: Turn) => { turns.push(t); }, ...vatExtra });
  const open = (name: string, extra: Partial<Omit<SessionOptions, 'output'>> = {}) => V.openSession({
    keyPair: kp(SEED_S), location: LOC_S,
    output: (op: Op) => { out.push({ [name]: op }); },
    onEnd: (r: string) => { ends.push(name + ':' + r); },
    ...extra,
  });
  const run = (): void => { for (let i = 0; i < turns.length; i++) turns[i]!(); turns.length = 0; };
  const take = (): Named[] => out.splice(0);
  return { V, open, run, take, turns, out, ends };
}

/** Deeply frozen except Uint8Arrays. */
export function deeplyFrozen(x: unknown, seen = new Set<unknown>()): boolean {
  if (typeof x !== 'object' || x === null || x instanceof Uint8Array || seen.has(x)) return true;
  seen.add(x);
  if (!Object.isFrozen(x)) return false;
  return Object.values(x).every((v) => deeplyFrozen(v, seen));
}

/** `o[k]` as JavaScript reads it (a TypeError on undefined or null), for the reviewer's untyped reads. */
export function get(o: unknown, k: string | number): unknown {
  if (o === undefined || o === null) throw new TypeError(`cannot read property ${String(k)} of ${String(o)}`);
  return Reflect.get(Object(o), k);
}

/** The value as a Ref; throws when it is not one (where the reviewer passed a captured value on untyped). */
export function asRef(x: unknown, what: string): Ref {
  if (!(x instanceof Ref)) throw new Error(what + ' is not a Ref');
  return x;
}

export type { Value };
