// NQ-1 scaling checks: run at n and 8n; the time ratio must stay below 24.
import { test } from 'node:test';
import { encode, decode, decodePrefix, createStreamDecoder, struct, record } from '../index.ts';
import type { SyrupValue, SyrupStructEntry } from '../index.ts';
import { ascii, concat, Prng, assertScales, nestedLists } from './helpers.ts';

function intList(n: number): Uint8Array {
  return ascii('[' + '7+'.repeat(n) + ']');
}

test('NQ-1: decode a list of n integers', () => {
  assertScales((n) => {
    const b = intList(n);
    return () => void decode(b);
  }, 60000);
});

test('NQ-1: decode a byte string and a UTF-8 string of n bytes', () => {
  assertScales((n) => {
    const b = concat(ascii(`${n}:`), new Uint8Array(n).fill(0x61));
    const s = concat(ascii(`${2 * n}"`), new TextEncoder().encode('é'.repeat(n)));
    return () => {
      decode(b);
      decode(s);
    };
  }, 600000);
});

test('NQ-1: decode a struct of n sorted keys', () => {
  assertScales((n) => {
    const keys: string[] = [];
    for (let i = 0; i < n; i++) keys.push(String(i).padStart(8, '0'));
    const b = ascii('{' + keys.map((k) => `8"${k}t`).join('') + '}');
    return () => void decode(b);
  }, 15000);
});

test('NQ-1: decode a record of n fields and deep nesting up to maxDepth', () => {
  assertScales((n) => {
    const b = ascii("<1'r" + 'f'.repeat(n) + '>');
    return () => void decode(b);
  }, 60000);
  assertScales((n) => {
    const b = ascii('['.repeat(n) + ']'.repeat(n));
    return () => {
      for (let i = 0; i < 300; i++) decode(b, { maxDepth: 1000 });
    };
  }, 120);
});

test('NQ-1: encode a list of n values and a struct of n shuffled entries', () => {
  assertScales((n) => {
    const v: SyrupValue[] = [];
    for (let i = 0; i < n; i++) v.push(BigInt(i), 's', true);
    return () => void encode(v);
  }, 30000);
  assertScales((n) => {
    const r = new Prng(n);
    const entries: SyrupStructEntry[] = [];
    for (let i = 0; i < n; i++) entries.push([`k${i}`, BigInt(i)]);
    for (let i = entries.length - 1; i > 0; i--) {
      const j = r.int(i + 1);
      const a = entries[i];
      const b = entries[j];
      if (a === undefined || b === undefined) continue;
      entries[i] = b;
      entries[j] = a;
    }
    const s = struct(entries);
    return () => void encode(s);
  }, 8000);
  assertScales((n) => {
    const v = nestedLists(n);
    const w = record(1n, [v, v]);
    return () => {
      for (let i = 0; i < 300; i++) encode(w, { maxDepth: 1000 });
    };
  }, 120);
});

test('NQ-1: stream decoder fed one byte per push (one long value)', () => {
  assertScales((n) => {
    const b = concat(ascii(`${n}:`), new Uint8Array(n).fill(0x62));
    const chunks: Uint8Array[] = [];
    for (let i = 0; i < b.length; i++) chunks.push(b.subarray(i, i + 1));
    return () => {
      const d = createStreamDecoder();
      for (const c of chunks) d.push(c);
    };
  }, 60000);
});

test('NQ-1: stream decoder fed one byte per push (a list of n integers, and n top-level values)', () => {
  assertScales((n) => {
    const b = intList(n);
    const chunks: Uint8Array[] = [];
    for (let i = 0; i < b.length; i++) chunks.push(b.subarray(i, i + 1));
    return () => {
      const d = createStreamDecoder();
      for (const c of chunks) d.push(c);
    };
  }, 20000);
  assertScales((n) => {
    const b = ascii('1"x'.repeat(n));
    const chunks: Uint8Array[] = [];
    for (let i = 0; i < b.length; i++) chunks.push(b.subarray(i, i + 1));
    return () => {
      const d = createStreamDecoder();
      for (const c of chunks) d.push(c);
    };
  }, 20000);
});

test('NQ-1: stream decoder with medium chunks over a long string', () => {
  assertScales((n) => {
    const b = concat(ascii(`${n}"`), new Uint8Array(n).fill(0x63));
    const chunks: Uint8Array[] = [];
    for (let i = 0; i < b.length; i += 61) chunks.push(b.subarray(i, i + 61));
    return () => {
      const d = createStreamDecoder();
      for (const c of chunks) d.push(c);
    };
  }, 1000000);
});

test('NQ-1: decodePrefix on a growing incomplete input costs O(bytes examined)', () => {
  assertScales((n) => {
    const b = intList(n).subarray(0, 2 * n);
    return () => void decodePrefix(b);
  }, 60000);
});
