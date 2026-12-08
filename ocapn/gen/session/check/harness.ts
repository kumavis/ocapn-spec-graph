// Helper, not a check: runs the node's vector scripts (vectors.ts) exactly as the
// node's "Vectors" section says, with its notation and harness blocks evaluated
// verbatim as JavaScript in one scope per script.
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { symbol, record } from '../../syrup/index.ts';
import { peerLocator, samePeer } from '../../locators/index.ts';
import { keyPairFromSeed, publicId, sessionId } from '../../crypto/index.ts';
import { buildStartSession, descFromSyrup, descToSyrup } from '../../messages/index.ts';
import { NOTATION, HARNESS, SCRIPTS } from './vectors.ts';
import type { VectorScript } from './vectors.ts';

/** What the scripts need of the unit: its three runtime exports. */
export interface UnitLike {
  readonly createVat: unknown;
  readonly Ref: unknown;
  readonly SessionError: unknown;
}

export interface ScriptRunner {
  readonly script: VectorScript;
  /** Runs row `index` (rows of a 'script' must be run in order) and asserts its output and then. */
  runRow(index: number): void;
  /** Runs row `index` and returns what it emitted and whether its then held (for compare.ts). */
  observe(index: number): { readonly out: unknown; readonly then: unknown };
}

const DEP_NAMES = [
  'symbol', 'record', 'peerLocator', 'samePeer', 'keyPairFromSeed', 'publicId', 'sessionId',
  'buildStartSession', 'descFromSyrup', 'descToSyrup', 'isDeepStrictEqual', 'createVat', 'Ref', 'SessionError',
] as const;

function source(script: VectorScript): string {
  const rows = script.rows.map((r) =>
    `{ step: () => { ${r.step}; }, output: () => (${r.output}), then: () => (${r.then === '' ? 'true' : r.then}) }`);
  return [
    '"use strict";',
    `const { ${DEP_NAMES.join(', ')} } = deps;`,
    NOTATION,
    HARNESS,
    'let v = {};',
    `const ROWS = [\n${rows.join(',\n')}\n];`,
    'return {',
    '  step: (i) => { ROWS[i].step(); },',
    '  output: (i) => ROWS[i].output(),',
    '  then: (i) => ROWS[i].then(),',
    '  reset: () => { OUT = []; },',
    '  out: () => OUT,',
    '  clearV: () => { v = {}; },',
    '  establish: () => { setup(); rx(START_P); },',
    '};',
  ].join('\n');
}

function member(api: unknown, name: string): (...args: unknown[]) => unknown {
  const f: unknown = typeof api === 'object' && api !== null ? Reflect.get(api, name) : undefined;
  if (typeof f !== 'function') throw new Error(`harness member ${name} missing`);
  return (...args: unknown[]): unknown => Reflect.apply(f, undefined, args);
}

export function scriptRunner(unit: UnitLike, name: string): ScriptRunner {
  const script = SCRIPTS.find((s) => s.name === name);
  if (script === undefined) throw new Error(`no script ${name}`);
  const deps: Record<string, unknown> = {
    symbol, record, peerLocator, samePeer, keyPairFromSeed, publicId, sessionId,
    buildStartSession, descFromSyrup, descToSyrup, isDeepStrictEqual,
    createVat: unit.createVat, Ref: unit.Ref, SessionError: unit.SessionError,
  };
  const make: unknown = Reflect.construct(Function, ['deps', source(script)]);
  if (typeof make !== 'function') throw new Error('Function constructor failed');
  const api: unknown = Reflect.apply(make, undefined, [deps]);
  const step = member(api, 'step');
  const output = member(api, 'output');
  const then = member(api, 'then');
  const reset = member(api, 'reset');
  const out = member(api, 'out');
  const clearV = member(api, 'clearV');
  const establish = member(api, 'establish');
  const prepare = (): void => {
    if (script.mode === 'established') { clearV(); establish(); }
    reset();
  };
  return {
    script,
    runRow(index: number): void {
      const row = script.rows[index];
      if (row === undefined) throw new Error('no row');
      prepare();
      step(index);
      assert.deepStrictEqual(out(), output(index), `vector ${row.id}: output`);
      if (row.then !== '') assert.equal(then(index), true, `vector ${row.id}: then ${row.then}`);
    },
    observe(index: number): { readonly out: unknown; readonly then: unknown } {
      prepare();
      step(index);
      return { out: out(), then: then(index) };
    },
  };
}
