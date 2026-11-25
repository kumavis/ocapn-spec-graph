// NQ-1 scaling tests (n vs 8n, ratio < 24) and LOC-LIM-2's O(1) rejections.
import test from 'node:test';
import assert from 'node:assert/strict';
import { record, symbol, type SyrupStruct, type SyrupStructEntry, type SyrupValue } from '../../syrup/index.ts';
import { LocatorError, parseUri, peerFromSyrup, sturdyRefFromSyrup } from '../index.ts';
import { assertScales, timeMin } from './helpers.ts';

/** Runs parseUri and swallows only LocatorError. */
function parseQuiet(u: string): () => void {
  return () => {
    try {
      parseUri(u);
    } catch (e) {
      if (!(e instanceof LocatorError)) throw e;
    }
  };
}

function fromQuiet(v: SyrupValue, sturdy = false): () => void {
  return () => {
    try {
      if (sturdy) sturdyRefFromSyrup(v);
      else peerFromSyrup(v);
    } catch (e) {
      if (!(e instanceof LocatorError)) throw e;
    }
  };
}

/** Time ratio large/small for an operation that should cost the same at both sizes; best of 3. */
function bestRatio(small: () => void, large: () => void): number {
  let reps = 200;
  while (reps < 1 << 20 && timeMin(small, reps, 2) < 3) reps *= 2;
  let best = Infinity;
  for (let i = 0; i < 3 && best >= 24; i++) best = Math.min(best, timeMin(large, reps) / timeMin(small, reps));
  return best;
}

const N = 16000; // 8n = 128000 ≤ maxUriLength once the fixed prefix is added

function fit(prefix: string, unit: string, size: number, suffix = ''): string {
  const k = Math.floor((size - prefix.length - suffix.length) / unit.length);
  const s = prefix + unit.repeat(k) + suffix;
  assert.ok(s.length <= 131072);
  return s;
}

const URI_SHAPES: readonly [string, (n: number) => string][] = [
  ['many . in the authority', (n) => fit('ocapn://', 'a.', n, 'tcp')],
  ['only . in the authority', (n) => fit('ocapn://', '.', n, 'tcp')],
  ['many %XX in the designator', (n) => fit('ocapn://', '%41', n, '.tcp')],
  ['many %XX multibyte in the designator', (n) => fit('ocapn://', '%C3%B6', n, '.tcp')],
  ['many % (bad) at the end of the designator', (n) => fit('ocapn://', 'a', n, '%.tcp')],
  ['many & in the query', (n) => fit('ocapn://a.tcp?', '&', n)],
  ['many pairs in the query', (n) => fit('ocapn://a.tcp?', 'a=1&', n)],
  ['many = in one value', (n) => fit('ocapn://a.tcp?k=', '=', n)],
  ['many %XX in one value', (n) => fit('ocapn://a.tcp?k=', '%41', n)],
  ['many + in one key', (n) => fit('ocapn://a.tcp?', '+', n, '=v')],
  ['many ? in the query', (n) => fit('ocapn://a.tcp?k=', '?', n)],
  ['many %XX in the swiss segment', (n) => fit('ocapn://a.tcp/s/', '%41', n)],
  ['many / in the path', (n) => fit('ocapn://a.tcp/s/', 'x/', n)],
  ['# at the very end', (n) => fit('ocapn://', 'a', n, '#')],
  ['bad character at the very end', (n) => fit('ocapn://', 'a', n, ' ')],
  ['bad character at the end of the query', (n) => fit('ocapn://a.tcp?k=', 'v', n, ' ')],
  ['long designator then a valid path', (n) => fit('ocapn://', 'a', n, '.tcp/s/x')],
  ['invalid UTF-8 at the end of a long designator', (n) => fit('ocapn://', '%41', n, '%FF.tcp')],
];

for (const [name, make] of URI_SHAPES) {
  test(`NQ-1: parseUri is linear in uri.length (${name})`, () => {
    assertScales((n) => parseQuiet(make(n)), N, 4, name);
  });
}

function peerRec(designator: string, hints: SyrupValue = false): SyrupValue {
  return record(symbol('ocapn-peer'), [symbol('tcp'), designator, hints]);
}

function hintStruct(key: string, value: string): SyrupStruct {
  const entries: SyrupStructEntry[] = [[key, value]];
  return { kind: 'struct', entries };
}

const SYRUP_SHAPES: readonly [string, (n: number) => () => void][] = [
  ['long designator', (n) => fromQuiet(peerRec('a'.repeat(n)))],
  ['long multibyte designator', (n) => fromQuiet(peerRec('\u{1F600}'.repeat(n / 2)))],
  ['long designator ending in a lone surrogate', (n) => fromQuiet(peerRec('a'.repeat(n) + '\uD800'))],
  ['long hint value', (n) => fromQuiet(peerRec('d', hintStruct('k', 'v'.repeat(n))))],
  ['long hint key', (n) => fromQuiet(peerRec('d', hintStruct('k'.repeat(n), 'v')))],
  ['long multibyte hint value', (n) => fromQuiet(peerRec('d', hintStruct('k', 'ö'.repeat(n))))],
  ['long swiss number', (n) => fromQuiet(record(symbol('ocapn-sturdyref'), [peerRec('d'), new Uint8Array(n)]), true)],
  ['long designator inside a sturdyref', (n) => fromQuiet(record(symbol('ocapn-sturdyref'), [peerRec('a'.repeat(n)), new Uint8Array(1)]), true)],
];

for (const [name, make] of SYRUP_SHAPES) {
  test(`NQ-1: peerFromSyrup / sturdyRefFromSyrup are linear in field size (${name})`, () => {
    assertScales(make, 100000, 4, name);
  });
}

test('LOC-LIM-2, LOC-URIP-1: an over-long uri is rejected in O(1)', () => {
  const small = 'ocapn://' + 'x'.repeat(131073);
  const huge = 'ocapn://' + 'x'.repeat(131073 * 64);
  const ratio = bestRatio(parseQuiet(small), parseQuiet(huge));
  assert.ok(ratio < 24, `ratio ${ratio.toFixed(2)} for 64× the length`);
});

test('LOC-LIM-2: TOO_MANY_HINTS in a struct is decided without reading the entries', () => {
  const mk = (count: number): SyrupValue => {
    const e: SyrupStructEntry = [1n, 1n];
    const entries: SyrupStructEntry[] = Array.from({ length: count }, () => e);
    const st: SyrupStruct = { kind: 'struct', entries };
    return peerRec('d', st);
  };
  const small = fromQuiet(mk(33));
  const large = fromQuiet(mk(33 * 20000));
  const ratio = bestRatio(small, large);
  assert.ok(ratio < 24, `ratio ${ratio.toFixed(2)} for 20000× the entries`);
});
