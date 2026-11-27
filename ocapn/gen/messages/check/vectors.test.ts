// Every row of every vector table of spec/nodes/messages.md (except R: memory.test.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../../syrup/index.ts';
import * as C from '../../crypto/index.ts';
import * as L from '../../locators/index.ts';
import {
  opFromSyrup, opToSyrup, descFromSyrup, descToSyrup, encodeOp, decodeOp, frame,
  collectDescriptors, mapDescriptors, createFrameDecoder, MessageError, myLocationRecord,
} from '../index.ts';
import type { Op, Descriptor } from '../index.ts';
import { table, code, col, hex, toHex, expand, expandName, typed, evaluate, parseExpect, kp, SEED_A, SEED_B, LOC_T } from './notation.ts';
import type { Expect } from './notation.ts';
import { assertMsgErr, throwsMsg, checkTypeShape, noThrow } from './helpers.ts';
import { attempt, refOpFromSyrup, refDescFromSyrup, refCollect, refOpToSyrup, refDescToSyrup } from './ref.ts';

function isOp(x: unknown): x is Op {
  return typeof x === 'object' && x !== null && 'type' in x && typeof x.type === 'string' && x.type.startsWith('op:');
}
function isDesc(x: unknown): x is Descriptor {
  return typeof x === 'object' && x !== null && 'type' in x && typeof x.type === 'string' && x.type.startsWith('desc:');
}
function asOp(x: unknown): Op {
  assert.ok(isOp(x));
  return x;
}
function asDesc(x: unknown): Descriptor {
  assert.ok(isDesc(x));
  return x;
}

/** Checks the outcome of f against an expectation cell. */
function checkExpect(f: () => unknown, ex: Expect, label: string): void {
  if (ex.kind === 'value') {
    const want = evaluate(ex.expr);
    const got = f();
    assert.deepStrictEqual(got, want, label);
    return;
  }
  let threw = false;
  let err: unknown;
  try { f(); } catch (e) { threw = true; err = e; }
  assert.ok(threw, `${label}: expected a throw`);
  if (ex.kind === 'throws') assertMsgErr(err, ex.code, ex.cause, label);
  else if (ex.kind === 'class') {
    assert.ok(err instanceof (ex.cls === 'RangeError' ? RangeError : TypeError), `${label}: ${ex.cls}, got ${String(err)}`);
    assert.ok(!(err instanceof MessageError), label);
  } else {
    assert.ok(err instanceof C.CryptoError, `${label}: CryptoError, got ${String(err)}`);
    assert.equal(err.code, ex.code, label);
  }
}

// Test registrars with literal requirement IDs (TRACE-1 reads the literal head of each name).
const T: Record<string, (id: string, f: () => void) => void> = {
  'MSG-BYTES-2': (id, f) => { test(`MSG-BYTES-2: ${id}`, f); },
  'MSG-ERR-1, MSG-BYTES-2': (id, f) => { test(`MSG-ERR-1, MSG-BYTES-2: ${id}`, f); },
  'MSG-BYTES-1': (id, f) => { test(`MSG-BYTES-1: ${id}`, f); },
  'MSG-FRAME-1': (id, f) => { test(`MSG-FRAME-1: ${id}`, f); },
  'MSG-ENC-2': (id, f) => { test(`MSG-ENC-2: ${id}`, f); },
  'MSG-TYPE-1': (id, f) => { test(`MSG-TYPE-1: ${id}`, f); },
  'MSG-TYPE-2': (id, f) => { test(`MSG-TYPE-2: ${id}`, f); },
  'MSG-ENC-1, MSG-RT-2': (id, f) => { test(`MSG-ENC-1, MSG-RT-2: ${id}`, f); },
  'MSG-RT-2': (id, f) => { test(`MSG-RT-2: ${id}`, f); },
  'MSG-ERR-1': (id, f) => { test(`MSG-ERR-1: ${id}`, f); },
  'MSG-SIG-4': (id, f) => { test(`MSG-SIG-4: ${id}`, f); },
  'MSG-SIG-5': (id, f) => { test(`MSG-SIG-5: ${id}`, f); },
  'MSG-SIG-2': (id, f) => { test(`MSG-SIG-2: ${id}`, f); },
  'MSG-SIG-3': (id, f) => { test(`MSG-SIG-3: ${id}`, f); },
  'MSG-SIG-1': (id, f) => { test(`MSG-SIG-1: ${id}`, f); },
  'MSG-OPT-1': (id, f) => { test(`MSG-OPT-1: ${id}`, f); },
  'MSG-WALK-6': (id, f) => { test(`MSG-WALK-6: ${id}`, f); },
  'MSG-WALK-4': (id, f) => { test(`MSG-WALK-4: ${id}`, f); },
  'MSG-WALK-5': (id, f) => { test(`MSG-WALK-5: ${id}`, f); },
  'MSG-FRAME-5': (id, f) => { test(`MSG-FRAME-5: ${id}`, f); },
  'MSG-BYTES-3': (id, f) => { test(`MSG-BYTES-3: ${id}`, f); },
  'MSG-DEC-1': (id, f) => { test(`MSG-DEC-1: ${id}`, f); },
  'MSG-RT-1': (id, f) => { test(`MSG-RT-1: ${id}`, f); },
  'MSG-FRAME-9': (id, f) => { test(`MSG-FRAME-9: ${id}`, f); },
  'MSG-DEC-1, MSG-DEC-3, MSG-BYTES-2': (id, f) => { test(`MSG-DEC-1, MSG-DEC-3, MSG-BYTES-2: ${id}`, f); },
  'MSG-DEC-2, MSG-DEC-3': (id, f) => { test(`MSG-DEC-2, MSG-DEC-3: ${id}`, f); },
  'MSG-ENC-1, MSG-BYTES-1, MSG-FRAME-1': (id, f) => { test(`MSG-ENC-1, MSG-BYTES-1, MSG-FRAME-1: ${id}`, f); },
  'MSG-REC-1, MSG-DEC-1, MSG-DEC-3, MSG-REC-2, MSG-BYTES-2': (id, f) => { test(`MSG-REC-1, MSG-DEC-1, MSG-DEC-3, MSG-REC-2, MSG-BYTES-2: ${id}`, f); },
  'MSG-REC-1, MSG-ENC-1, MSG-TYPE-2, MSG-BYTES-1, MSG-FRAME-1': (id, f) => { test(`MSG-REC-1, MSG-ENC-1, MSG-TYPE-2, MSG-BYTES-1, MSG-FRAME-1: ${id}`, f); },
  'MSG-ENC-1': (id, f) => { test(`MSG-ENC-1: ${id}`, f); },
  'MSG-SIG-1, MSG-SIG-2, MSG-SIG-6': (id, f) => { test(`MSG-SIG-1, MSG-SIG-2, MSG-SIG-6: ${id}`, f); },
  'MSG-SIG-4, MSG-SIG-6': (id, f) => { test(`MSG-SIG-4, MSG-SIG-6: ${id}`, f); },
  'MSG-SIG-1, MSG-SIG-3': (id, f) => { test(`MSG-SIG-1, MSG-SIG-3: ${id}`, f); },
};
function named(ids: string, id: string, f: () => void): void {
  const t = T[ids];
  if (t === undefined) throw new Error(`no registrar for ${ids}`);
  t(id, f);
}

// ---------- K ----------

test('MSG-REC-2: K rows are the crypto and locators wire forms the vectors use', () => {
  assert.equal(toHex(S.encode(C.publicKeyToSyrup(kp(SEED_A).publicKey))), expandName('PK_A'));
  assert.equal(toHex(S.encode(C.publicKeyToSyrup(kp(SEED_B).publicKey))), expandName('PK_B'));
  assert.equal(toHex(S.encode(L.peerToSyrup(LOC_T))), expandName('LOC_T'));
  assert.equal(toHex(S.encode(C.signatureToSyrup(hex('ab'.repeat(64))))), expandName('SIG_AB'));
  assert.equal(table('K').rows.length, 4);
});

// ---------- OP ----------

// The op:flush rows (OP30, OP31) cite MSG-REC-1 (the row they check) and MSG-DEC-1; every call
// of the unit is wrapped so that a unit without the row fails by assertion, not by its throw.
const FLUSH_HEX = toHex(S.encode(S.symbol('op:flush')));
function checkOpRow(r: readonly string[]): void {
  const id = r[0] ?? '';
  const t = asOp(typed(id));
  const h = expand(code(col(table('OP'), r, 'hex')));
  const v = S.decode(hex(h));
  const a = noThrow(() => opFromSyrup(v), `${id} opFromSyrup`);
  assert.deepStrictEqual(a, t);
  checkTypeShape(a, id, S.isRecord(v) && t.type === 'op:deliver' ? v.fields[1] : undefined);
  const b = noThrow(() => decodeOp(hex(h)), `${id} decodeOp`);
  assert.deepStrictEqual(b, t);
  checkTypeShape(b, id);
  assert.equal(toHex(S.encode(noThrow(() => opToSyrup(t), `${id} opToSyrup`))), h);
  assert.equal(toHex(noThrow(() => encodeOp(t), `${id} encodeOp`)), h);
  assert.equal(toHex(noThrow(() => frame(t), `${id} frame`)), toHex(S.encode(hex(h))));
  // the reference model agrees
  assert.deepStrictEqual(refOpFromSyrup(v), t);
  assert.equal(toHex(S.encode(refOpToSyrup(t))), h);
}
for (const r of table('OP').rows) {
  const id = r[0] ?? '';
  const isFlush = expand(code(col(table('OP'), r, 'hex'))).startsWith(`3c${FLUSH_HEX}`);
  if (isFlush) test(`MSG-REC-1, MSG-DEC-1, MSG-ENC-2, MSG-TYPE-1, MSG-TYPE-2, MSG-BYTES-1, MSG-BYTES-2, MSG-FRAME-1, MSG-RT-1: ${id}`, () => { checkOpRow(r); });
  else test(`MSG-DEC-1, MSG-ENC-2, MSG-TYPE-1, MSG-BYTES-1, MSG-BYTES-2, MSG-FRAME-1, MSG-RT-1: ${id}`, () => { checkOpRow(r); });
}

test('MSG-REC-1, MSG-DEC-1: the OP table has its two op:flush rows and the MF / TE tables theirs', () => {
  const flushRows = (n: string, c: string): string[] => table(n).rows.filter((r) => expand(code(col(table(n), r, c))).startsWith(`3c${FLUSH_HEX}`)).map((r) => r[0] ?? '');
  assert.deepStrictEqual(flushRows('OP', 'hex'), ['OP30', 'OP31']);
  assert.deepStrictEqual(flushRows('MF', 'input (hex)'), ['MF149', 'MF150', 'MF151', 'MF152', 'MF153', 'MF154', 'MF155']);
  assert.deepStrictEqual(table('TE').rows.filter((r) => col(table('TE'), r, 'argument').includes("'op:flush'")).map((r) => r[0] ?? ''), ['TE29']);
});

// ---------- DE ----------

for (const r of table('DE').rows) {
  const id = r[0] ?? '';
  test(`MSG-DEC-2, MSG-ENC-2, MSG-TYPE-1, MSG-WALK-4: ${id}`, () => {
    const t = asDesc(typed(id));
    const h = expand(code(col(table('DE'), r, 'hex')));
    const v = S.decode(hex(h));
    const a = descFromSyrup(v);
    assert.deepStrictEqual(a, t);
    checkTypeShape(a, id);
    assert.equal(toHex(S.encode(descToSyrup(t))), h);
    const c = collectDescriptors(v);
    assert.deepStrictEqual(c, [t]);
    for (const d of c) checkTypeShape(d, id);
    assert.deepStrictEqual(refDescFromSyrup(v), t);
    assert.equal(toHex(S.encode(refDescToSyrup(t))), h);
  });
}

// ---------- MF ----------

for (const r of table('MF').rows) {
  const t = table('MF');
  const id = r[0] ?? '';
  const fn = col(t, r, 'function');
  const flush = expand(code(col(t, r, 'input (hex)'))).startsWith(`3c${FLUSH_HEX}`);
  const ids = flush ? 'MSG-REC-1, MSG-DEC-1, MSG-DEC-3, MSG-REC-2, MSG-BYTES-2' : fn === 'opFromSyrup' ? 'MSG-DEC-1, MSG-DEC-3, MSG-BYTES-2' : 'MSG-DEC-2, MSG-DEC-3';
  named(ids, id, () => {
    const input = hex(expand(code(col(t, r, 'input (hex)'))));
    const v = S.decode(input);
    const c = col(t, r, 'code');
    const cause = code(col(t, r, 'cause code')) || undefined;
    const f = fn === 'opFromSyrup' ? opFromSyrup : descFromSyrup;
    const rf = fn === 'opFromSyrup' ? refOpFromSyrup : refDescFromSyrup;
    if (c === 'accepted') {
      const x = f(v);
      checkTypeShape(x, id);
      if (fn === 'opFromSyrup') checkTypeShape(decodeOp(input), id);
      assert.ok(attempt(() => rf(v)).ok, 'reference accepts');
    } else {
      throwsMsg(() => f(v), code(c), cause, id);
      if (fn === 'opFromSyrup') throwsMsg(() => decodeOp(input), code(c), cause, `${id} decodeOp`);
      const ref = attempt(() => rf(v));
      assert.ok(!ref.ok && ref.err.code === code(c) && ref.err.cause === cause, 'reference agrees');
    }
  });
}

// ---------- TE ----------

for (const r of table('TE').rows) {
  const t = table('TE');
  const id = r[0] ?? '';
  const call = col(t, r, 'call');
  const flush = col(t, r, 'argument').includes("'op:flush'");
  const ids = flush ? 'MSG-REC-1, MSG-ENC-1, MSG-TYPE-2, MSG-BYTES-1, MSG-FRAME-1' : call === 'opToSyrup' ? 'MSG-ENC-1, MSG-BYTES-1, MSG-FRAME-1' : 'MSG-ENC-1';
  named(ids, id, () => {
    const arg = evaluate(code(col(t, r, 'argument')));
    const c = code(col(t, r, 'code'));
    const cause = code(col(t, r, 'cause code')) || undefined;
    if (call === 'opToSyrup') {
      const op = asOp(arg);
      throwsMsg(() => opToSyrup(op), c, cause, id);
      throwsMsg(() => encodeOp(op), c, cause, `${id} encodeOp`);
      throwsMsg(() => frame(op), c, cause, `${id} frame`);
      const ref = attempt(() => refOpToSyrup(op));
      assert.ok(!ref.ok && ref.err.code === c, 'reference agrees');
    } else {
      const d = asDesc(arg);
      throwsMsg(() => descToSyrup(d), c, cause, id);
      const ref = attempt(() => refDescToSyrup(d));
      assert.ok(!ref.ok && ref.err.code === c, 'reference agrees');
    }
  });
}

// ---------- FR ----------

type Chunk = { readonly kind: 'bytes'; readonly b: Uint8Array } | { readonly kind: 'raw'; readonly v: unknown };

function parseChunks(cell: string): Chunk[] {
  if (cell === "FR2's 61 bytes, one byte per push") {
    const t = table('FR');
    const fr2 = t.rows.find((x) => x[0] === 'FR2');
    const all = hex(code(col(t, fr2 ?? [], 'chunks pushed, in order')));
    return [...all].map((x) => ({ kind: 'bytes', b: Uint8Array.of(x) }));
  }
  const out: Chunk[] = [];
  for (const m of cell.matchAll(/`([^`]*)`( \(through `unknown`\))?|empty/g)) {
    if (m[0] === 'empty') out.push({ kind: 'bytes', b: new Uint8Array(0) });
    else if (m[2] !== undefined) out.push({ kind: 'raw', v: evaluate(m[1] ?? '') });
    else out.push({ kind: 'bytes', b: hex(m[1] ?? '') });
  }
  return out;
}
function parseDelivered(cell: string): string[] {
  const out: string[] = [];
  for (const m of cell.matchAll(/`(\[[^\]]*\])`(?: ×(\d+))?/g)) {
    const n = m[2] !== undefined ? Number(m[2]) : 1;
    for (let i = 0; i < n; i++) out.push(m[1] ?? '[]');
  }
  return out;
}
function parsePush(cell: string): string[] {
  const out: string[] = [];
  for (const part of cell.split(', ')) {
    const m = /^(.*?) ×(\d+)$/.exec(part);
    const n = m ? Number(m[2]) : 1;
    for (let i = 0; i < n; i++) out.push(m ? (m[1] ?? '') : part);
  }
  return out;
}
function parsePending(cell: string): number[] {
  const parts = cell.split(', ');
  const out: number[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i] ?? '';
    if (p === '…') {
      const prev = out[out.length - 1] ?? 0;
      const next = Number(parts[i + 1]);
      for (let k = prev + 1; k < next; k++) out.push(k);
    } else out.push(Number(p));
  }
  return out;
}

for (const r of table('FR').rows) {
  const t = table('FR');
  const id = r[0] ?? '';
  test(`MSG-FRAME-5, MSG-FRAME-6, MSG-FRAME-8, MSG-FRAME-10: ${id}`, () => {
    const optCell = code(col(t, r, 'options'));
    const options = optCell === '' ? undefined : evaluate(optCell);
    const chunks = parseChunks(col(t, r, 'chunks pushed, in order'));
    const delivered = parseDelivered(col(t, r, 'delivered'));
    const pushes = parsePush(col(t, r, 'push'));
    const pending = parsePending(col(t, r, '`pending` after each'));
    assert.equal(delivered.length, chunks.length, 'delivered cells');
    assert.equal(pushes.length, chunks.length, 'push cells');
    assert.equal(pending.length, chunks.length, 'pending cells');
    const log: unknown[] = [];
    const d = options === undefined
      ? createFrameDecoder((op) => { log.push(op); })
      // narrow: the options cell is a FrameDecoderOptions object literal
      : createFrameDecoder((op) => { log.push(op); }, options as Record<string, number>);
    let last: unknown = undefined;
    chunks.forEach((c, i) => {
      const before = log.length;
      let threw = false;
      let err: unknown;
      try {
        if (c.kind === 'bytes') d.push(c.b);
        // narrow: deliberately not a Uint8Array (row says "through unknown")
        else d.push(c.v as Uint8Array);
      } catch (e) { threw = true; err = e; }
      const label = `${id} push ${i}`;
      assert.deepStrictEqual(log.slice(before), evaluate(delivered[i] ?? '[]'), `${label}: delivered`);
      for (const op of log.slice(before)) checkTypeShape(op, label);
      const p = (pushes[i] ?? '').trim();
      if (p === '–') assert.ok(!threw, `${label}: returned, got ${String(err)}`);
      else if (p === 'same') { assert.ok(threw, label); assert.equal(err, last, `${label}: identical error`); }
      else if (p === '`TypeError`') { assert.ok(err instanceof TypeError && !(err instanceof MessageError), label); }
      else {
        const m = /^`([A-Z_]+)`(?: \(cause `([A-Z_]+)`\))?$/.exec(p);
        assert.ok(m, `bad push cell ${p}`);
        assert.ok(threw, `${label}: expected ${p}`);
        assertMsgErr(err, m[1] ?? '', m[2], label);
        last = err;
      }
      assert.equal(d.pending, pending[i], `${label}: pending`);
    });
  });
}

// ---------- TR ----------

for (const r of table('TR').rows) {
  const t = table('TR');
  const id = r[0] ?? '';
  test(`MSG-WALK-1, MSG-WALK-2, MSG-WALK-3, MSG-WALK-4, MSG-WALK-5: ${id}`, () => {
    const value = evaluate(code(col(t, r, 'value')));
    const optCell = code(col(t, r, 'options'));
    const opts = optCell === '' ? undefined : evaluate(optCell);
    // narrow: the value cell is a SyrupValue expression
    const v = value as S.SyrupValue;
    // narrow: the options cell is a TraversalOptions literal
    const o = opts as { maxDepth?: number } | undefined;
    const ce = parseExpect(col(t, r, '`collectDescriptors(value, options)`'));
    const me = parseExpect(col(t, r, '`mapDescriptors(value, (d, i) => BigInt(i), options)`'));
    checkExpect(() => (o === undefined ? collectDescriptors(v) : collectDescriptors(v, o)), ce, `${id} collect`);
    let calls = 0;
    checkExpect(() => mapDescriptors(v, (_d, i) => { calls++; return BigInt(i); }, o), me, `${id} map`);
    if (me.kind !== 'value') assert.equal(calls, 0, `${id}: fn never called`);
    // reference agrees
    const ref = attempt(() => refCollect(v, o?.maxDepth ?? 128));
    if (ce.kind === 'throws') assert.ok(!ref.ok && ref.err.code === ce.code, 'reference agrees');
    else assert.ok(ref.ok, 'reference agrees');
  });
}

// ---------- SG ----------

for (const r of table('SG').rows) {
  const t = table('SG');
  const id = r[0] ?? '';
  const call = code(col(t, r, 'call'));
  const isStart = call.startsWith('buildStartSession');
  named(isStart ? 'MSG-SIG-1, MSG-SIG-2, MSG-SIG-6' : 'MSG-SIG-4, MSG-SIG-6', id, () => {
    const result = evaluate(call);
    const resCell = code(col(t, r, 'result'));
    if (/^(OP|DE)\d+$/.test(resCell)) assert.deepStrictEqual(result, typed(resCell));
    else assert.equal(toHex(encodeOp(asOp(result))), expand(resCell));
    checkTypeShape(result, id);
    const key = kp(col(t, r, 'key') === 'A' ? SEED_A : SEED_B);
    let signed: Uint8Array;
    let sig: Uint8Array;
    if (isStart) {
      const op = asOp(result);
      assert.ok(op.type === 'op:start-session');
      signed = S.encode(myLocationRecord(op.acceptableLocation));
      sig = op.acceptableLocationSig;
    } else {
      const d = asDesc(result);
      assert.ok(d.type === 'desc:sig-envelope');
      signed = S.encode(descToSyrup(d.signed));
      sig = d.signature;
    }
    assert.equal(toHex(signed), expand(code(col(t, r, 'signed bytes (hex)'))));
    const want = code(col(t, r, 'signature (hex)'));
    assert.equal(toHex(sig), want);
    assert.equal(toHex(C.sign(key.privateKey, signed)), want);
    assert.equal(C.verify(key.publicKey, signed, hex(want)), true);
  });
}

// ---------- SV ----------

for (const r of table('SV').rows) {
  const t = table('SV');
  const id = r[0] ?? '';
  const call = code(col(t, r, 'call'));
  const ids = call.startsWith('verifyStartSession') ? 'MSG-SIG-3' : call.startsWith('verifyEnvelope') ? 'MSG-SIG-5' : 'MSG-SIG-1, MSG-SIG-3';
  named(ids, id, () => {
    assert.equal(evaluate(call), evaluate(code(col(t, r, 'result'))));
  });
}

// ---------- O ----------

const O_IDS: Record<string, string> = {
  O1: 'MSG-BYTES-2', O2: 'MSG-BYTES-2', O3: 'MSG-ERR-1, MSG-BYTES-2', O4: 'MSG-BYTES-2', O6: 'MSG-BYTES-2',
  O7: 'MSG-BYTES-1', O8: 'MSG-FRAME-1', O9: 'MSG-ENC-2', O10: 'MSG-TYPE-1', O11: 'MSG-ENC-2',
  O14: 'MSG-TYPE-1', O15: 'MSG-TYPE-1', O16: 'MSG-TYPE-2', O17: 'MSG-TYPE-2', O18: 'MSG-ENC-1, MSG-RT-2',
  O19: 'MSG-ENC-2', O20: 'MSG-RT-2', O21: 'MSG-ERR-1', O22: 'MSG-ERR-1', O23: 'MSG-ERR-1',
  O25: 'MSG-SIG-4', O26: 'MSG-SIG-5', O28: 'MSG-SIG-5', O30: 'MSG-SIG-2', O31: 'MSG-SIG-3', O32: 'MSG-SIG-3',
  O33: 'MSG-SIG-1', O34: 'MSG-SIG-1', O35: 'MSG-OPT-1', O36: 'MSG-OPT-1', O38: 'MSG-OPT-1', O40: 'MSG-OPT-1',
  O41: 'MSG-WALK-6', O42: 'MSG-WALK-6', O43: 'MSG-WALK-4', O44: 'MSG-WALK-5', O45: 'MSG-WALK-5',
  O46: 'MSG-WALK-5', O47: 'MSG-WALK-5', O48: 'MSG-WALK-5', O49: 'MSG-OPT-1', O50: 'MSG-OPT-1', O51: 'MSG-OPT-1',
  O54: 'MSG-OPT-1', O55: 'MSG-OPT-1', O56: 'MSG-OPT-1', O57: 'MSG-OPT-1', O58: 'MSG-FRAME-1', O59: 'MSG-FRAME-5',
  O60: 'MSG-FRAME-5', O61: 'MSG-FRAME-1', O62: 'MSG-FRAME-1', O63: 'MSG-BYTES-3', O64: 'MSG-BYTES-3',
  O65: 'MSG-BYTES-3', O66: 'MSG-BYTES-3', O67: 'MSG-DEC-1', O68: 'MSG-RT-1', O69: 'MSG-FRAME-9', O70: 'MSG-FRAME-9',
  O71: 'MSG-OPT-1', O72: 'MSG-OPT-1', O73: 'MSG-BYTES-2', O74: 'MSG-FRAME-9', O75: 'MSG-BYTES-3', O76: 'MSG-BYTES-3',
};

test('MSG-ERR-1: every O row is mapped to its requirements', () => {
  for (const r of table('O').rows) assert.ok((r[0] ?? '') in O_IDS, `${r[0] ?? ''} unmapped`);
});

for (const r of table('O').rows) {
  const t = table('O');
  const id = r[0] ?? '';
  const ids = O_IDS[id] ?? 'MSG-ERR-1';
  named(ids, id, () => {
    checkExpect(() => evaluate(code(col(t, r, 'expression'))), parseExpect(col(t, r, 'result')), id);
  });
}
