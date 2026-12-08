// A typed fixture for hand-written checks of the unit: one vat, session S
// (and optionally T), outputs recorded as canonical text tagged by session.
import * as Unit from '../index.ts';
import type { Op } from '../../messages/index.ts';
import { canonOp } from './canon.ts';
import { kp, LOCS, start, bytes } from './scenario.ts';

export interface Fx {
  readonly V: Unit.Vat;
  readonly S: Unit.Session;
  T: Unit.Session | undefined;
  readonly turns: Unit.Turn[];
  readonly events: string[];
  readonly fixtures: Map<string, Unit.Ref>;
  /** canonical text of the operations emitted since the last call (T's prefixed with 'T:') */
  take(): string[];
  run(): void;
  rx(op: Op): void;
  rxT(op: Op): void;
  openT(extra?: Partial<Unit.SessionOptions>): Unit.Session;
}

export interface FxOptions {
  readonly session?: Partial<Unit.SessionOptions>;
  readonly vat?: Partial<Omit<Unit.VatOptions, 'enqueue'>>;
  readonly establish?: boolean;
}

export function setup(o: FxOptions = {}): Fx {
  const outs: string[] = [];
  const turns: Unit.Turn[] = [];
  const events: string[] = [];
  const fixtures = new Map<string, Unit.Ref>();
  const V = Unit.createVat({ ...o.vat, enqueue: (t) => { turns.push(t); events.push('enqueue'); } });
  const fetch = (swiss: Uint8Array): Unit.Ref | undefined => fixtures.get(new TextDecoder().decode(swiss));
  const S = V.openSession({
    keyPair: kp('S'), location: LOCS.S, fetch,
    output: (op) => { outs.push(canonOp(op)); },
    onEnd: (r) => { events.push(`end:${r}`); },
    ...o.session,
  });
  fixtures.set('echo', V.makeObject((args) => args));
  fixtures.set('first', V.makeObject((args) => args[0] ?? 'none'));
  fixtures.set('pair', V.makeObject(() => { const p = V.makePromise(); return [p.promise, p.resolver]; }));
  const fx: Fx = {
    V, S, T: undefined, turns, events, fixtures,
    take(): string[] { return outs.splice(0, outs.length); },
    run(): void { for (let i = 0; i < turns.length && i < 1_000_000; i++) { const t = turns[i]; if (t) t(); } turns.length = 0; },
    rx(op: Op): void { S.receive(op); },
    rxT(op: Op): void { if (!fx.T) throw new Error('no T'); fx.T.receive(op); },
    openT(extra: Partial<Unit.SessionOptions> = {}): Unit.Session {
      const T = V.openSession({
        keyPair: kp('S'), location: LOCS.S, fetch,
        output: (op) => { outs.push(`T:${canonOp(op)}`); },
        onEnd: (r) => { events.push(`T:end:${r}`); },
        ...extra,
      });
      fx.T = T;
      return T;
    },
  };
  if (o.establish !== false) {
    S.receive(start('P', 'P'));
  }
  fx.take();
  return fx;
}

/** canonical text of expected operations, T's tagged with 'T:' */
export const want = (...ops: (Op | { readonly T: Op })[]): string[] =>
  ops.map((x) => ('T' in x ? `T:${canonOp(x.T)}` : canonOp(x)));

export const fetchOp = (name: string): readonly [symbol, Uint8Array] => [Symbol.for('fetch'), bytes(name)];

export function nest(n: number, x: Unit.Value): Unit.Value {
  let v = x;
  for (let i = 0; i < n; i++) v = [v];
  return v;
}

export function throwsCode(f: () => unknown, code: string): boolean {
  try { f(); return false; } catch (e) { return e instanceof Unit.SessionError && e.code === code; }
}
