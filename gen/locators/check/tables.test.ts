// Tables S, C and K of spec/nodes/locators.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, encode, record, struct, symbol } from '../../syrup/index.ts';
import {
  formatUri,
  LocatorError,
  locatorFromSyrup,
  locatorToSyrup,
  parseUri,
  peerFromSyrup,
  peerKey,
  peerLocator,
  peerToSyrup,
  samePeer,
  sturdyRef,
  sturdyRefToSyrup,
  type HintEntry,
  type LocatorErrorCode,
} from '../index.ts';
import { assertCode, assertLocatorShape, assertPeerShape, assertSturdyShape, hex, toHex } from './helpers.ts';
import { pl, sr } from './ref.ts';
import { P } from './vectors.ts';

// ---------- S: Syrup-only behaviour ----------

test('LOC-RT-1, LOC-RT-2, LOC-RT-3, LOC-SYR-4: S1 {} hints are kept in Syrup and lost in the URI', () => {
  const h = '3c3130276f6361706e2d7065657233277463703122647b7d3e';
  const got = locatorFromSyrup(decode(hex(h)));
  assert.deepStrictEqual(got, pl('tcp', 'd', []));
  assert.deepStrictEqual(got, peerLocator('tcp', 'd', []));
  assertLocatorShape(got);
  assert.equal(toHex(encode(locatorToSyrup(got))), h);
  assert.equal(formatUri(got), 'ocapn://d.tcp');
  const back = parseUri('ocapn://d.tcp');
  assert.deepStrictEqual(back, peerLocator('tcp', 'd'));
  assert.deepStrictEqual(back, pl('tcp', 'd'));
  assert.equal(back.kind === 'peer' ? back.hints : null, false);
});

test('LOC-SYR-2, LOC-SYR-3: S2 sturdyref with [] hints encodes {} and formats without ?', () => {
  const r = sturdyRef(peerLocator('onion', 'abc', []), hex('6d792d6f626a656374'));
  assert.equal(
    toHex(encode(sturdyRefToSyrup(r))),
    '3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d7065657235276f6e696f6e33226162637b7d3e393a6d792d6f626a6563743e',
  );
  assert.equal(formatUri(r), 'ocapn://abc.onion/s/my-object');
});

test('LOC-SYR-4, LOC-DEF-1: S3 caller-built struct in non-key order', () => {
  const got = peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([['b', '1'], ['aa', '2']])]));
  assert.deepStrictEqual(got, peerLocator('tcp', 'd', [['aa', '2'], ['b', '1']]));
  assert.deepStrictEqual(got, pl('tcp', 'd', [['aa', '2'], ['b', '1']]));
  assertPeerShape(got);
  assert.equal(
    toHex(encode(peerToSyrup(got))),
    '3c3130276f6361706e2d7065657233277463703122647b312262312231322261613122327d3e',
  );
});

test('LOC-SYR-1: S4 peerToSyrup lists struct entries in key order', () => {
  assert.deepStrictEqual(
    peerToSyrup(peerLocator('tcp', 'd', [['b', '1'], ['aa', '2']])),
    record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([['aa', '2'], ['b', '1']])]),
  );
});

test('LOC-SYR-1: S5 peerToSyrup of false hints', () => {
  assert.deepStrictEqual(peerToSyrup(peerLocator('tcp', 'd')), P);
});

test('LOC-SYR-2: S6 sturdyRefToSyrup', () => {
  assert.deepStrictEqual(sturdyRefToSyrup(sturdyRef(peerLocator('tcp', 'd'), hex('00'))), record(symbol('ocapn-sturdyref'), [P, hex('00')]));
});

test('LOC-ID-1: S7 {} hints and false hints are the same peer', () => {
  assert.equal(
    samePeer(peerFromSyrup(decode(hex('3c3130276f6361706e2d7065657233277463703122647b7d3e'))), peerLocator('tcp', 'd')),
    true,
  );
});

// ---------- C: construction and validation ----------

interface CRow {
  readonly id: string;
  readonly ids: string;
  readonly call: () => unknown;
  readonly expect: LocatorErrorCode | 'ok';
}

const k32 = (n: number): HintEntry[] => Array.from({ length: n }, (_, i): HintEntry => ['k' + i, 'v']);

const C: readonly CRow[] = [
  { id: 'C1', ids: 'LOC-VAL-1', call: () => peerLocator('t'.repeat(64), 'd'), expect: 'ok' },
  { id: 'C2', ids: 'LOC-VAL-1', call: () => peerLocator('t'.repeat(65), 'd'), expect: 'BAD_TRANSPORT' },
  { id: 'C3', ids: 'LOC-VAL-1', call: () => peerLocator('', 'd'), expect: 'BAD_TRANSPORT' },
  { id: 'C4', ids: 'LOC-VAL-1', call: () => peerLocator('a.b', 'd'), expect: 'BAD_TRANSPORT' },
  { id: 'C5', ids: 'LOC-VAL-1', call: () => peerLocator('TCP', 'd'), expect: 'BAD_TRANSPORT' },
  { id: 'C6', ids: 'LOC-VAL-1', call: () => peerLocator('tcp ', 'd'), expect: 'BAD_TRANSPORT' },
  { id: 'C7', ids: 'LOC-VAL-1', call: () => peerLocator('té', 'd'), expect: 'BAD_TRANSPORT' },
  { id: 'C8', ids: 'LOC-VAL-2', call: () => peerLocator('tcp', ''), expect: 'BAD_DESIGNATOR' },
  { id: 'C9', ids: 'LOC-VAL-2', call: () => peerLocator('tcp', '\uD800'), expect: 'BAD_DESIGNATOR' },
  { id: 'C10', ids: 'LOC-VAL-2', call: () => peerLocator('tcp', 'a'.repeat(1024)), expect: 'ok' },
  { id: 'C11', ids: 'LOC-VAL-2', call: () => peerLocator('tcp', 'a'.repeat(1025)), expect: 'BAD_DESIGNATOR' },
  { id: 'C12', ids: 'LOC-VAL-2, LOC-DEF-1', call: () => peerLocator('tcp', 'ö'.repeat(512)), expect: 'ok' },
  { id: 'C13', ids: 'LOC-VAL-2, LOC-DEF-1', call: () => peerLocator('tcp', 'ö'.repeat(512) + 'a'), expect: 'BAD_DESIGNATOR' },
  { id: 'C14', ids: 'LOC-VAL-3', call: () => peerLocator('tcp', 'd', [['', 'v']]), expect: 'BAD_HINT' },
  { id: 'C15', ids: 'LOC-VAL-4', call: () => peerLocator('tcp', 'd', [['k', '\uDC00']]), expect: 'BAD_HINT' },
  { id: 'C16', ids: 'LOC-VAL-3', call: () => peerLocator('tcp', 'd', [['k'.repeat(65), 'v']]), expect: 'BAD_HINT' },
  { id: 'C17', ids: 'LOC-VAL-3, LOC-VAL-4', call: () => peerLocator('tcp', 'd', [['k'.repeat(64), 'v'.repeat(1024)]]), expect: 'ok' },
  { id: 'C18', ids: 'LOC-VAL-4', call: () => peerLocator('tcp', 'd', [['k', 'v'.repeat(1025)]]), expect: 'BAD_HINT' },
  { id: 'C19', ids: 'LOC-VAL-5', call: () => peerLocator('tcp', 'd', [['a', '1'], ['a', '2']]), expect: 'DUPLICATE_HINT' },
  { id: 'C20', ids: 'LOC-VAL-5', call: () => peerLocator('tcp', 'd', k32(33)), expect: 'TOO_MANY_HINTS' },
  { id: 'C21', ids: 'LOC-VAL-5', call: () => peerLocator('tcp', 'd', k32(32)), expect: 'ok' },
  { id: 'C22', ids: 'LOC-VAL-5', call: () => peerLocator('tcp', 'd', [['', 'x'], ...k32(32)]), expect: 'TOO_MANY_HINTS' },
  { id: 'C23', ids: 'LOC-VAL-5', call: () => peerLocator('tcp', 'd', [['a', '1'], ['', 'x'], ['a', '2']]), expect: 'BAD_HINT' },
  { id: 'C24', ids: 'LOC-VAL-7', call: () => peerLocator('A', '', [['', '']]), expect: 'BAD_TRANSPORT' },
  { id: 'C25', ids: 'LOC-VAL-7', call: () => peerLocator('tcp', '', [['', '']]), expect: 'BAD_DESIGNATOR' },
  { id: 'C29', ids: 'LOC-VAL-6, LOC-CTOR-3', call: () => sturdyRef(peerLocator('tcp', 'd'), new Uint8Array(0)), expect: 'BAD_SWISS' },
  { id: 'C30', ids: 'LOC-VAL-6, LOC-CTOR-3', call: () => sturdyRef(peerLocator('tcp', 'd'), new Uint8Array(1025)), expect: 'BAD_SWISS' },
  { id: 'C31', ids: 'LOC-VAL-6, LOC-CTOR-3', call: () => sturdyRef(peerLocator('tcp', 'd'), new Uint8Array(1024)), expect: 'ok' },
  {
    id: 'C32',
    ids: 'LOC-VAL-7, LOC-CTOR-3, LOC-VAL-8',
    call: () => sturdyRef({ kind: 'peer', transport: 'a.b', designator: 'd', hints: false }, new Uint8Array(0)),
    expect: 'BAD_TRANSPORT',
  },
  {
    id: 'C35',
    ids: 'LOC-VAL-8',
    call: () => formatUri({ kind: 'peer', transport: 'tcp', designator: 'd', hints: [['a', '1'], ['a', '2']] }),
    expect: 'DUPLICATE_HINT',
  },
  {
    id: 'C36',
    ids: 'LOC-VAL-8',
    call: () => peerToSyrup({ kind: 'peer', transport: 'Tcp', designator: 'd', hints: false }),
    expect: 'BAD_TRANSPORT',
  },
  {
    id: 'C37',
    ids: 'LOC-VAL-8',
    call: () =>
      formatUri({ kind: 'sturdyref', peer: { kind: 'peer', transport: 'tcp', designator: 'd', hints: false }, swissNum: new Uint8Array(0) }),
    expect: 'BAD_SWISS',
  },
  {
    id: 'C38',
    ids: 'LOC-VAL-8, LOC-ID-2',
    call: () => peerKey({ kind: 'peer', transport: 'tcp', designator: '\uD800', hints: false }),
    expect: 'BAD_DESIGNATOR',
  },
];

for (const row of C) {
  if (row.expect === 'ok') {
    test(`LOC-VAL-7: ${row.id} [${row.ids}] succeeds`, () => {
      assert.notEqual(row.call(), undefined);
    });
  } else {
    const code = row.expect;
    test(`LOC-ERR-1: ${row.id} [${row.ids}] throws ${code}`, () => assertCode(row.call, code, row.id));
  }
}

test('LOC-CTOR-1, LOC-TYPE-1: C1/C10/C12/C17/C21 successful results are normal forms', () => {
  const a = peerLocator('t'.repeat(64), 'd');
  assert.deepStrictEqual(a, pl('t'.repeat(64), 'd'));
  assertPeerShape(a);
  assert.deepStrictEqual(peerLocator('tcp', 'a'.repeat(1024)), pl('tcp', 'a'.repeat(1024)));
  assert.deepStrictEqual(peerLocator('tcp', 'ö'.repeat(512)), pl('tcp', 'ö'.repeat(512)));
  const c17 = peerLocator('tcp', 'd', [['k'.repeat(64), 'v'.repeat(1024)]]);
  assert.deepStrictEqual(c17, pl('tcp', 'd', [['k'.repeat(64), 'v'.repeat(1024)]]));
  assertPeerShape(c17);
  const c21 = peerLocator('tcp', 'd', k32(32));
  assert.deepStrictEqual(c21, pl('tcp', 'd', k32(32)));
  assertPeerShape(c21);
  const c31 = sturdyRef(peerLocator('tcp', 'd'), new Uint8Array(1024));
  assert.deepStrictEqual(c31, sr(pl('tcp', 'd'), new Uint8Array(1024)));
  assertSturdyShape(c31);
});

test('LOC-CTOR-1: C26 undefined hints deep-equal false hints', () => {
  const a = peerLocator('tcp', 'd', undefined);
  assert.deepStrictEqual(a, peerLocator('tcp', 'd', false));
  assert.equal(a.hints, false);
  assert.deepStrictEqual(peerLocator('tcp', 'd'), peerLocator('tcp', 'd', false));
});

test('LOC-CTOR-1, LOC-DEF-2: C27 [] hints stay [] (not false)', () => {
  const a = peerLocator('tcp', 'd', []);
  assert.deepStrictEqual(a.hints, []);
  assertPeerShape(a);
});

test('LOC-CTOR-1, LOC-DEF-2: C28 hints come back in key order', () => {
  assert.deepStrictEqual(peerLocator('tcp', 'd', [['b', '1'], ['a', '2']]).hints, [['a', '2'], ['b', '1']]);
});

test('LOC-CTOR-3: C33 swissNum is a copy of exactly the view bytes', () => {
  const s = sturdyRef(peerLocator('tcp', 'd'), hex('00112233').subarray(1, 3)).swissNum;
  assert.deepStrictEqual(s, hex('1122'));
  assert.equal(s.byteOffset, 0);
  assert.equal(s.buffer.byteLength, 2);
});

test('LOC-VAL-8, LOC-URIF-2: C34 formatUri of an unsorted literal', () => {
  assert.equal(formatUri({ kind: 'peer', transport: 'tcp', designator: 'd', hints: [['b', '1'], ['a', '2']] }), 'ocapn://d.tcp?a=2&b=1');
});

test('LOC-URIF-2: C39 [] hints format with no ?', () => {
  assert.equal(formatUri(peerLocator('tcp', 'd', [])), 'ocapn://d.tcp');
});

test('LOC-ERR-2: C40 new LocatorError', () => {
  const e = new LocatorError('BAD_PATH', 'x');
  assert.equal(e.code, 'BAD_PATH');
  assert.equal(e.message, 'x');
  assert.equal(e.name, 'LocatorError');
  assert.ok(e instanceof Error);
  assert.ok(e instanceof LocatorError);
});

// ---------- K: peer identity ----------

test('LOC-ID-1: K1 hints ignored (false vs host)', () => {
  assert.equal(samePeer(peerLocator('tcp', 'd'), peerLocator('tcp', 'd', [['host', 'x']])), true);
});
test('LOC-ID-1: K2 hints ignored (false vs [])', () => {
  assert.equal(samePeer(peerLocator('tcp', 'd'), peerLocator('tcp', 'd', [])), true);
});
test('LOC-ID-1: K3 hints ignored (different values)', () => {
  assert.equal(samePeer(peerLocator('tcp', 'd', [['a', '1']]), peerLocator('tcp', 'd', [['a', '2']])), true);
});
test('LOC-ID-1: K4 designator case is significant', () => {
  assert.equal(samePeer(peerLocator('tcp', 'd'), peerLocator('tcp', 'D')), false);
});
test('LOC-ID-1: K5 transport differs', () => {
  assert.equal(samePeer(peerLocator('tcp', 'd'), peerLocator('onion', 'd')), false);
});
test('LOC-ID-1: K6 no Unicode normalisation', () => {
  assert.equal(samePeer(peerLocator('tcp', 'é'), peerLocator('tcp', 'é')), false);
});
test('LOC-ID-1, LOC-VAL-8: K7 a is validated first', () => {
  assertCode(
    () =>
      samePeer(
        { kind: 'peer', transport: 'TCP', designator: '', hints: false },
        { kind: 'peer', transport: 'tcp', designator: '', hints: false },
      ),
    'BAD_TRANSPORT',
    'K7',
  );
});
test('LOC-ID-1, LOC-VAL-8: K8 b is validated', () => {
  assertCode(() => samePeer(peerLocator('tcp', 'd'), { kind: 'peer', transport: 'tcp', designator: '', hints: false }), 'BAD_DESIGNATOR', 'K8');
});
test('LOC-ID-2: K9 peerKey drops hints', () => {
  assert.equal(
    peerKey(peerLocator('tcp-testing-only', 'a2ef69ddd5f84840970612ff660f5058', [['host', '127.0.0.1'], ['port', '22045']])),
    'ocapn://a2ef69ddd5f84840970612ff660f5058.tcp-testing-only',
  );
});
test('LOC-ID-2: K10 peerKey percent-encodes the designator', () => {
  assert.equal(peerKey(peerLocator('tcp', 'a b/c')), 'ocapn://a%20b%2Fc.tcp');
});
test('LOC-ID-2: K11 peerKey with a trailing dot in the designator', () => {
  assert.equal(peerKey(peerLocator('tcp', 'x.')), 'ocapn://x..tcp');
});
test('LOC-ID-2: K12 peerKey with [] hints', () => {
  assert.equal(peerKey(peerLocator('tcp', 'd', [])), 'ocapn://d.tcp');
});
test('LOC-ID-2, LOC-URIP-10: K13 peerKey of a parsed non-canonical URI', () => {
  const p = parseUri('ocapn://a%2Eb.tcp?x=1');
  assert.equal(p.kind, 'peer');
  if (p.kind === 'peer') assert.equal(peerKey(p), 'ocapn://a.b.tcp');
});
