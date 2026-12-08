// Runs the vector rows of spec/nodes/session.md (data in vectors.ts) as the
// node's ## Vectors section says: each script's cells are JavaScript over the
// notation and harness blocks, evaluated in one scope per script.
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { symbol, record } from '../../syrup/index.ts';
import { peerLocator, samePeer } from '../../locators/index.ts';
import { keyPairFromSeed, publicId, sessionId } from '../../crypto/index.ts';
import { buildStartSession, descFromSyrup, descToSyrup } from '../../messages/index.ts';
import * as Unit from '../index.ts';
import { HARNESS, NOTATION, SCRIPTS } from './vectors.ts';
import type { VectorRow, VectorScript } from './vectors.ts';

type Thunk = () => unknown;

interface CompiledRow { readonly step: Thunk; readonly output: Thunk; readonly then: Thunk | null }

interface Scope {
  readonly rows: ReadonlyMap<string, CompiledRow>;
  readonly resetOut: Thunk;
  readonly getOut: Thunk;
  readonly prelude: Thunk;
}

const DEP_NAMES = [
  'symbol', 'record', 'peerLocator', 'samePeer', 'keyPairFromSeed', 'publicId', 'sessionId',
  'buildStartSession', 'descFromSyrup', 'descToSyrup', 'createSession', 'Ref', 'SessionError', 'isDeepStrictEqual',
] as const;

/** The unit's names the cells use; a parameter so that compare.ts can run the rows against any generation. */
export interface UnitNames { readonly createSession: unknown; readonly Ref: unknown; readonly SessionError: unknown }

function depValues(unit: UnitNames): readonly unknown[] {
  return [
    symbol, record, peerLocator, samePeer, keyPairFromSeed, publicId, sessionId,
    buildStartSession, descFromSyrup, descToSyrup, unit.createSession, unit.Ref, unit.SessionError, isDeepStrictEqual,
  ];
}

function isThunk(x: unknown): x is Thunk {
  return typeof x === 'function';
}

function field(obj: unknown, key: string): unknown {
  if (typeof obj !== 'object' || obj === null) throw new TypeError(`not an object reading ${key}`);
  return Reflect.get(obj, key);
}

function thunk(obj: unknown, key: string): Thunk {
  const f = field(obj, key);
  if (!isThunk(f)) throw new TypeError(`${key} is not a function`);
  return f;
}

function compile(script: VectorScript, unit: UnitNames): Scope {
  let body = '"use strict";\n' + NOTATION + '\n' + HARNESS + '\nlet v = {};\nconst __rows = {\n';
  for (const r of script.rows) {
    body += `  ${JSON.stringify(r.id)}: {\n    step: () => { ${r.step}; },\n    output: () => (${r.output}),\n`;
    body += r.then === null ? '    then: null,\n  },\n' : `    then: () => (${r.then}),\n  },\n`;
  }
  body += '};\nreturn { rows: __rows, resetOut: () => { OUT = []; }, getOut: () => OUT,\n';
  body += '  prelude: () => { setup(); rx(START_P); v = {}; } };\n';
  const fn = new Function(...DEP_NAMES, body);
  const scope: unknown = Reflect.apply(fn, undefined, depValues(unit));
  const rowsObj = field(scope, 'rows');
  const rows = new Map<string, CompiledRow>();
  for (const r of script.rows) {
    const entry = field(rowsObj, r.id);
    const thenF = field(entry, 'then');
    rows.set(r.id, {
      step: thunk(entry, 'step'),
      output: thunk(entry, 'output'),
      then: thenF === null ? null : thunk(entry, 'then'),
    });
  }
  return { rows, resetOut: thunk(scope, 'resetOut'), getOut: thunk(scope, 'getOut'), prelude: thunk(scope, 'prelude') };
}

const scopes = new Map<string, Scope>();

function attempt(what: string, row: VectorRow, f: Thunk): unknown {
  try {
    return f();
  } catch (e) {
    const desc = e instanceof Error ? `${e.name}${'code' in e ? ` ${String(e.code)}` : ''}: ${e.message}` : String(e);
    return assert.fail(`${row.id}: ${what} threw ${desc}`);
  }
}

/** Runs one row; rows of a sequential script must be run in table order. */
export function runRow(scriptName: string, rowId: string): void {
  const script = SCRIPTS.find((s) => s.name === scriptName);
  if (!script) throw new Error(`no script ${scriptName}`);
  const row = script.rows.find((r) => r.id === rowId);
  if (!row) throw new Error(`no row ${rowId}`);
  let scope = scopes.get(scriptName);
  if (!scope) {
    scope = compile(script, Unit);
    scopes.set(scriptName, scope);
  }
  const compiled = scope.rows.get(rowId);
  if (!compiled) throw new Error(`row ${rowId} not compiled`);
  if (script.mode === 'established') attempt('setup(); rx(START_P)', row, scope.prelude);
  scope.resetOut();
  attempt('step', row, compiled.step);
  const out = scope.getOut();
  const expected = attempt('output', row, compiled.output);
  assert.deepStrictEqual(out, expected, `${row.id}: output of \`${row.step}\``);
  if (compiled.then !== null) {
    const ok = attempt('then', row, compiled.then);
    assert.equal(ok, true, `${row.id}: then \`${row.then ?? ''}\``);
  }
}

/** One row's outcome as plain data, for compare.ts: what it output, its then value, or what it threw. */
export interface RowOutcome { readonly id: string; readonly out: unknown; readonly then: unknown; readonly threw: string | null }

function describe(e: unknown): string {
  if (e instanceof Error) return `${e.name}${'code' in e ? ` ${String(e.code)}` : ''}`;
  return typeof e;
}

/** Runs a whole script against `unit` and returns each row's outcome without asserting. */
export function runScriptOutcomes(unit: UnitNames, scriptName: string): RowOutcome[] {
  const script = SCRIPTS.find((s) => s.name === scriptName);
  if (!script) throw new Error(`no script ${scriptName}`);
  const scope = compile(script, unit);
  const results: RowOutcome[] = [];
  for (const row of script.rows) {
    const compiled = scope.rows.get(row.id);
    if (!compiled) throw new Error(`row ${row.id} not compiled`);
    let threw: string | null = null;
    let thenValue: unknown = null;
    try {
      if (script.mode === 'established') scope.prelude();
      scope.resetOut();
      compiled.step();
      if (compiled.then !== null) thenValue = compiled.then();
    } catch (e) {
      threw = describe(e);
    }
    results.push({ id: row.id, out: scope.getOut(), then: thenValue, threw });
  }
  return results;
}
