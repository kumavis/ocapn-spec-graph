// NQ-1 scaling checks: each workload at n and 8n; best-of-several time ratio must be < 24.
// The bound measured against is the node's "Resources" paragraph.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStreamDecoder, decode, decodePrefix, encode } from '../index.ts';
import type { SyrupStructEntry, SyrupValue } from '../index.ts';
import { Prng, ascii, assertScaling, concat } from './util.ts';

function keyName(i: number): string {
  return `k${String(i).padStart(8, '0')}`;
}

/** A canonical struct of n entries with sorted same-length string keys. */
function sortedStructBytes(n: number): Uint8Array {
  let s = '{';
  for (let i = 0; i < n; i++) s += `9"${keyName(i)}${i}+`;
  return ascii(`${s}}`);
}

test('NQ-1: decode of a list of n integers is linear', () => {
  assertScaling(
    (n) => {
      const b = ascii(`[${'12+'.repeat(n)}]`);
      return () => {
        decode(b);
      };
    },
    20000,
    'decode list',
  );
});

test('NQ-1: decode of a struct of n sorted keys is linear (each key compared with its neighbour only)', () => {
  assertScaling(
    (n) => {
      const b = sortedStructBytes(n);
      return () => {
        decode(b);
      };
    },
    5000,
    'decode struct',
  );
});

test('NQ-1: decode of keys sharing a long common prefix costs O(shorter key) per comparison', () => {
  assertScaling(
    (n) => {
      // n keys of length ~n/50 sharing all but the last bytes: total input ~ n^2/50 bytes would be quadratic
      // to *build*; instead keep the key length fixed at 200 and grow the count.
      const prefix = 'p'.repeat(200);
      let s = '{';
      for (let i = 0; i < n; i++) s += `208"${prefix}${String(i).padStart(8, '0')}t`;
      const b = ascii(`${s}}`);
      return () => {
        decode(b);
      };
    },
    500,
    'decode long keys',
  );
});

test('NQ-1: decode of one long string and one long byte array is linear', () => {
  assertScaling(
    (n) => {
      const body = 'aé熊'.repeat(n);
      const sb = new TextEncoder().encode(body);
      const b = concat(ascii(`[${sb.length}"`), sb, ascii(`${n}:`), new Uint8Array(n), ascii(']'));
      return () => {
        decode(b);
      };
    },
    40000,
    'decode string',
  );
});

test('NQ-1: decode of nesting up to maxDepth is linear in depth', () => {
  assertScaling(
    (n) => {
      const b = ascii('[1+'.repeat(n) + ']'.repeat(n));
      return () => {
        decode(b, { maxDepth: 1000 });
      };
    },
    120,
    'decode nesting',
  );
});

test('NQ-1: encode of a struct of n shuffled entries is O(n log n)', () => {
  assertScaling(
    (n) => {
      const rng = new Prng(n);
      const entries: SyrupStructEntry[] = [];
      for (let i = 0; i < n; i++) entries.push([keyName(i), BigInt(i)]);
      rng.shuffle(entries);
      const v: SyrupValue = { kind: 'struct', entries };
      return () => {
        encode(v);
      };
    },
    4000,
    'encode struct',
  );
});

test('NQ-1: encode of a list of n strings and byte arrays is linear', () => {
  assertScaling(
    (n) => {
      const v: SyrupValue[] = [];
      for (let i = 0; i < n; i++) v.push(i % 2 === 0 ? `s${i}` : new Uint8Array(4));
      return () => {
        encode(v);
      };
    },
    20000,
    'encode list',
  );
});

test('NQ-1: encode of nested structs whose keys contain structs stays within O(n · depth · log n)', () => {
  assertScaling(
    (n) => {
      // a list of n small structs, each with a struct key
      const v: SyrupValue[] = [];
      for (let i = 0; i < n; i++) {
        v.push({
          kind: 'struct',
          entries: [
            [{ kind: 'struct', entries: [['x', BigInt(i)]] }, 1n],
            ['a', 2n],
          ],
        });
      }
      return () => {
        encode(v);
      };
    },
    3000,
    'encode struct keys',
  );
});

test('NQ-1: a stream fed one byte per push costs O(|S|) (one long value)', () => {
  assertScaling(
    (n) => {
      const b = ascii(`[${'12+'.repeat(n)}]`);
      const chunks: Uint8Array[] = [];
      for (let i = 0; i < b.length; i++) chunks.push(b.subarray(i, i + 1));
      return () => {
        const d = createStreamDecoder();
        let got = 0;
        for (const c of chunks) got += d.push(c).length;
        assert.equal(got, 1);
      };
    },
    3000,
    'stream bytes list',
  );
});

test('NQ-1: a stream fed a long byte-array payload one byte per push costs O(|S|)', () => {
  assertScaling(
    (n) => {
      const b = concat(ascii(`${n}:`), new Uint8Array(n));
      const chunks: Uint8Array[] = [];
      for (let i = 0; i < b.length; i++) chunks.push(b.subarray(i, i + 1));
      return () => {
        const d = createStreamDecoder();
        let got = 0;
        for (const c of chunks) got += d.push(c).length;
        assert.equal(got, 1);
      };
    },
    8000,
    'stream bytes payload',
  );
});

test('NQ-1: a stream fed a long string in small chunks costs O(|S|)', () => {
  assertScaling(
    (n) => {
      const b = concat(ascii(`${n}"`), new Uint8Array(n).fill(0x61));
      const chunks: Uint8Array[] = [];
      for (let i = 0; i < b.length; i += 3) chunks.push(b.subarray(i, i + 3));
      return () => {
        const d = createStreamDecoder();
        let got = 0;
        for (const c of chunks) got += d.push(c).length;
        assert.equal(got, 1);
      };
    },
    12000,
    'stream string payload',
  );
});

test('NQ-1: a stream of many small values in one chunk, and one byte per push, is linear', () => {
  assertScaling(
    (n) => {
      const b = ascii('t1+[]'.repeat(n));
      const chunks: Uint8Array[] = [];
      for (let i = 0; i < b.length; i++) chunks.push(b.subarray(i, i + 1));
      return () => {
        const d = createStreamDecoder();
        assert.equal(d.push(b).length, 3 * n);
        const d2 = createStreamDecoder();
        let got = 0;
        for (const c of chunks) got += d2.push(c).length;
        assert.equal(got, 3 * n);
      };
    },
    1500,
    'stream many values',
  );
});

test('NQ-1: a stream of a sorted struct fed one byte per push is linear', () => {
  assertScaling(
    (n) => {
      const b = sortedStructBytes(n);
      const chunks: Uint8Array[] = [];
      for (let i = 0; i < b.length; i++) chunks.push(b.subarray(i, i + 1));
      return () => {
        const d = createStreamDecoder();
        let got = 0;
        for (const c of chunks) got += d.push(c).length;
        assert.equal(got, 1);
      };
    },
    400,
    'stream struct',
  );
});

test('NQ-1: decodePrefix cost follows bytes examined, not the buffer length', () => {
  assertScaling(
    (n) => {
      const b = concat(ascii(`[${'1+'.repeat(n)}]`), new Uint8Array(1 << 20).fill(0x74));
      return () => {
        const r = decodePrefix(b);
        assert.equal(r.status, 'ok');
      };
    },
    20000,
    'decodePrefix',
  );
});
