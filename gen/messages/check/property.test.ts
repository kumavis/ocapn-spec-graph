// Property tests with fixed seeds: the implementation agrees with the reference model (ref.ts) on random inputs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encode, symbol, struct, record, isList, isStruct, isRecord } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { keyPairFromSeed } from '../../crypto/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import {
  opToSyrup, opFromSyrup, descToSyrup, descFromSyrup, encodeOp, decodeOp, frame, createFrameDecoder,
  collectDescriptors, mapDescriptors, buildStartSession, verifyStartSession, signEnvelope, verifyEnvelope, MessageError,
} from '../index.ts';
import type { Descriptor, Op, Signable } from '../index.ts';
import {
  refOpToSyrup, refDescToSyrup, refOpFromSyrup, refDescFromSyrup, refDecodeOp, refNF, refDescNF,
  refCollect, refMap, refPushes, OP_ROWS_REF, DESC_ROWS_REF, OP_LABELS, DESC_LABELS, RefError,
} from './ref.ts';
import type { Kind, FrameOpts } from './ref.ts';
import { Rng, randOp, randDesc, randSyrup, randLocator, randGive, randReceive, randString } from './prng.ts';
import { agree, assertMatchesRef, assertTypedShape, callUnknown, catchError, snapshot } from './util.ts';
import { concat } from './hex.ts';

const descRecOf = (r: Rng) => (): SyrupValue => refDescToSyrup(randDesc(r));

test('MSG-RT-1, MSG-RT-2, MSG-ENC-2, MSG-BYTES-1, MSG-BYTES-2, MSG-FRAME-1: random valid ops round-trip through Syrup and bytes', () => {
  const r = new Rng(0x5eed0001);
  for (let i = 0; i < 400; i++) {
    const x = randOp(r, r.bool(0.5) ? descRecOf(r) : null);
    const ctx = `op #${i} ${x.type}`;
    const before = snapshot(x);
    const s = opToSyrup(x);
    assert.deepStrictEqual(s, refOpToSyrup(x), ctx);
    const t = opFromSyrup(s);
    assert.deepStrictEqual(t, refNF(x), ctx);
    assertTypedShape(t);
    const b = encodeOp(x);
    assert.deepStrictEqual(b, encode(s), ctx);
    const back = decodeOp(b);
    assert.deepStrictEqual(back, refDecodeOp(b), ctx);
    assert.deepStrictEqual(encodeOp(back), b, ctx);
    assert.deepStrictEqual(encode(opToSyrup(opFromSyrup(s))), encode(s), ctx);
    assert.deepStrictEqual(frame(x), encode(b), ctx);
    assert.equal(snapshot(x), before, `${ctx}: argument not mutated`);
  }
});

test('MSG-RT-1, MSG-RT-2, MSG-ENC-2: random valid descriptors round-trip through Syrup and bytes', () => {
  const r = new Rng(0x5eed0002);
  for (let i = 0; i < 400; i++) {
    const x = randDesc(r);
    const ctx = `desc #${i} ${x.type}`;
    const s = descToSyrup(x);
    assert.deepStrictEqual(s, refDescToSyrup(x), ctx);
    const t = descFromSyrup(s);
    assert.deepStrictEqual(t, refDescNF(x), ctx);
    assertTypedShape(t);
    const b = encode(s);
    assert.deepStrictEqual(encode(descToSyrup(descFromSyrup(s))), b, ctx);
    assert.deepStrictEqual(collectDescriptors([s]), [t], ctx);
  }
});

// ---------- Syrup-level mutations ----------
const EDGE_VALUES: readonly (() => SyrupValue)[] = [
  () => -1n, () => 0n, () => 1n, () => 2n, () => 3n, () => 4n, () => 9007199254740991n, () => 9007199254740992n,
  () => 1.0, () => true, () => false, () => '1.0', () => 'Ed25519', () => 'Ed25519_SHA256', () => '',
  () => new Uint8Array(0), () => new Uint8Array(31), () => new Uint8Array(32), () => new Uint8Array(33),
  () => new Uint8Array(63), () => new Uint8Array(64), () => new Uint8Array(1024), () => new Uint8Array(1025),
  () => [], () => [1n], () => [0n, 1n], () => struct([]), () => symbol('desc:export'),
  () => record(symbol('desc:export'), [0n]), () => record(symbol('desc:import-object'), [0n]),
  () => record(symbol('desc:answer'), []), () => record('desc:export', [0n]),
  () => record(symbol('ocapn-peer'), [symbol('tcp'), 'x', false]), () => record(symbol('ocapn-peer'), [symbol('TCP'), 'x', false]),
  () => record(symbol('ocapn-sturdyref'), []),
];
function randReplacement(r: Rng): SyrupValue {
  if (r.bool(0.6)) return r.pick(EDGE_VALUES)();
  return randSyrup(r, 2, r.bool() ? () => refDescToSyrup(randDesc(r)) : null);
}
/** Mutates one random spot of a Syrup value tree (records, lists, structs), rebuilding the path. */
function mutateSyrup(v: SyrupValue, r: Rng, depth = 0): SyrupValue {
  const descend = depth < 6 && r.bool(0.55);
  if (isRecord(v)) {
    const k = r.int(5);
    if (!descend || v.fields.length === 0) {
      if (k === 0) return record(r.bool() ? symbol(r.pick([...OP_LABELS, ...DESC_LABELS, 'op:x', 'desc:x'])) : r.pick(['op:abort', 'desc:export']), v.fields);
      if (k === 1 && v.fields.length > 0) { const f = [...v.fields]; f.splice(r.int(f.length), 1); return record(v.label, f); }
      if (k === 2) { const f = [...v.fields]; f.splice(r.int(f.length + 1), 0, randReplacement(r)); return record(v.label, f); }
      if (v.fields.length === 0) return randReplacement(r);
      const f = [...v.fields]; f[r.int(f.length)] = randReplacement(r); return record(v.label, f);
    }
    const f = [...v.fields];
    const i = r.int(f.length);
    f[i] = mutateSyrup(f[i]!, r, depth + 1);
    return record(v.label, f);
  }
  if (isList(v)) {
    if (!descend || v.length === 0) {
      const l = [...v];
      const k = r.int(3);
      if (k === 0 && l.length > 0) l.splice(r.int(l.length), 1);
      else if (k === 1) l.splice(r.int(l.length + 1), 0, randReplacement(r));
      else if (l.length > 0) l[r.int(l.length)] = randReplacement(r);
      else return randReplacement(r);
      return l;
    }
    const l = [...v];
    const i = r.int(l.length);
    l[i] = mutateSyrup(l[i]!, r, depth + 1);
    return l;
  }
  if (isStruct(v) && v.entries.length > 0 && descend) {
    const e = [...v.entries];
    const i = r.int(e.length);
    e[i] = [e[i]![0], mutateSyrup(e[i]![1], r, depth + 1)];
    return struct(e);
  }
  return randReplacement(r);
}

test('MSG-DEC-1, MSG-DEC-2, MSG-DEC-3, MSG-REC-2, MSG-ERR-1: random mutations of valid records give the reference code or value', () => {
  const r = new Rng(0x5eed0003);
  for (let i = 0; i < 1500; i++) {
    const isOp = r.bool();
    const base: SyrupValue = isOp ? refOpToSyrup(randOp(r)) : refDescToSyrup(randDesc(r));
    let m: SyrupValue = base;
    const n = r.range(1, 3);
    for (let j = 0; j < n; j++) m = mutateSyrup(m, r);
    const ctx = `mutation #${i}`;
    const mm = m;
    if (isOp) agree(() => opFromSyrup(mm), () => refOpFromSyrup(mm), ctx);
    else agree(() => descFromSyrup(mm), () => refDescFromSyrup(mm), ctx);
  }
});

test('MSG-BYTES-2, MSG-DEC-1, MSG-ERR-1: random byte mutations of encoded ops give the reference code or value', () => {
  const r = new Rng(0x5eed0004);
  for (let i = 0; i < 1500; i++) {
    const b = new Uint8Array(encodeOp(randOp(r)));
    const n = r.range(1, 3);
    let m: Uint8Array = b;
    for (let j = 0; j < n; j++) {
      const k = r.int(4);
      const p = r.int(m.length);
      if (k === 0) { m = new Uint8Array(m); m[p] = r.int(256); } else if (k === 1) { m = new Uint8Array(m); m[p] = m[p]! ^ (1 << r.int(8)); } else if (k === 2) m = concat([m.subarray(0, p), m.subarray(p + 1)]);
      else m = concat([m.subarray(0, p), new Uint8Array([r.pick([0x30, 0x31, 0x2b, 0x2d, 0x3a, 0x22, 0x27, 0x3c, 0x3e, 0x5b, 0x5d, 0x74, 0x66])]), m.subarray(p)]);
    }
    const mm = m;
    agree(() => decodeOp(mm), () => refDecodeOp(mm), `byte mutation #${i}`);
  }
});

// ---------- typed mutations inside the contract ----------
const BAD_LOCS: readonly PeerLocator[] = [
  { kind: 'peer', transport: 'TCP', designator: 'a', hints: false },
  { kind: 'peer', transport: 'tcp', designator: '', hints: false },
  { kind: 'peer', transport: '', designator: 'a', hints: false },
  { kind: 'peer', transport: 'tcp', designator: 'a', hints: [['k', 'v'], ['k', 'w']] },
];
const NUMS: readonly number[] = [NaN, 1.5, -1, 2 ** 53, Infinity, -Infinity, -0, 0, 1, 2, 3, 4, 9007199254740991];
function randTypedFor(kind: Kind, r: Rng): unknown {
  switch (kind.k) {
    case 'version': return r.pick(['1.0', 'Ed25519', 'Ed25519_SHA256', '1.1', '', 'ed25519', randString(r)]);
    case 'text': return randString(r, 6);
    case 'bytes': return new Uint8Array(r.pick([0, 1, 7, 31, 32, 33, 63, 64, 65, 1024, 1025]));
    case 'peer': return r.bool() ? r.pick(BAD_LOCS) : randLocator(r);
    case 'pos': return r.pick(NUMS);
    case 'posOrFalse': return r.bool(0.3) ? false : r.pick(NUMS);
    case 'mode': return r.pick(NUMS);
    case 'list': { const n = r.int(4); const a: number[] = []; for (let i = 0; i < n; i++) a.push(r.bool(0.6) ? r.pos(1) : r.pick(NUMS)); return a; }
    case 'args': return [randSyrup(r, 2, null)];
    case 'desc': {
      const k = r.int(4);
      if (k === 0) return { type: r.pick(['desc:bogus', 'op:abort', '', 'desc:Export']), position: 1 };
      if (k === 1) return randGive(r);
      if (k === 2) return randReceive(r);
      return randDesc(r);
    }
  }
}
function rowOf(x: object): readonly (readonly [string, Kind])[] | undefined {
  const t: unknown = Reflect.get(x, 'type');
  if (typeof t !== 'string') return undefined;
  return OP_ROWS_REF.get(t) ?? DESC_ROWS_REF.get(t);
}
/** Replaces one field (possibly inside a nested descriptor) by an in-contract value. */
function mutateTyped(x: object, r: Rng, top: boolean): object {
  const row = rowOf(x);
  if (!row) return x;
  if (top && r.bool(0.05)) return { ...x, type: r.pick(['op:stop', 'desc:x', '', 'op:Abort']) };
  const [name, kind] = r.pick(row);
  const cur: unknown = Reflect.get(x, name);
  if (kind.k === 'desc' && typeof cur === 'object' && cur !== null && r.bool(0.5)) {
    return { ...x, [name]: mutateTyped(cur, r, false) };
  }
  return { ...x, [name]: randTypedFor(kind, r) };
}

test('MSG-ENC-1, MSG-REC-2, MSG-TYPE-2, MSG-BYTES-1, MSG-ERR-1: random in-contract typed mutations give the reference code or record', () => {
  const r = new Rng(0x5eed0005);
  for (let i = 0; i < 1500; i++) {
    const isOp = r.bool();
    let x: object = isOp ? randOp(r) : randDesc(r);
    const n = r.range(1, 3);
    for (let j = 0; j < n; j++) x = mutateTyped(x, r, true);
    const xx = x;
    const ctx = `typed mutation #${i}`;
    if (isOp) {
      agree((): unknown => callUnknown(opToSyrup, xx), (): unknown => refOpToSyrup(xx), ctx);
      // encodeOp agrees on the code as well
      let refErr: RefError | undefined;
      try { refOpToSyrup(xx); } catch (e) { if (e instanceof RefError) refErr = e; else throw e; }
      if (refErr) assertMatchesRef(catchError(() => callUnknown(encodeOp, xx)), refErr, ctx);
    } else {
      agree((): unknown => callUnknown(descToSyrup, xx), (): unknown => refDescToSyrup(xx), ctx);
    }
  }
});

// ---------- framing ----------
function randChunks(n: number, r: Rng): number[] {
  const out: number[] = [];
  let left = n;
  const mode = r.int(4);
  while (left > 0) {
    const len = mode === 0 ? 1 : mode === 1 ? r.range(0, 3) : mode === 2 ? r.range(1, 40) : r.range(0, n);
    const l = Math.min(len, left);
    out.push(l);
    left -= l;
  }
  if (r.bool(0.3)) out.push(0);
  return out;
}

test('MSG-FRAME-2, MSG-FRAME-3, MSG-FRAME-4, MSG-FRAME-5, MSG-FRAME-6: random (mutated) streams and chunkings match the reference', () => {
  const r = new Rng(0x5eed0006);
  for (let i = 0; i < 400; i++) {
    const k = r.int(5);
    const ops: Op[] = [];
    for (let j = 0; j < k; j++) ops.push(randOp(r, r.bool(0.3) ? descRecOf(r) : null));
    let s = concat(ops.map((o) => frame(o)));
    if (r.bool(0.5) && s.length > 0) {
      const p = r.int(s.length);
      s = new Uint8Array(s);
      if (r.bool()) s[p] = r.pick([0x30, 0x31, 0x39, 0x3a, 0x20, 0x78, s[p]! ^ 1]);
      else s = concat([s.subarray(0, p), s.subarray(p + 1)]);
    }
    if (r.bool(0.2)) s = concat([s, frame(randOp(r)).subarray(0, r.int(10))]);
    const optsUser = r.int(3) === 0 ? undefined : {
      maxFrameBytes: r.pick([1, 20, 60, 200, 16777216]), maxDepth: r.pick([0, 2, 3, 5, 128]), maxIntegerDigits: r.pick([1, 3, 16, 1024]),
    };
    const fo: FrameOpts = optsUser ?? { maxFrameBytes: 16777216, maxDepth: 128, maxIntegerDigits: 1024 };
    const results: string[] = [];
    for (let c = 0; c < 3; c++) {
      const lens = randChunks(s.length, r);
      const expect = refPushes(s, lens, fo);
      const d = optsUser ? createFrameDecoder(optsUser) : createFrameDecoder();
      let off = 0;
      let firstErr: unknown;
      const all: Op[] = [];
      lens.forEach((len, j) => {
        const chunk = s.slice(off, off + len);
        off += len;
        const ex = expect[j]!;
        const ctx = `stream #${i} chunking ${c} push ${j}`;
        let got: readonly Op[] | undefined;
        let err: unknown;
        try { got = d.push(chunk); } catch (e) { err = e; }
        if (ex.kind === 'ops') {
          assert.ok(got !== undefined, `${ctx}: threw ${String(err)}${err instanceof MessageError ? ` ${err.code}` : ''}`);
          assert.deepStrictEqual(got, ex.ops, ctx);
          assert.ok(Object.isFrozen(got), ctx);
          all.push(...got);
        } else {
          assert.ok(got === undefined, `${ctx}: expected ${ex.error.code}`);
          if (ex.first) { assertMatchesRef(err, ex.error, ctx); firstErr = err; } else assert.equal(err, firstErr, `${ctx}: same error object`);
        }
        assert.equal(d.pending, ex.pending, `${ctx}: pending`);
      });
      // with an error, ops completed earlier in the failing chunk are discarded, so only the code is chunking-independent
      results.push(firstErr instanceof MessageError ? `error ${firstErr.code}` : snapshot(all));
    }
    assert.equal(new Set(results).size, 1, `stream #${i}: results depend on chunking`);
  }
});

// ---------- traversal ----------
function randArgsTree(r: Rng): SyrupValue {
  const bad = r.bool(0.15);
  const desc = (): SyrupValue => {
    if (bad && r.bool(0.1)) return r.pick([record(symbol('desc:export'), [-1n]), record(symbol('desc:answer'), []), record(symbol('desc:sig-envelope'), [record(symbol('desc:export'), [1n]), new Uint8Array(64)])]);
    return refDescToSyrup(randDesc(r));
  };
  return randSyrup(r, r.range(1, 6), desc);
}
test('MSG-WALK-1, MSG-WALK-2, MSG-WALK-3, MSG-WALK-4, MSG-WALK-5: traversal visit order and mapDescriptors results match the reference', () => {
  const r = new Rng(0x5eed0007);
  for (let i = 0; i < 600; i++) {
    const v = randArgsTree(r);
    const md = r.pick([undefined, 0, 1, 2, 3, 4, 6, 128]);
    const opts = md === undefined ? undefined : { maxDepth: md };
    const ctx = `walk #${i}`;
    const got = agree(() => (opts ? collectDescriptors(v, opts) : collectDescriptors(v)), () => refCollect(v, md ?? 128), ctx);
    if (got) for (const d of got) assertTypedShape(d);
    const calls: [Descriptor, number][] = [];
    const fn = (d: Descriptor, idx: number): SyrupValue => { calls.push([d, idx]); return r.bool() ? BigInt(idx) : symbol(`d${idx}`); };
    const r2 = new Rng(i);
    const refCalls: [Descriptor, number][] = [];
    const rfn = (d: Descriptor, idx: number): SyrupValue => { refCalls.push([d, idx]); return r2.bool() ? BigInt(idx) : symbol(`d${idx}`); };
    const r3 = new Rng(i);
    const ifn = (d: Descriptor, idx: number): SyrupValue => { calls.push([d, idx]); return r3.bool() ? BigInt(idx) : symbol(`d${idx}`); };
    void fn;
    agree(() => (opts ? mapDescriptors(v, ifn, opts) : mapDescriptors(v, ifn)), () => refMap(v, rfn, md ?? 128), `${ctx} map`);
    assert.deepStrictEqual(calls, refCalls, `${ctx}: fn calls`);
  }
});

// ---------- signatures ----------
function flipBit(b: Uint8Array, r: Rng): Uint8Array {
  const c = new Uint8Array(b);
  if (c.length === 0) return c;
  const p = r.int(c.length);
  c[p] = c[p]! ^ (1 << r.int(8));
  return c;
}
test('MSG-SIG-2, MSG-SIG-3, MSG-SIG-6: buildStartSession verifies; single-bit mutations of key, signature and location do not', () => {
  const r = new Rng(0x5eed0008);
  for (let i = 0; i < 60; i++) {
    const k = keyPairFromSeed(r.bytes(32));
    const loc = randLocator(r);
    const op = buildStartSession(k.privateKey, loc);
    assert.equal(verifyStartSession(op), true);
    const back = opFromSyrup(opToSyrup(op));
    assert.ok(back.type === 'op:start-session');
    if (back.type !== 'op:start-session') return;
    assert.equal(verifyStartSession(back), true);
    for (let j = 0; j < 3; j++) {
      assert.equal(verifyStartSession({ ...op, sessionPubkey: flipBit(op.sessionPubkey, r) }), false, `key bit #${i}`);
      assert.equal(verifyStartSession({ ...op, acceptableLocationSig: flipBit(op.acceptableLocationSig, r) }), false, `sig bit #${i}`);
    }
    const d = loc.designator;
    const p = r.int(d.length);
    const ch = String.fromCharCode(d.charCodeAt(p) ^ 1);
    const other: PeerLocator = { ...loc, designator: d.slice(0, p) + ch + d.slice(p + 1) };
    assert.equal(verifyStartSession({ ...op, acceptableLocation: other }), false, `location #${i}`);
  }
});
test('MSG-SIG-4, MSG-SIG-5, MSG-SIG-6: signEnvelope verifies; single-bit mutations of key, signature and signed content do not', () => {
  const r = new Rng(0x5eed0009);
  for (let i = 0; i < 60; i++) {
    const k = keyPairFromSeed(r.bytes(32));
    const signed: Signable = r.bool() ? randGive(r) : randReceive(r);
    const env = signEnvelope(k.privateKey, signed);
    assertTypedShape(env);
    assert.equal(verifyEnvelope(k.publicKey, env), true);
    const back = descFromSyrup(refDescToSyrup(env));
    assert.ok(back.type === 'desc:sig-envelope');
    if (back.type === 'desc:sig-envelope') assert.equal(verifyEnvelope(k.publicKey, back), true);
    for (let j = 0; j < 3; j++) {
      assert.equal(verifyEnvelope(flipBit(k.publicKey, r), env), false, `key bit #${i}`);
      assert.equal(verifyEnvelope(k.publicKey, { ...env, signature: flipBit(env.signature, r) }), false, `sig bit #${i}`);
      let mutated: Signable;
      if (env.signed.type === 'desc:handoff-give') {
        const f = r.pick(['receiverKey', 'session', 'gifterSide', 'giftId'] as const);
        const cur = env.signed[f];
        mutated = cur.length === 0 ? { ...env.signed, giftId: new Uint8Array(1) } : { ...env.signed, [f]: flipBit(cur, r) };
      } else {
        const s = env.signed;
        const f = r.int(4);
        mutated = f === 0 ? { ...s, receivingSession: flipBit(s.receivingSession, r) }
          : f === 1 ? { ...s, receivingSide: flipBit(s.receivingSide, r) }
            : f === 2 ? { ...s, handoffCount: s.handoffCount === 0 ? 1 : s.handoffCount - 1 }
              : { ...s, signedGive: { ...s.signedGive, signature: flipBit(s.signedGive.signature, r) } };
      }
      assert.equal(verifyEnvelope(k.publicKey, { ...env, signed: mutated }), false, `content #${i}`);
    }
  }
});
