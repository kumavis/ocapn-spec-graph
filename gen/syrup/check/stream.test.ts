// Table S and the stream decoder's requirements (SYRUP-STREAM-1 to SYRUP-STREAM-9).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStreamDecoder, encode, SyrupError } from '../index.ts';
import type { DecodeOptions, SyrupStreamDecoder, SyrupValue } from '../index.ts';
import { assertDecodedShape, assertPlainOwned, describe, hexOf, NOTHING, Rng, randomChunking, randomValue, splitBy, thrownBy } from './helpers.ts';
import { ascii, concat, hex } from './notation.ts';
import { checkChunking, planByDecodePrefix, runPushes } from './oracle.ts';
import type { PushRecord } from './oracle.ts';
import { refBytes, refStreamPlan } from './ref.ts';
import type { StreamPlan } from './ref.ts';
import { ROW_IDS, S } from './vectors.data.ts';
import type { SRow } from './vectors.data.ts';

const row = (id: string): SRow => {
  const r = S.find((x) => x.id === id);
  if (r === undefined) throw new Error(`no row ${id}`);
  return r;
};

function checkRecords(r: SRow, actual: readonly PushRecord[], xs: readonly unknown[] = []): void {
  const delivered = r.delivered();
  assert.equal(actual.length, r.outcomes.length);
  let first: unknown = NOTHING;
  for (let i = 0; i < actual.length; i++) {
    const a = actual[i];
    const o = r.outcomes[i];
    if (a === undefined || o === undefined) throw new Error('length');
    const w = `${r.id} push ${i}`;
    assert.deepStrictEqual(a.delivered, delivered[i], `${w}: delivered`);
    for (const v of a.delivered) assertDecodedShape(v);
    switch (o.kind) {
      case 'return':
        assert.equal(a.thrown, NOTHING, `${w}: expected to return, got ${describe(a.thrown)}`);
        assert.equal(a.returned, undefined, `${w}: returns exactly undefined`);
        break;
      case 'syrup':
        assert.ok(a.thrown instanceof SyrupError, `${w}: expected SyrupError ${o.code}@${o.offset}, got ${describe(a.thrown)}`);
        assert.equal(a.thrown.code, o.code, `${w}: code`);
        assert.equal(a.thrown.offset, o.offset, `${w}: offset`);
        assert.ok(!xs.includes(a.thrown), `${w}: a new SyrupError, not the onValue exception`);
        if (first === NOTHING) first = a.thrown;
        break;
      case 'same':
        assert.notEqual(first, NOTHING);
        assert.equal(a.thrown, first, `${w}: the identical stored error`);
        break;
      case 'type':
        assert.ok(a.thrown instanceof TypeError, `${w}: expected TypeError, got ${describe(a.thrown)}`);
        break;
      case 'callback':
        assert.ok(xs.includes(a.thrown), `${w}: expected the onValue exception, got ${describe(a.thrown)}`);
        break;
    }
    assert.equal(a.pending, r.pending[i], `${w}: pending`);
  }
}

// ---------------------------------------------------------------------------
// Table S, generic rows

const generic = S.filter((r) => !r.special);
const genericIds = new Set(generic.map((r) => r.id));
const pick = (list: readonly string[]): SRow[] => list.filter((id) => genericIds.has(id)).map(row);

for (const r of pick(['S1', 'S2', 'S3', 'S8', 'S9', 'S29'])) {
  test(`SYRUP-STREAM-2, SYRUP-STREAM-5: ${r.id} deliveries and pending`, () => {
    assert.equal(createStreamDecoder(() => {}, r.options).pending, 0, 'pending is 0 before any push');
    checkRecords(r, runPushes(r.chunks(), r.options));
  });
}
for (const r of pick(['S4', 'S5', 'S6', 'S16', 'S17'])) {
  test(`SYRUP-STREAM-3, SYRUP-STREAM-9, SYRUP-ERR-3: ${r.id} delivery, then the fault with its absolute offset`, () => {
    checkRecords(r, runPushes(r.chunks(), r.options));
  });
}
for (const r of pick(['S7', 'S12', 'S13', 'S18', 'S19', 'S20', 'S21'])) {
  test(`SYRUP-STREAM-1, SYRUP-DEC-1, SYRUP-DEC-2: ${r.id} LIMIT_SIZE per value, thrown by the push holding T`, () => {
    checkRecords(r, runPushes(r.chunks(), r.options));
  });
}
for (const r of pick(['S14'])) {
  test(`SYRUP-LIM-3, SYRUP-STREAM-5: ${r.id} a huge declared length is not allocated`, () => {
    checkRecords(r, runPushes(r.chunks(), r.options));
  });
}
for (const r of pick(['S10', 'S11'])) {
  test(`SYRUP-STREAM-3, SYRUP-OPT-3: ${r.id} non-Uint8Array chunk`, () => {
    checkRecords(r, runPushes(r.chunks(), r.options));
  });
}

test('TRACE-1: every row of table S has a test', () => {
  const special = ['S15', 'S22', 'S23', 'S24', 'S26', 'S27', 'S28'];
  const covered = new Set([...['S1', 'S2', 'S3', 'S8', 'S9', 'S29', 'S4', 'S5', 'S6', 'S16', 'S17', 'S7', 'S12', 'S13', 'S18', 'S19', 'S20', 'S21', 'S14', 'S10', 'S11'].filter((id) => genericIds.has(id)), ...special]);
  for (const id of ROW_IDS['S'] ?? []) assert.ok(covered.has(id), `row ${id}`);
  for (const id of special) assert.ok(row(id).special, `${id} is special`);
});

// ---------------------------------------------------------------------------
// Table S, rows with their own onValue

test('SYRUP-OPT-2, SYRUP-STREAM-1: S15 options are read once, at creation', () => {
  const r = row('S15');
  const o: { maxDepth: number } = { maxDepth: 1 };
  const log: SyrupValue[] = [];
  const d = createStreamDecoder((v) => {
    log.push(v);
  }, o);
  o.maxDepth = 0;
  const c = r.chunks()[0];
  assert.ok(c instanceof Uint8Array);
  assert.equal(d.push(c), undefined);
  assert.deepStrictEqual(log, r.delivered()[0]);
  assert.equal(d.pending, r.pending[0]);
});

function withThrowingOnValue(r: SRow, X: unknown): void {
  let calls = 0;
  let current: SyrupValue[] = [];
  const d = createStreamDecoder((v) => {
    current.push(v);
    calls++;
    if (calls === 1) throw X;
  });
  const recs: PushRecord[] = [];
  for (const c of r.chunks()) {
    current = [];
    let thrown: unknown = NOTHING;
    let returned: unknown = NOTHING;
    try {
      returned = Reflect.apply(d.push, d, [c]);
    } catch (e) {
      thrown = e;
    }
    recs.push({ delivered: current, thrown, returned, pending: d.pending });
  }
  checkRecords(r, recs, [X]);
}

test('SYRUP-STREAM-7: S22 an onValue exception propagates unchanged; the next push delivers what was left', () => {
  withThrowingOnValue(row('S22'), new Error('stop'));
});

test('SYRUP-STREAM-7, SYRUP-STREAM-3: S23 a SyrupError thrown by onValue does not fail the decoder; the fault comes later', () => {
  withThrowingOnValue(row('S23'), new SyrupError('TRUNCATED', 'cb', 0));
});

test('SYRUP-STREAM-8, SYRUP-STREAM-5: S24 a re-entrant push throws TypeError and changes nothing; pending during onValue', () => {
  const r = row('S24');
  const pendings: number[] = [];
  const inner: unknown[] = [];
  let current: SyrupValue[] = [];
  const d: SyrupStreamDecoder = createStreamDecoder((v) => {
    current.push(v);
    pendings.push(d.pending);
    inner.push(thrownBy(() => d.push(hex('74'))));
  });
  const recs: PushRecord[] = [];
  for (const c of r.chunks()) {
    current = [];
    let thrown: unknown = NOTHING;
    let returned: unknown = NOTHING;
    try {
      returned = Reflect.apply(d.push, d, [c]);
    } catch (e) {
      thrown = e;
    }
    recs.push({ delivered: current, thrown, returned, pending: d.pending });
  }
  checkRecords(r, recs);
  assert.deepEqual(pendings, [2, 0, 0], 'pending recorded inside onValue');
  assert.equal(inner.length, 3);
  for (const e of inner) assert.ok(e instanceof TypeError, `inner push: ${describe(e)}`);
});

test('SYRUP-STREAM-4: S26 mutating the chunk from inside onValue does not affect the values', () => {
  const r = row('S26');
  const c = ascii('t1+');
  const log: SyrupValue[] = [];
  const d = createStreamDecoder((v) => {
    if (log.length === 0) c.fill(0x78);
    log.push(v);
  });
  assert.equal(d.push(c), undefined);
  assert.deepStrictEqual(log, r.delivered()[0]);
  assert.equal(d.pending, r.pending[0]);
});

test('SYRUP-STREAM-4, SYRUP-TYPE-4: S27 a large first chunk is not kept by reference', () => {
  const r = row('S27');
  for (const p of r.params ?? []) {
    assert.ok(typeof p === 'number');
    const n = p;
    const c1 = concat(ascii(String(n + 10) + ':'), new Uint8Array(n).fill(0x61));
    const log: SyrupValue[] = [];
    const d = createStreamDecoder((v) => {
      log.push(v);
    });
    assert.equal(d.push(c1), undefined);
    assert.equal(log.length, 0, `n=${n}: first push delivers nothing`);
    assert.equal(d.pending, String(n + 10).length + 1 + n, `n=${n}: pending`);
    c1.fill(0x7a);
    const c2 = new Uint8Array(10).fill(0x62);
    assert.equal(d.push(c2), undefined);
    c2.fill(0x7a);
    assert.equal(log.length, 1, `n=${n}: one value`);
    const v = log[0];
    assertPlainOwned(v, `n=${n}`);
    assert.equal(v.length, n + 10);
    assert.ok(v.subarray(0, n).every((b) => b === 0x61), `n=${n}: first n bytes are 0x61 as pushed`);
    assert.ok(v.subarray(n).every((b) => b === 0x62), `n=${n}: last 10 bytes are 0x62`);
    assert.notEqual(v.buffer, c1.buffer);
    assert.notEqual(v.buffer, c2.buffer);
    assert.equal(d.pending, 0);
  }
});

test('SYRUP-STREAM-2, SYRUP-STREAM-5: S28 a chunk completing a long value and leaving a long partial one', () => {
  const r = row('S28');
  for (const p of r.params ?? []) {
    assert.ok(Array.isArray(p));
    const [big, partial] = p;
    assert.ok(typeof big === 'number' && typeof partial === 'number');
    const c1 = ascii(`${big}:${'a'.repeat(big)}${partial + 10}"${'b'.repeat(partial)}`);
    const log: SyrupValue[] = [];
    const d = createStreamDecoder((v) => {
      log.push(v);
    });
    assert.equal(d.push(c1), undefined, `(${big}, ${partial})`);
    assert.equal(log.length, 1);
    assert.deepStrictEqual(log[0], new Uint8Array(big).fill(0x61));
    assert.equal(d.pending, String(partial + 10).length + 1 + partial);
    assert.equal(d.push(ascii('cccccccccct')), undefined);
    assert.deepStrictEqual(log.slice(1), ['b'.repeat(partial) + 'cccccccccc', true]);
    assert.equal(d.pending, 0);
  }
});

// ---------------------------------------------------------------------------
// Split independence (SYRUP-STREAM-9) against the decodePrefix oracle

function randomStream(rng: Rng): { bytes: Uint8Array; options: DecodeOptions | undefined } {
  const parts: Uint8Array[] = [];
  const n = rng.range(0, 5);
  for (let i = 0; i < n; i++) parts.push(refBytes(randomValue(rng, { maxDepth: 3, maxWidth: 3 })));
  let bytes = concat(...parts);
  const mode = rng.int(4);
  if (mode === 1 && bytes.length > 0) {
    // corrupt one byte
    bytes = bytes.slice();
    bytes[rng.int(bytes.length)] = rng.pick([0x78, 0x20, 0x5d, 0x7d, 0x3e, 0x30, 0x2d, 0x23, 0x46, 0xff, 0x3a, rng.int(256)]);
  } else if (mode === 2 && bytes.length > 0) bytes = bytes.subarray(0, rng.int(bytes.length));
  const options: DecodeOptions | undefined = rng.bool(0.3)
    ? { maxDepth: rng.range(0, 3), maxIntegerDigits: rng.range(1, 6), maxValueBytes: rng.range(1, 60) }
    : undefined;
  return { bytes, options };
}

test('SYRUP-STREAM-9, SYRUP-STREAM-1: random streams, random chunkings, against decodePrefix on growing prefixes', () => {
  const rng = new Rng(9);
  for (let k = 0; k < 400; k++) {
    const { bytes, options } = randomStream(rng);
    const plan = planByDecodePrefix(bytes, options);
    // the unit's decodePrefix agrees with the reference model, T included
    assert.deepStrictEqual(plan, refStreamPlan(bytes, options ?? {}), `plan of ${hexOf(bytes)}`);
    checkChunking(bytes, options, [bytes.length], plan, `#${k}`);
    if (bytes.length > 0) checkChunking(bytes, options, Array.from(bytes, () => 1), plan, `#${k}`);
    for (let i = 0; i < 4; i++) checkChunking(bytes, options, randomChunking(rng, bytes.length), plan, `#${k}`);
  }
});

// ---------------------------------------------------------------------------
// onValue throwing at random calls (SYRUP-STREAM-7) against a model of SYRUP-STREAM-2

type ModelPush = { delivered: SyrupValue[]; outcome: 'return' | 'callback' | 'fault' | 'same'; pending: number };

function modelWithThrows(plan: StreamPlan, lengths: readonly number[], throwsAt: (call: number) => boolean): ModelPush[] {
  const out: ModelPush[] = [];
  let size = 0;
  let next = 0;
  let E = 0;
  let calls = 0;
  let failed = false;
  for (const n of lengths) {
    if (failed) {
      out.push({ delivered: [], outcome: 'same', pending: size - E });
      continue;
    }
    size += n;
    const delivered: SyrupValue[] = [];
    let outcome: ModelPush['outcome'] = 'return';
    for (;;) {
      const v = plan.values[next];
      if (v !== undefined && v.end <= size) {
        delivered.push(v.value);
        E = v.end;
        next++;
        const c = calls++;
        if (throwsAt(c)) {
          outcome = 'callback';
          break;
        }
        continue;
      }
      if (v === undefined && plan.fault !== null && plan.fault.T < size) {
        failed = true;
        outcome = 'fault';
      }
      break;
    }
    out.push({ delivered, outcome, pending: size - E });
  }
  return out;
}

test('SYRUP-STREAM-7, SYRUP-STREAM-2, SYRUP-STREAM-5: onValue throwing at random calls; nothing lost, nothing delivered twice', () => {
  const rng = new Rng(77);
  for (let k = 0; k < 300; k++) {
    const { bytes, options } = randomStream(rng);
    const plan = refStreamPlan(bytes, options ?? {});
    const lengths = [...randomChunking(rng, bytes.length), 0, 0, 0, 0, 0, 0];
    const p = rng.float();
    const schedule: boolean[] = Array.from({ length: plan.values.length + 1 }, () => rng.bool(p));
    const expected = modelWithThrows(plan, lengths, (c) => schedule[c] === true);
    let calls = 0;
    let current: SyrupValue[] = [];
    const exceptions: unknown[] = [];
    const d = createStreamDecoder((v) => {
      current.push(v);
      const c = calls++;
      if (schedule[c] === true) {
        const x = rng.bool() ? new Error(`x${c}`) : new SyrupError('LIMIT_SIZE', 'from onValue', c);
        exceptions.push(x);
        throw x;
      }
    }, options);
    let stored: unknown = NOTHING;
    const chunks = splitBy(bytes, lengths);
    for (let i = 0; i < chunks.length; i++) {
      const e = expected[i];
      const c = chunks[i];
      if (e === undefined || c === undefined) throw new Error('length');
      current = [];
      const t = thrownBy(() => d.push(c));
      const w = `#${k} ${hexOf(bytes)} push ${i}`;
      assert.deepStrictEqual(current, e.delivered, `${w}: delivered`);
      if (e.outcome === 'return') assert.equal(t, NOTHING, `${w}: ${describe(t)}`);
      else if (e.outcome === 'callback') assert.equal(t, exceptions[exceptions.length - 1], `${w}: the onValue exception, unchanged`);
      else if (e.outcome === 'fault') {
        assert.ok(t instanceof SyrupError && !exceptions.includes(t), `${w}: a new SyrupError, got ${describe(t)}`);
        assert.equal(t.code, plan.fault?.code);
        assert.equal(t.offset, plan.fault?.offset);
        stored = t;
      } else assert.equal(t, stored, `${w}: same stored error`);
      assert.equal(d.pending, e.pending, `${w}: pending`);
    }
  }
});

// ---------------------------------------------------------------------------
// Other stream requirements

test('SYRUP-STREAM-1: createStreamDecoder returns a new, independent decoder each time; limits apply afresh per value', () => {
  const a: SyrupValue[] = [];
  const b: SyrupValue[] = [];
  const d1 = createStreamDecoder((v) => {
    a.push(v);
  }, { maxValueBytes: 3, maxDepth: 1, maxIntegerDigits: 2 });
  const d2 = createStreamDecoder((v) => {
    b.push(v);
  });
  assert.notEqual(d1, d2);
  // 40 values of 3 bytes each in one chunk: the size, depth and digit limits apply to each value from its own start
  assert.equal(d1.push(ascii('[t]99+1:a'.repeat(10) + 't'.repeat(10))), undefined);
  assert.equal(a.length, 40);
  assert.equal(d1.pending, 0);
  assert.equal(d2.pending, 0);
  assert.equal(d2.push(ascii('[')), undefined);
  assert.equal(d2.pending, 1);
  assert.equal(d1.pending, 0);
  assert.deepEqual(b, []);
  // a fault in one decoder does not affect the other
  assert.ok(thrownBy(() => d1.push(ascii('x'))) instanceof SyrupError);
  assert.equal(d2.push(ascii(']')), undefined);
  assert.deepStrictEqual(b, [[]]);
});

test('SYRUP-STREAM-1, SYRUP-STREAM-6: after a push that returns, pending is at most M - 1', () => {
  const rng = new Rng(61);
  for (let k = 0; k < 200; k++) {
    const M = rng.range(1, 12);
    const { bytes } = randomStream(rng);
    const recs = runPushes(splitBy(bytes, randomChunking(rng, bytes.length)), { maxValueBytes: M });
    for (const r of recs) if (r.thrown === NOTHING) assert.ok(r.pending <= M - 1, `pending ${r.pending} with M=${M}`);
  }
});

test('SYRUP-STREAM-2: onValue is called synchronously; its return value is ignored; an empty chunk delivers nothing', () => {
  const log: string[] = [];
  const results: unknown[] = [42, Promise.resolve(1), false, () => 1, new Error('not thrown')];
  let i = 0;
  const d = createStreamDecoder((v) => {
    log.push(`value ${String(v)}`);
    return results[i++ % results.length];
  });
  log.push('before');
  d.push(ascii('tf1+'));
  log.push('after');
  assert.deepEqual(log, ['before', 'value true', 'value false', 'value 1', 'after']);
  d.push(new Uint8Array(0));
  assert.equal(log.length, 5);
  d.push(ascii('2+3+4+'));
  assert.equal(log.length, 8);
});

test('SYRUP-STREAM-2, SYRUP-TYPE-3, SYRUP-TYPE-4: delivered values are frozen and share no memory with chunks', () => {
  const rng = new Rng(23);
  for (let k = 0; k < 100; k++) {
    const v = randomValue(rng, { maxDepth: 3, maxWidth: 3 });
    const bytes = refBytes(v);
    const chunks = splitBy(bytes, randomChunking(rng, bytes.length)).map((c) => Buffer.from(c));
    const got: SyrupValue[] = [];
    const d = createStreamDecoder((x) => {
      got.push(x);
    });
    for (const c of chunks) d.push(c);
    assert.equal(got.length, 1);
    const g = got[0];
    if (g === undefined) throw new Error('none');
    assertDecodedShape(g, chunks);
    const before = hexOf(encode(g));
    for (const c of chunks) c.fill(0x7a);
    assert.equal(hexOf(encode(g)), before, 'mutating the chunks changed a delivered value');
    assert.equal(hexOf(encode(g)), hexOf(bytes));
  }
});

test('SYRUP-STREAM-3: a failed decoder rethrows the identical error for any argument, without calling onValue', () => {
  let calls = 0;
  const d = createStreamDecoder(() => {
    calls++;
  });
  const e = thrownBy(() => d.push(ascii('t]')));
  assert.ok(e instanceof SyrupError && e.code === 'UNEXPECTED_BYTE' && e.offset === 1, describe(e));
  assert.equal(calls, 1);
  assert.equal(d.pending, 1);
  for (const arg of [ascii('t'), new Uint8Array(0), null, undefined, 't', [0x74], 5, {}]) {
    assert.equal(thrownBy(() => Reflect.apply(d.push, d, [arg])), e, `argument ${String(arg)}`);
    assert.equal(d.pending, 1);
  }
  assert.equal(calls, 1);
});

test('SYRUP-STREAM-3, SYRUP-OPT-3: a non-Uint8Array chunk on a live decoder throws TypeError and changes nothing', () => {
  const log: SyrupValue[] = [];
  const d = createStreamDecoder((v) => {
    log.push(v);
  });
  d.push(ascii('3:a'));
  assert.equal(d.pending, 3);
  for (const arg of [null, undefined, 'bc', [0x62, 0x63], new ArrayBuffer(2), new DataView(new ArrayBuffer(2)), new Uint16Array(1), 7]) {
    const t = thrownBy(() => Reflect.apply(d.push, d, [arg]));
    assert.ok(t instanceof TypeError, `${String(arg)}: ${describe(t)}`);
    assert.equal(d.pending, 3);
  }
  d.push(ascii('bc'));
  assert.deepStrictEqual(log, [ascii('abc')]);
  assert.equal(d.pending, 0);
  // still a live decoder
  d.push(ascii('t'));
  assert.equal(log.length, 2);
});

test('SYRUP-STREAM-4: mutating a chunk after push returns does not change buffered bytes', () => {
  const log: SyrupValue[] = [];
  const d = createStreamDecoder((v) => {
    log.push(v);
  });
  const c = ascii('[5"ab');
  d.push(c);
  c.fill(0x78);
  const c2 = Buffer.from('cde]tail');
  d.push(c2.subarray(0, 4));
  c2.fill(0x78);
  assert.deepStrictEqual(log, [['abcde']]);
  const view = hex('00007400').subarray(2, 3);
  d.push(view);
  assert.deepStrictEqual(log, [['abcde'], true], 'only the bytes in the view are pushed');
});

test('SYRUP-STREAM-5: pending during onValue counts the bytes after the value being delivered', () => {
  const seen: Array<[SyrupValue, number]> = [];
  const d: SyrupStreamDecoder = createStreamDecoder((v) => {
    seen.push([v, d.pending]);
  });
  d.push(ascii('t1+[]'));
  d.push(ascii('5"abc'));
  d.push(ascii('de'));
  assert.deepStrictEqual(seen, [
    [true, 4],
    [1n, 2],
    [[], 0],
    ['abcde', 0],
  ]);
  const d2: SyrupStreamDecoder = createStreamDecoder((v) => {
    seen.push([v, d2.pending]);
  });
  seen.length = 0;
  const e = thrownBy(() => d2.push(ascii('ttx[')));
  assert.ok(e instanceof SyrupError);
  assert.deepStrictEqual(seen, [
    [true, 3],
    [true, 2],
  ]);
  assert.equal(d2.pending, 2, 'after the failing push: the faulty value and everything after it');
});

test('SYRUP-STREAM-8: re-entrant pushes throw TypeError, also through other calls and with any argument, and leave no trace', () => {
  const log: SyrupValue[] = [];
  const inner: unknown[] = [];
  const other: SyrupValue[] = [];
  const d2: SyrupStreamDecoder = createStreamDecoder((v) => {
    other.push(v);
    // through another decoder's onValue
    inner.push(thrownBy(() => d1.push(ascii('x'))));
  });
  const d1: SyrupStreamDecoder = createStreamDecoder((v) => {
    log.push(v);
    const before = d1.pending;
    for (const arg of [ascii('x'), ascii(']'), ascii('t'), new Uint8Array(0), null, 'x']) inner.push(thrownBy(() => Reflect.apply(d1.push, d1, [arg])));
    assert.equal(d1.pending, before, 'a re-entrant push changes pending');
    // using another decoder inside onValue is allowed
    d2.push(ascii('f'));
  });
  assert.equal(d1.push(ascii('[t]1+[')), undefined);
  assert.deepStrictEqual(log, [[true], 1n]);
  assert.deepStrictEqual(other, [false, false]);
  assert.equal(inner.length, 14);
  for (const e of inner) assert.ok(e instanceof TypeError, describe(e));
  assert.equal(d1.pending, 1);
  // the decoder is not failed and the inner bytes were not accepted
  assert.equal(d1.push(ascii(']')), undefined);
  assert.deepStrictEqual(log, [[true], 1n, []]);
  assert.equal(d1.pending, 0);
});

test('SYRUP-STREAM-8, SYRUP-STREAM-7: after onValue throws, the decoder is no longer "running": push works again', () => {
  let n = 0;
  const log: SyrupValue[] = [];
  const d = createStreamDecoder((v) => {
    log.push(v);
    if (n++ === 0) throw new RangeError('boom');
  });
  assert.ok(thrownBy(() => d.push(ascii('tf'))) instanceof RangeError);
  assert.equal(d.pending, 1);
  assert.equal(d.push(ascii('')), undefined);
  assert.deepStrictEqual(log, [true, false]);
  assert.equal(d.pending, 0);
});

test('SYRUP-STREAM-3, SYRUP-STREAM-9: the failing push is the one that accepts byte T, whatever comes after it in the chunk', () => {
  // M32: {1"b1+1"a2+}: UNSORTED_KEYS @6, T 8
  const b = hex('7b312262312b312261322b7d');
  for (let cut = 0; cut <= b.length; cut++) {
    const recs = runPushes([b.subarray(0, cut), b.subarray(cut)], undefined);
    const failing = cut > 8 ? 0 : 1;
    const r = recs[failing];
    assert.ok(r !== undefined && r.thrown instanceof SyrupError && r.thrown.code === 'UNSORTED_KEYS' && r.thrown.offset === 6, `cut ${cut}`);
    if (failing === 1) assert.equal(recs[0]?.thrown, NOTHING, `cut ${cut}: first push returns`);
    else assert.equal(recs[1]?.thrown, recs[0]?.thrown, `cut ${cut}: then the same error`);
  }
});
