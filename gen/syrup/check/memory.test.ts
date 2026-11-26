// Table R, memory rows (R1 to R3) and further memory bounds of the stream
// decoder (SYRUP-STREAM-6, SYRUP-LIM-3), measured as the node's Resources
// prose says: growth of process.memoryUsage().arrayBuffers across building
// at least 10 instances, each reading after forced GC, instances kept alive.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStreamDecoder, SyrupError } from '../index.ts';
import type { SyrupStreamDecoder } from '../index.ts';
import { arrayBufferGrowth, describe, MiB, NOTHING, thrownBy } from './helpers.ts';
import { ascii, concat } from './notation.ts';
import { R, ROW_IDS } from './vectors.data.ts';

const EIGHT = 8388608;
const limitOf = (id: string): number => {
  const r = R.find((x) => x.id === id);
  if (r === undefined || !('mib' in r.limit)) throw new Error(`no memory row ${id}`);
  return r.limit.mib * MiB;
};
const fmt = (n: number): string => `${(n / MiB).toFixed(1)} MiB`;

test('SYRUP-STREAM-6, SYRUP-STREAM-5: R1 the buffer follows pending after a large completed value (12 decoders)', async () => {
  const limit = limitOf('R1');
  const { growth, instances } = await arrayBufferGrowth(() => {
    const ds: SyrupStreamDecoder[] = [];
    for (let i = 0; i < 12; i++) {
      let n = 0;
      const d = createStreamDecoder(() => {
        n++;
      });
      d.push(concat(ascii(`${EIGHT}:`), new Uint8Array(EIGHT), ascii('t[')));
      assert.equal(n, 2);
      assert.equal(d.pending, 1);
      ds.push(d);
    }
    return ds;
  });
  assert.equal(instances.length, 12);
  assert.ok(growth < limit, `retained ${fmt(growth)}, bound ${fmt(limit)}`);
});

test('SYRUP-STREAM-6: R1 variant: the large value completes in a later push, or exactly at the chunk end (12 + 12 decoders)', async () => {
  const limit = limitOf('R1');
  for (const variant of ['split', 'exact'] as const) {
    const { growth } = await arrayBufferGrowth(() => {
      const ds: SyrupStreamDecoder[] = [];
      for (let i = 0; i < 12; i++) {
        let n = 0;
        const d = createStreamDecoder(() => {
          n++;
        });
        if (variant === 'split') {
          d.push(concat(ascii(`${EIGHT}:`), new Uint8Array(EIGHT / 2)));
          d.push(concat(new Uint8Array(EIGHT / 2), ascii('[')));
          assert.equal(d.pending, 1);
        } else {
          d.push(concat(ascii(`${EIGHT}:`), new Uint8Array(EIGHT)));
          assert.equal(d.pending, 0);
        }
        assert.equal(n, 1);
        ds.push(d);
      }
      return ds;
    });
    assert.ok(growth < limit, `${variant}: retained ${fmt(growth)}, bound ${fmt(limit)}`);
  }
});

test('SYRUP-LIM-3, SYRUP-STREAM-6: R2 no payload is allocated from a declared length at the default limit (12 decoders)', async () => {
  const limit = limitOf('R2');
  const { growth } = await arrayBufferGrowth(() => {
    const ds: SyrupStreamDecoder[] = [];
    for (const type of [':', '"', "'"]) {
      for (let i = 0; i < 4; i++) {
        let n = 0;
        const d = createStreamDecoder(() => {
          n++;
        });
        const t = thrownBy(() => d.push(ascii('268435000' + type)));
        assert.equal(t, NOTHING, describe(t));
        assert.equal(n, 0);
        assert.equal(d.pending, 10);
        ds.push(d);
      }
    }
    return ds;
  });
  assert.ok(growth < limit, `retained ${fmt(growth)}, bound ${fmt(limit)}`);
});

test('SYRUP-LIM-3: R2 variant: length and type byte in separate pushes, and a few payload bytes after (12 decoders)', async () => {
  const limit = limitOf('R2');
  const { growth } = await arrayBufferGrowth(() => {
    const ds: SyrupStreamDecoder[] = [];
    for (const type of [':', '"', "'"]) {
      for (let i = 0; i < 4; i++) {
        const d = createStreamDecoder(() => {});
        d.push(ascii('268435'));
        d.push(ascii('000' + type));
        d.push(ascii('abc'));
        assert.equal(d.pending, 13);
        ds.push(d);
      }
    }
    return ds;
  });
  assert.ok(growth < limit, `retained ${fmt(growth)}, bound ${fmt(limit)}`);
});

test('SYRUP-STREAM-6, SYRUP-STREAM-3: R3 a failed decoder retains no buffer, whatever its pending (20 decoders)', async () => {
  const limit = limitOf('R3');
  const errors: unknown[] = [];
  const { growth, instances } = await arrayBufferGrowth(() => {
    const ds: SyrupStreamDecoder[] = [];
    for (let i = 0; i < 10; i++) {
      let n = 0;
      const d = createStreamDecoder(() => {
        n++;
      });
      const e = thrownBy(() => d.push(concat(ascii(`${EIGHT}:`), new Uint8Array(EIGHT), ascii('x'))));
      assert.ok(e instanceof SyrupError && e.code === 'UNEXPECTED_BYTE' && e.offset === 8388616, describe(e));
      assert.equal(n, 1);
      assert.equal(d.pending, 1);
      errors.push(e);
      ds.push(d);
    }
    for (let i = 0; i < 10; i++) {
      let n = 0;
      const d = createStreamDecoder(() => {
        n++;
      });
      const e = thrownBy(() => d.push(concat(ascii(`[${EIGHT}:`), new Uint8Array(EIGHT), ascii('x'))));
      assert.ok(e instanceof SyrupError && e.code === 'UNEXPECTED_BYTE' && e.offset === 8388617, describe(e));
      assert.equal(n, 0);
      assert.equal(d.pending, 8388618);
      errors.push(e);
      ds.push(d);
    }
    return ds;
  });
  assert.equal(instances.length, 20);
  assert.equal(errors.length, 20);
  assert.ok(growth < limit, `retained ${fmt(growth)} with 20 failed decoders and their errors, bound ${fmt(limit)}`);
});

test('SYRUP-STREAM-6: R3 variant: a failed decoder that had buffered its value over many pushes retains no buffer (10 decoders)', async () => {
  const limit = limitOf('R3');
  const { growth } = await arrayBufferGrowth(() => {
    const ds: SyrupStreamDecoder[] = [];
    for (let i = 0; i < 10; i++) {
      const d = createStreamDecoder(() => {});
      d.push(ascii(`[${EIGHT}:`));
      for (let j = 0; j < 8; j++) d.push(new Uint8Array(EIGHT / 8));
      assert.equal(d.pending, EIGHT + 9);
      const e = thrownBy(() => d.push(ascii('x')));
      assert.ok(e instanceof SyrupError && e.code === 'UNEXPECTED_BYTE' && e.offset === EIGHT + 9, describe(e));
      assert.equal(d.pending, EIGHT + 10);
      // the stored error is rethrown and nothing more is kept
      assert.equal(thrownBy(() => d.push(new Uint8Array(EIGHT))), e);
      ds.push(d);
    }
    return ds;
  });
  assert.ok(growth < limit, `retained ${fmt(growth)}, bound ${fmt(limit)}`);
});

test('TRACE-1: every memory row of table R (R1 to R3) has a test here; R4 to R7 are in scaling.test.ts', () => {
  const ids = ROW_IDS['R'] ?? [];
  assert.deepEqual(ids, ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7']);
  for (const id of ['R1', 'R2', 'R3']) assert.ok('mib' in (R.find((r) => r.id === id)?.limit ?? {}), id);
});
