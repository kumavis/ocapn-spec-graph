// Runs the node's vector rows (vectors.ts) as the node says: each table is a
// script whose rows run in order in one scope, over the notation and harness
// blocks of the node, with the dependency contracts and this unit's contract.
// To run a row: OUT = [], run the step, OUT deep-equals the output list, then
// the `then` expression is true. HB and CH rows each get a fresh scope; X and
// ZA rows a fresh scope preceded by `setup(); rx(START_P);` and an emptied v.
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { symbol, record } from '../../syrup/index.ts';
import { peerLocator, samePeer } from '../../locators/index.ts';
import { keyPairFromSeed, publicId, sessionId } from '../../crypto/index.ts';
import { buildStartSession, descFromSyrup, descToSyrup } from '../../messages/index.ts';
import { createVat, Ref, SessionError } from '../index.ts';
import { NOTATION, HARNESS, SCRIPTS } from './vectors.ts';
import type { VectorScript } from './vectors.ts';

interface RowFns {
  step(): void;
  output(): unknown;
  then(): unknown;
}

interface Scope {
  resetOut(): void;
  out(): unknown;
  resetV(): void;
  preamble(): void;
  rows: Record<string, RowFns>;
}

function isScope(x: unknown): x is Scope {
  if (typeof x !== 'object' || x === null) return false;
  return typeof Reflect.get(x, 'resetOut') === 'function' && typeof Reflect.get(x, 'out') === 'function' &&
    typeof Reflect.get(x, 'resetV') === 'function' && typeof Reflect.get(x, 'preamble') === 'function' &&
    typeof Reflect.get(x, 'rows') === 'object';
}

const DEPS = {
  symbol, record, peerLocator, samePeer, keyPairFromSeed, publicId, sessionId,
  buildStartSession, descFromSyrup, descToSyrup, createVat, Ref, SessionError, isDeepStrictEqual,
};

function makeScope(script: VectorScript, only: string | undefined): Scope {
  const rows = script.rows.filter((r) => only === undefined || r.id === only).map((r) =>
    `${JSON.stringify(r.id)}: {\n step: () => { ${r.step}; },\n output: () => (${r.output}),\n then: () => (${r.then ?? 'true'}),\n}`);
  const body = [
    '"use strict";',
    `const { ${Object.keys(DEPS).join(', ')} } = deps;`,
    NOTATION,
    HARNESS,
    'let v = {};',
    'return {',
    '  resetOut() { OUT = []; },',
    '  out() { return OUT; },',
    '  resetV() { v = {}; },',
    '  preamble() { setup(); rx(START_P); },',
    `  rows: {\n${rows.join(',\n')}\n},`,
    '};',
  ].join('\n');
  const factory = new Function('deps', body);
  const scope: unknown = Reflect.apply(factory, undefined, [DEPS]);
  if (!isScope(scope)) throw new Error('vector scope did not build');
  return scope;
}

const scopes = new Map<string, Scope>();

/** Runs one row of one script, in the order the checks call them (the file order). */
export function runRow(scriptName: string, rowId: string): void {
  const script = SCRIPTS.find((s) => s.name === scriptName);
  if (script === undefined) throw new Error('no script ' + scriptName);
  const row = script.rows.find((r) => r.id === rowId);
  if (row === undefined) throw new Error('no row ' + rowId);
  let scope: Scope;
  if (script.mode === 'chain') {
    const known = scopes.get(scriptName);
    scope = known ?? makeScope(script, undefined);
    scopes.set(scriptName, scope);
  } else {
    scope = makeScope(script, rowId);
    if (script.mode === 'established') scope.preamble();
  }
  const fns = scope.rows[rowId];
  if (fns === undefined) throw new Error('no row function ' + rowId);
  // v is one object per chained script (made with its scope); an independent row empties it.
  if (script.mode !== 'chain') scope.resetV();
  scope.resetOut();
  fns.step();
  assert.deepStrictEqual(scope.out(), fns.output(), `${rowId}: output`);
  if (row.then !== undefined) assert.equal(fns.then(), true, `${rowId}: then \`${row.then}\``);
}
