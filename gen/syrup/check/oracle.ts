// Stream oracle: what a stream decoder must do for a byte sequence and a
// chunking, derived from `decodePrefix` on growing prefixes (SYRUP-STREAM-1,
// SYRUP-STREAM-9, SYRUP-PREFIX-4), and a runner that records what it did.
import assert from 'node:assert/strict';
import { createStreamDecoder, decodePrefix, SyrupError } from '../index.ts';
import type { DecodeOptions, SyrupValue } from '../index.ts';
import { describe, hexOf, NOTHING, splitBy } from './helpers.ts';
import { expectedPushes } from './ref.ts';
import type { PushExpect, StreamPlan } from './ref.ts';

/** The trigger index of the error decodePrefix throws on `bytes` (relative), found from growing prefixes. */
export function triggerIndexByPrefixes(bytes: Uint8Array, options: DecodeOptions | undefined): number {
  // Linear scan: also checks that every shorter prefix is `incomplete` (SYRUP-DEC-15).
  for (let t = 0; t < bytes.length; t++) {
    let threw = false;
    try {
      const r = decodePrefix(bytes.subarray(0, t + 1), options);
      assert.equal(r.status, 'incomplete', `prefix of length ${t + 1} of a throwing input returned ok`);
    } catch (e) {
      assert.ok(e instanceof SyrupError, `prefix of length ${t + 1}: ${describe(e)}`);
      threw = true;
    }
    if (threw) return t;
  }
  throw new Error('triggerIndexByPrefixes: no prefix throws');
}

/** Values and fault of S by repeated decodePrefix of the unit itself (SYRUP-STREAM-1). */
export function planByDecodePrefix(bytes: Uint8Array, options: DecodeOptions | undefined): StreamPlan {
  const values: Array<{ value: SyrupValue; end: number }> = [];
  let pos = 0;
  for (;;) {
    let r;
    try {
      r = decodePrefix(bytes.subarray(pos), options);
    } catch (e) {
      assert.ok(e instanceof SyrupError, describe(e));
      const offset = e.offset;
      assert.ok(typeof offset === 'number');
      const T = triggerIndexByPrefixes(bytes.subarray(pos), options);
      return { values, fault: { code: e.code, offset: offset + pos, T: T + pos } };
    }
    if (r.status === 'incomplete') return { values, fault: null };
    assert.ok(r.consumed > 0);
    pos += r.consumed;
    values.push({ value: r.value, end: pos });
  }
}

export interface PushRecord {
  readonly delivered: SyrupValue[];
  readonly thrown: unknown;
  readonly returned: unknown;
  readonly pending: number;
}

/** Pushes each chunk to a fresh decoder, recording deliveries per push, what was thrown, and `pending`. */
export function runPushes(chunks: readonly unknown[], options: DecodeOptions | undefined): PushRecord[] {
  let current: SyrupValue[] = [];
  const d = createStreamDecoder((v) => {
    current.push(v);
  }, options);
  const out: PushRecord[] = [];
  for (const c of chunks) {
    current = [];
    let thrown: unknown = NOTHING;
    let returned: unknown = NOTHING;
    try {
      returned = Reflect.apply(d.push, d, [c]);
    } catch (e) {
      thrown = e;
    }
    out.push({ delivered: current, thrown, returned, pending: d.pending });
  }
  return out;
}

/** Checks a recorded run against the expected pushes (values compared with deepStrictEqual). */
export function assertPushes(actual: readonly PushRecord[], expected: readonly PushExpect[], what: string): void {
  assert.equal(actual.length, expected.length);
  let firstError: unknown = NOTHING;
  for (let i = 0; i < expected.length; i++) {
    const a = actual[i];
    const e = expected[i];
    if (a === undefined || e === undefined) throw new Error('length');
    const w = `${what}: push ${i}`;
    assert.deepStrictEqual(a.delivered, e.delivered, `${w}: delivered`);
    if (e.outcome === 'return') {
      assert.equal(a.thrown, NOTHING, `${w}: expected return, got ${describe(a.thrown)}`);
      assert.equal(a.returned, undefined, `${w}: push must return undefined`);
    } else if (e.outcome === 'throw') {
      assert.ok(a.thrown instanceof SyrupError, `${w}: expected SyrupError ${e.code}@${e.offset}, got ${describe(a.thrown)}`);
      assert.equal(a.thrown.code, e.code, `${w}: code`);
      assert.equal(a.thrown.offset, e.offset, `${w}: offset`);
      firstError = a.thrown;
    } else {
      assert.notEqual(firstError, NOTHING);
      assert.equal(a.thrown, firstError, `${w}: a failed decoder must rethrow the identical error`);
    }
    assert.equal(a.pending, e.pending, `${w}: pending`);
  }
}

/** Runs `bytes` split by `lengths` and checks it against the decodePrefix oracle `plan`. */
export function checkChunking(bytes: Uint8Array, options: DecodeOptions | undefined, lengths: readonly number[], plan: StreamPlan, what: string): void {
  const actual = runPushes(splitBy(bytes, lengths), options);
  assertPushes(actual, expectedPushes(plan, lengths), `${what} [${hexOf(bytes).slice(0, 60)}] split ${lengths.join(',')}`);
}
