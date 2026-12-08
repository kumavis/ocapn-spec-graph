// Runs the node's vector scripts. The notation block, the harness block and
// every cell are the node's own JavaScript (extracted into vectors-data.ts by
// gen-vectors.ts); they are evaluated in one scope per script, with the names
// the notation block imports bound to the dependency units and to the engine
// under test.
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { symbol, record } from '../../syrup/index.ts';
import { peerLocator, samePeer } from '../../locators/index.ts';
import { keyPairFromSeed, publicId, sessionId } from '../../crypto/index.ts';
import { buildStartSession, descFromSyrup, descToSyrup } from '../../messages/index.ts';
import { NOTATION, HARNESS, SCRIPTS } from './vectors-data.ts';
import type { VectorRow, VectorScript } from './vectors-data.ts';

/** The parts of an engine module the notation names. */
export interface EngineModule { readonly createVat: unknown; readonly Ref: unknown; readonly SessionError: unknown }

interface Scope {
  step(src: string): void;
  expr(src: string): unknown;
  resetOut(): void;
  out(): unknown;
  resetV(): void;
}

function isScope(x: unknown): x is Scope {
  return typeof x === 'object' && x !== null &&
    'step' in x && typeof x.step === 'function' &&
    'expr' in x && typeof x.expr === 'function' &&
    'resetOut' in x && typeof x.resetOut === 'function' &&
    'out' in x && typeof x.out === 'function' &&
    'resetV' in x && typeof x.resetV === 'function';
}

const PARAMS = ['symbol', 'record', 'peerLocator', 'samePeer', 'keyPairFromSeed', 'publicId', 'sessionId',
  'buildStartSession', 'descFromSyrup', 'descToSyrup', 'createVat', 'Ref', 'SessionError', 'isDeepStrictEqual'];

const BODY = `${NOTATION}
${HARNESS}
let v = {};
return {
  step(src) { eval(src); },
  expr(src) { return eval('(' + src + '\\n)'); },
  resetOut() { OUT = []; },
  out() { return OUT; },
  resetV() { v = {}; },
};`;

/** A fresh scope: the notation and harness blocks evaluated once, as one script's scope. */
export function newScope(unit: EngineModule): Scope {
  const factory = new Function(...PARAMS, BODY);
  const made: unknown = factory(symbol, record, peerLocator, samePeer, keyPairFromSeed, publicId, sessionId,
    buildStartSession, descFromSyrup, descToSyrup, unit.createVat, unit.Ref, unit.SessionError, isDeepStrictEqual);
  if (!isScope(made)) throw new Error('harness scope did not build');
  return made;
}

export function findScript(name: string): VectorScript {
  const s = SCRIPTS.find((x) => x.name === name);
  if (!s) throw new Error(`no script ${name}`);
  return s;
}

/** Runs a row's step in `scope` as its script's mode says; returns OUT. */
export function stepRow(scope: Scope, script: VectorScript, row: VectorRow): unknown {
  if (script.mode === 'fresh') {
    scope.resetV();
    scope.resetOut();
  } else if (script.mode === 'prelude') {
    scope.resetV();
    scope.step('setup(); rx(START_P);');
    scope.resetOut();
  } else {
    scope.resetOut();
  }
  scope.step(row.step);
  return scope.out();
}

/** Runs rows in order, one scope per script, asserting output and `then` as the node's Vectors section says. */
export function vectorRunner(unit: EngineModule): { row(script: string, id: string): void } {
  let currentName = '';
  let scope: Scope | undefined;
  let next = 0;
  return {
    row(name: string, id: string): void {
      const script = findScript(name);
      const index = script.rows.findIndex((r) => r.id === id);
      const row = script.rows[index];
      if (!row) throw new Error(`no row ${id}`);
      if (currentName !== name || scope === undefined || index !== next) {
        // A new script, or rows run out of order: replay the script's earlier rows in a fresh scope.
        currentName = name;
        scope = newScope(unit);
        for (const earlier of script.rows.slice(0, index)) {
          try { stepRow(scope, script, earlier); } catch { /* reported by that row's own test */ }
        }
      }
      next = index + 1;
      const out = stepRow(scope, script, row);
      const expected = scope.expr(row.output === '' ? '[]' : row.output);
      assert.deepStrictEqual(out, expected, `${row.id}: output of step \`${row.step}\``);
      if (row.then !== '') {
        assert.equal(scope.expr(row.then), true, `${row.id}: then \`${row.then}\``);
      }
    },
  };
}
