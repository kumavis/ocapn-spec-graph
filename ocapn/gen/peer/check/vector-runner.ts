// Runs one vector row as ## Vectors says: the rows of a table run in order in one scope, after
// reset() (a fresh Harness at the table's first row); OUT = [], the step, then the output, the
// digest and the `then` expression.
import assert from 'node:assert/strict';
import { VECTORS } from './vectors.ts';
import { Harness, runCell } from './harness.ts';
import type { CreatePeer } from './harness.ts';

const scopes = new Map<string, Harness>();

export function runVectorRow(createPeer: CreatePeer, id: string): void {
  const row = VECTORS.find((r) => r.id === id);
  if (row === undefined) throw new Error(`no vector row ${id}`);
  const first = VECTORS.find((r) => r.table === row.table);
  let h = scopes.get(row.table);
  if (first === row || h === undefined) {
    h = new Harness(createPeer);
    scopes.set(row.table, h);
  }
  h.OUT = [];
  runCell(h, row.step, false);
  const harness = h;
  assert.deepStrictEqual(h.OUT.map((x) => harness.show(x)), [...row.output], `${id}: output`);
  assert.equal(h.digest(), row.sha, `${id}: sha`);
  if (row.then !== null) assert.equal(runCell(h, row.then, true), true, `${id}: then ${row.then}`);
}
