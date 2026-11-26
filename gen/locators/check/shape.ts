// Assertions for LOC-TYPE-1..3 (returned values are new, frozen, with plain owned byte arrays).
import assert from 'node:assert/strict';
import type { Locator, PeerLocator, SturdyRef } from '../index.ts';
import { cmpBytes, utf8 } from './ref.ts';

function assertHints(p: PeerLocator, what: string): void {
  const h = p.hints;
  if (h === false) return;
  assert.ok(Array.isArray(h), `${what}: hints is false or an array`);
  assert.ok(Object.isFrozen(h), `${what}: LOC-TYPE-3 hints array frozen`);
  let prev: Uint8Array | null = null;
  for (const e of h) {
    assert.ok(Array.isArray(e) && e.length === 2, `${what}: LOC-TYPE-3 entry is a 2-element array`);
    assert.ok(Object.isFrozen(e), `${what}: LOC-TYPE-3 entry frozen`);
    assert.equal(typeof e[0], 'string');
    assert.equal(typeof e[1], 'string');
    const k = utf8(e[0]);
    if (prev !== null) assert.ok(cmpBytes(prev, k) < 0, `${what}: LOC-TYPE-3 keys strictly in key order`);
    prev = k;
  }
}

export function assertPeerShape(p: PeerLocator, what: string): void {
  assert.ok(Object.isFrozen(p), `${what}: LOC-TYPE-1 peer frozen`);
  assert.equal(p.kind, 'peer');
  assertHints(p, what);
}

export function assertBytesOwned(b: Uint8Array, what: string): void {
  assert.equal(Object.getPrototypeOf(b), Uint8Array.prototype, `${what}: plain Uint8Array (not a Buffer)`);
  assert.equal(b.byteOffset, 0, `${what}: byteOffset 0`);
  assert.equal(b.byteLength, b.buffer.byteLength, `${what}: owns its buffer`);
}

export function assertRefShape(r: SturdyRef, what: string): void {
  assert.ok(Object.isFrozen(r), `${what}: LOC-TYPE-2 sturdyref frozen`);
  assert.equal(r.kind, 'sturdyref');
  assertPeerShape(r.peer, what);
  assertBytesOwned(r.swissNum, `${what}: LOC-TYPE-2 swissNum`);
  assert.ok(!Object.isFrozen(r.swissNum), `${what}: LOC-TYPE-2 swissNum not frozen`);
}

export function assertLocatorShape(x: Locator, what: string): void {
  if (x.kind === 'peer') assertPeerShape(x, what);
  else assertRefShape(x, what);
}

/** If `v` looks like a returned locator, checks its shape. */
export function maybeShape(v: unknown, what: string): void {
  if (typeof v !== 'object' || v === null || !('kind' in v)) return;
  if (v.kind === 'peer' && 'transport' in v && 'designator' in v && 'hints' in v) {
    const { transport, designator, hints } = v;
    assert.ok(Object.isFrozen(v), `${what}: LOC-TYPE-1 peer frozen`);
    if (typeof transport === 'string' && typeof designator === 'string') {
      if (hints === false) return;
      assert.ok(Array.isArray(hints) && Object.isFrozen(hints), `${what}: LOC-TYPE-3 hints frozen array`);
      for (const e of hints) assert.ok(Array.isArray(e) && Object.isFrozen(e), `${what}: LOC-TYPE-3 entries frozen`);
    }
  } else if (v.kind === 'sturdyref' && 'peer' in v && 'swissNum' in v) {
    assert.ok(Object.isFrozen(v), `${what}: LOC-TYPE-2 sturdyref frozen`);
    maybeShape(v.peer, what);
    const s = v.swissNum;
    assert.ok(s instanceof Uint8Array, `${what}: swissNum is a Uint8Array`);
    assertBytesOwned(s, `${what}: LOC-TYPE-2 swissNum`);
    assert.ok(!Object.isFrozen(s), `${what}: LOC-TYPE-2 swissNum not frozen`);
  }
}
