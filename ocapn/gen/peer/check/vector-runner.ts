// Runs the node's vector scripts: the harness block of spec/nodes/peer.md (kept verbatim in
// vectors.ts) is evaluated once per script, with the names it expects in scope, and each row's
// cells are evaluated in that scope (the cells are JavaScript over the harness's names).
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
import { HARNESS, SCRIPTS } from './vectors.ts';
import type { VectorRow, VectorScript } from './vectors.ts';

export type CreatePeer = typeof Unit.createPeer;

/** One script's scope: evaluates JavaScript over the harness's names. */
export interface Scope { run(code: string): unknown }

export function makeScope(createPeer: CreatePeer = Unit.createPeer): Scope {
  const names: Record<string, unknown> = {
    symbol, record, peerLocator, sturdyRef, samePeer, keyPairFromSeed, publicId, sessionId,
    encodeOp, decodeOp, descFromSyrup, descToSyrup, signEnvelope, verifyEnvelope, buildStartSession,
    Ref, createPeer, createHash,
  };
  const keys = Object.keys(names);
  const body = `${HARNESS}\nreset();\nconst v = {};\nreturn (code) => eval(code);\n`;
  const factory = new Function(...keys, body);
  const runner: unknown = Reflect.apply(factory, undefined, keys.map((k) => names[k]));
  if (typeof runner !== 'function') throw new TypeError('harness did not load');
  return {
    run(code: string): unknown {
      const r: unknown = Reflect.apply(runner, undefined, [code]);
      return r;
    },
  };
}

export interface RowResult { readonly output: unknown; readonly sha: unknown; readonly then: unknown }

/** Runs one row in `scope`: OUT = [], the step, then the three observations. */
export function runRow(scope: Scope, row: VectorRow): RowResult {
  scope.run('OUT = []');
  scope.run(row.step);
  const output = scope.run('OUT.map(show)');
  const sha = scope.run('digest()');
  const then = row.then === undefined ? true : scope.run(row.then);
  return { output, sha, then };
}

export function expected(row: VectorRow): RowResult {
  return { output: [...row.output], sha: row.sha, then: true };
}

export function findScript(name: string): VectorScript {
  const s = SCRIPTS.find((x) => x.name === name);
  if (s === undefined) throw new Error(`no script ${name}`);
  return s;
}

/** A runner that keeps one scope per script and runs each row's predecessors first if needed. */
export function rowRunner(createPeer: CreatePeer = Unit.createPeer) {
  const scopes = new Map<string, { scope: Scope; next: number }>();
  const run = (script: string, id: string): void => {
    const s = findScript(script);
    const idx = s.rows.findIndex((r) => r.id === id);
    assert.ok(idx >= 0, `row ${id} exists`);
    let st = scopes.get(script);
    if (st === undefined || st.next > idx) { st = { scope: makeScope(createPeer), next: 0 }; scopes.set(script, st); }
    // Rows skipped (by a name filter) are replayed without assertions so the state matches.
    while (st.next < idx) {
      const prev = s.rows[st.next]!;
      try { runRow(st.scope, prev); } catch { /* the row's own check reports it */ }
      st.next += 1;
    }
    const row = s.rows[idx]!;
    st.next = idx + 1;
    let got: RowResult;
    try {
      got = runRow(st.scope, row);
    } catch (e) {
      assert.fail(`row ${id} threw (no method of a Peer or Connection and no turn throws): ${String(e)}`);
    }
    assert.deepStrictEqual(got, expected(row), `vector ${id}`);
  };
  return run;
}
