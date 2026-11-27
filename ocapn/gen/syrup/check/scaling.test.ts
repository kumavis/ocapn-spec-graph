// Table R, scaling rows (R4 to R7), and further NQ-1 scaling checks for every
// input a peer controls. Measured as the node's Resources prose says: each
// size after a warm-up run, minimum of 5 runs, n against 8n, a failing
// comparison repeated before it is reported (helpers.ts scalingRatio).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStreamDecoder, decode, decodePrefix, encode, SyrupError } from '../index.ts';
import type { SyrupStructEntry, SyrupValue } from '../index.ts';
import { assertScaling, thrownBy } from './helpers.ts';
import { ascii, concat, record, struct } from './notation.ts';
import { R } from './vectors.data.ts';

const ratioOf = (id: string): number => {
  const r = R.find((x) => x.id === id);
  if (r === undefined || !('ratio' in r.limit)) throw new Error(`no scaling row ${id}`);
  return r.limit.ratio;
};
const NQ = 24;

/** A byte array encoding of exactly n bytes: `${n - k}:` + payload, k the prefix length. */
function bytesOfLength(n: number): Uint8Array {
  let L = n;
  while (String(L).length + 1 + L !== n) L--;
  const out = new Uint8Array(n);
  out.set(ascii(`${L}:`));
  return out;
}

test('NQ-1, SYRUP-STREAM-6: R4 one value of n bytes pushed one byte per push', () => {
  assertScaling((n) => {
    const b = bytesOfLength(n);
    return () => {
      let got = 0;
      const d = createStreamDecoder(() => {
        got++;
      });
      for (let i = 0; i < b.length; i++) d.push(b.subarray(i, i + 1));
      assert.equal(got, 1);
    };
  }, 2 ** 15, ratioOf('R4'), 'NQ-1, SYRUP-STREAM-6: R4 one value of n ');
});

test('NQ-1, SYRUP-ENC-11: R5 encode of 64 nested out-of-order structs around a string of n bytes', () => {
  assertScaling((n) => {
    let v: SyrupValue = 'x'.repeat(n);
    for (let i = 0; i < 64; i++) v = struct([['b', v], ['a', 'y']]);
    const value = v;
    return () => {
      encode(value);
    };
  }, 2 ** 15, ratioOf('R5'), 'NQ-1, SYRUP-ENC-11: R5 encode of 64 nest');
});

test('NQ-1, SYRUP-ENC-17: R6 E74\'s value with maxOutputBytes 2^20 and 2^23 (work is O(L), not O(output))', () => {
  let v: SyrupValue = true;
  for (let i = 0; i < 60; i++) v = [v, v];
  const value = v;
  assertScaling((L) => () => {
    const t = thrownBy(() => encode(value, { maxOutputBytes: L }));
    assert.ok(t instanceof SyrupError && t.code === 'LIMIT_SIZE');
  }, 2 ** 20, ratioOf('R6'), 'R6');
});

test('NQ-1, SYRUP-PREFIX-4: R7 decodePrefix time does not depend on bytes after the value (74 + m zero bytes, m = 2^20 and 2^23)', () => {
  assertScaling((m) => {
    const b = new Uint8Array(1 + m);
    b[0] = 0x74;
    return () => {
      for (let i = 0; i < 20000; i++) decodePrefix(b);
    };
  }, 2 ** 20, ratioOf('R7'), 'NQ-1, SYRUP-PREFIX-4: R7 decodePrefix ti');
});

test('NQ-1, SYRUP-PREFIX-4: decodePrefix time does not depend on bytes after the trigger index (78 + m zero bytes)', () => {
  assertScaling((m) => {
    const b = new Uint8Array(1 + m);
    b[0] = 0x78;
    return () => {
      for (let i = 0; i < 2000; i++) thrownBy(() => decodePrefix(b));
    };
  }, 2 ** 20, ratioOf('R7'), 'NQ-1, SYRUP-PREFIX-4: decodePrefix time ');
});

// ---------------------------------------------------------------------------
// Further NQ-1 checks: decoders

test('NQ-1: decode of a list of n elements', () => {
  assertScaling((n) => {
    const b = concat(ascii('['), new Uint8Array(n).fill(0x74), ascii(']'));
    return () => {
      decode(b);
    };
  }, 2 ** 17, NQ, 'NQ-1: decode of a list of n elements');
});

test('NQ-1, SYRUP-DEC-14: decode of a struct with n keys sharing a long common prefix', () => {
  assertScaling((n) => {
    const parts: string[] = ['{'];
    const pre = 'k'.repeat(48);
    for (let i = 0; i < n; i++) {
      const key = pre + String(i).padStart(8, '0');
      parts.push(`${key.length}"${key}t`);
    }
    parts.push('}');
    const b = ascii(parts.join(''));
    return () => {
      decode(b);
    };
  }, 2 ** 12, NQ, 'NQ-1, SYRUP-DEC-14: decode of a struct w');
});

test('NQ-1, SYRUP-DEC-14: decode of n structs nested as keys, each a few levels deep (bytes compared once per level)', () => {
  assertScaling((n) => {
    // a key that is itself a struct whose key is a struct ...: {{{1"a…t}t}t}
    const deep = (s: string, levels: number): string => (levels === 0 ? s : `{${deep(s, levels - 1)}t}`);
    const parts: string[] = ['['];
    for (let i = 0; i < n; i++) parts.push(deep(`8"${String(i).padStart(8, '0')}`, 10));
    parts.push(']');
    const b = ascii(parts.join(''));
    return () => {
      decode(b);
    };
  }, 2 ** 12, NQ, 'NQ-1, SYRUP-DEC-14: decode of n structs ');
});

test('NQ-1: decode of deeply nested containers repeated n times (depth 100 each)', () => {
  assertScaling((n) => {
    const one = '['.repeat(50) + '<1\'a'.repeat(50) + '>'.repeat(50) + ']'.repeat(50);
    const b = ascii('[' + one.repeat(n) + ']');
    return () => {
      decode(b);
    };
  }, 2 ** 9, NQ, 'NQ-1: decode of deeply nested containers');
});

test('NQ-1: decode of a string and of a byte array of n bytes', () => {
  assertScaling((n) => {
    const s = concat(ascii(`${n}"`), new Uint8Array(n).fill(0x61));
    const by = concat(ascii(`${n}:`), new Uint8Array(n).fill(0xff));
    return () => {
      decode(s);
      decode(by);
    };
  }, 2 ** 20, NQ, 'NQ-1: decode of a string and of a byte a');
});

test('NQ-1, SYRUP-DEC-1: decodePrefix of an unfinished list of n elements (incomplete)', () => {
  assertScaling((n) => {
    const b = concat(ascii('['), new Uint8Array(n).fill(0x66));
    return () => {
      assert.equal(decodePrefix(b).status, 'incomplete');
    };
  }, 2 ** 17, NQ, 'NQ-1, SYRUP-DEC-1: decodePrefix of an un');
});

test('NQ-1, SYRUP-STREAM-6: a stream of n small values in one chunk (n onValue calls)', () => {
  assertScaling((n) => {
    const b = ascii('t1+[]0"'.repeat(n));
    return () => {
      let got = 0;
      createStreamDecoder(() => {
        got++;
      }).push(b);
      assert.equal(got, 4 * n);
    };
  }, 2 ** 13, NQ, 'NQ-1, SYRUP-STREAM-6: a stream of n smal');
});

test('NQ-1, SYRUP-STREAM-6: one large value pushed in 64-byte chunks, and in growing chunks', () => {
  assertScaling((n) => {
    const b = bytesOfLength(n);
    return () => {
      let got = 0;
      const d = createStreamDecoder(() => {
        got++;
      });
      for (let i = 0; i < b.length; i += 64) d.push(b.subarray(i, i + 64));
      const d2 = createStreamDecoder(() => {
        got++;
      });
      for (let i = 0, step = 1; i < b.length; i += step, step = Math.min(step * 2, 4096)) d2.push(b.subarray(i, i + step));
      assert.equal(got, 2);
    };
  }, 2 ** 19, NQ, 'NQ-1, SYRUP-STREAM-6: one large value pu');
});

test('NQ-1, SYRUP-STREAM-6: a struct with many keys pushed one byte per push, with empty pushes in between', () => {
  assertScaling((n) => {
    const parts: string[] = ['{'];
    for (let i = 0; i < n; i++) parts.push(`6"${String(i).padStart(6, '0')}t`);
    parts.push('}');
    const b = ascii(parts.join(''));
    const empty = new Uint8Array(0);
    return () => {
      let got = 0;
      const d = createStreamDecoder(() => {
        got++;
      });
      for (let i = 0; i < b.length; i++) {
        d.push(b.subarray(i, i + 1));
        d.push(empty);
      }
      assert.equal(got, 1);
    };
  }, 2 ** 11, NQ, 'NQ-1, SYRUP-STREAM-6: a struct with many');
});

test('NQ-1, SYRUP-STREAM-6: many empty pushes cost O(number of calls)', () => {
  assertScaling((n) => {
    const empty = new Uint8Array(0);
    return () => {
      const d = createStreamDecoder(() => {});
      d.push(ascii('[1:'));
      for (let i = 0; i < n; i++) d.push(empty);
      assert.equal(d.pending, 3);
    };
  }, 2 ** 17, NQ, 'NQ-1, SYRUP-STREAM-6: many empty pushes ');
});

// ---------------------------------------------------------------------------
// Further NQ-1 checks: encoder

test('NQ-1: encode of a list of n integers, and of a string of n bytes', () => {
  assertScaling((n) => {
    const l: SyrupValue[] = Array.from({ length: n }, (_, i) => BigInt(i));
    const s = 'aé'.repeat(n);
    return () => {
      encode(l);
      encode(s);
    };
  }, 2 ** 15, NQ, 'NQ-1: encode of a list of n integers, an');
});

test('NQ-1, SYRUP-ENC-11: encode of a struct with n entries given in reverse order', () => {
  assertScaling((n) => {
    const entries: SyrupStructEntry[] = [];
    for (let i = n - 1; i >= 0; i--) entries.push([String(i).padStart(8, '0'), BigInt(i)]);
    const s = struct(entries);
    return () => {
      encode(s);
    };
  }, 2 ** 12, NQ, 'NQ-1, SYRUP-ENC-11: encode of a struct w');
});

test('NQ-1: encode of deeply nested values repeated n times (depth 100 each)', () => {
  assertScaling((n) => {
    let one: SyrupValue = 1n;
    for (let i = 0; i < 10; i++) one = struct([['k', one]]);
    for (let i = 0; i < 90; i++) one = i % 2 === 0 ? [one] : record(Symbol.for('r'), [one]);
    const l: SyrupValue[] = Array.from({ length: n }, () => one);
    return () => {
      encode(l);
    };
  }, 2 ** 8, NQ, 'NQ-1: encode of deeply nested values rep');
});
