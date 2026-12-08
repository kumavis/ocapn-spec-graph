// Runs the node's vector tables with the node's own harness block (vectors-data.ts), as the node says:
// each table's rows in order, in one scope, after reset(), with `v` an empty object.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { symbol, record } from '../../syrup/index.ts';
import { peerLocator, sturdyRef, samePeer } from '../../locators/index.ts';
import { keyPairFromSeed, publicId, sessionId } from '../../crypto/index.ts';
import {
  encodeOp, decodeOp, descFromSyrup, descToSyrup, signEnvelope, verifyEnvelope, buildStartSession,
} from '../../messages/index.ts';
import { Ref } from '../../session/index.ts';
import * as Unit from '../index.ts';
import { HARNESS, TABLES } from './vectors-data.ts';
import type { VectorRow } from './vectors-data.ts';

export interface TableScope {
  exec(src: string): unknown;
  shown(): unknown;
  digest(): unknown;
  clear(): void;
}

const fnOf = (obj: unknown, name: string): ((...a: unknown[]) => unknown) => {
  if (typeof obj !== 'object' || obj === null) throw new Error('scope is not an object');
  const f: unknown = Reflect.get(obj, name);
  if (typeof f !== 'function') throw new Error(`scope has no ${name}`);
  return (...a: unknown[]): unknown => Reflect.apply(f, obj, a);
};

/** A fresh scope of the harness block, joined to `createPeer` of the unit given. */
export function newScope(unit: typeof Unit = Unit): TableScope {
  const deps: Record<string, unknown> = {
    symbol, record, peerLocator, sturdyRef, samePeer, keyPairFromSeed, publicId, sessionId,
    encodeOp, decodeOp, descFromSyrup, descToSyrup, signEnvelope, verifyEnvelope, buildStartSession,
    Ref, createPeer: unit.createPeer, createHash,
  };
  const names = Object.keys(deps);
  const body = `${HARNESS}
reset();
const v = {};
return {
  exec: (__src) => eval(__src),
  shown: () => OUT.map(show),
  digest: () => digest(),
  clear: () => { OUT = []; },
};`;
  const make = new Function(...names, body);
  const api: unknown = Reflect.apply(make, undefined, names.map((n) => deps[n]));
  const exec = fnOf(api, 'exec');
  const shown = fnOf(api, 'shown');
  const digest = fnOf(api, 'digest');
  const clear = fnOf(api, 'clear');
  return { exec: (s) => exec(s), shown: () => shown(), digest: () => digest(), clear: () => { clear(); } };
}

/** Runs one row on `scope`: OUT = [], the step, then the three comparisons. */
export function checkRow(scope: TableScope, row: VectorRow): void {
  scope.clear();
  scope.exec(row.step);
  assert.deepStrictEqual(scope.shown(), [...row.output], `${row.id}: output`);
  assert.equal(scope.digest(), row.sha, `${row.id}: sha`);
  if (row.then !== '-') assert.equal(scope.exec(row.then), true, `${row.id}: then ${row.then}`);
}

const scopes = new Map<string, TableScope>();

/** The i-th row of table `key`, in the table's scope (created at its first row). */
export function runRow(key: string, i: number): void {
  const table = TABLES.find((t) => t.key === key);
  if (table === undefined) throw new Error(`no table ${key}`);
  let scope = scopes.get(key);
  if (scope === undefined || i === 0) { scope = newScope(); scopes.set(key, scope); }
  const row = table.rows[i];
  if (row === undefined) throw new Error(`no row ${key}[${i}]`);
  checkRow(scope, row);
}
