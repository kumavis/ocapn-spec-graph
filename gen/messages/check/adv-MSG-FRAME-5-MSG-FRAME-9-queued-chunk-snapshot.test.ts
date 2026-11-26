// MSG-FRAME-5, MSG-FRAME-9: push keeps no reference to chunk; mutating it from inside onOp has no
// effect -- also for the push that resumes bytes an onOp exception left behind, where the new chunk
// is examined only after earlier frames are delivered. Kills F24 (queued chunk kept by reference).
import test from 'node:test';
import assert from 'node:assert/strict';

import * as M from '../index.ts';
import type { Op } from '../index.ts';

test('MSG-FRAME-5, MSG-FRAME-9: scribbling the resuming chunk inside onOp does not change it', () => {
  const f1 = M.frame({ type: 'op:abort', reason: 'one' });
  const f2 = M.frame({ type: 'op:abort', reason: 'two' });
  const f3 = M.frame({ type: 'op:abort', reason: 'three' });
  const b = new Uint8Array(f3);
  const log: string[] = [];
  const d = M.createFrameDecoder((op: Op) => {
    log.push(op.type === 'op:abort' ? op.reason : op.type);
    if (log.length === 1) throw new Error('stop');
    if (log.length === 2) b.fill(0x78); // mutate the chunk being pushed, before it is examined
  });
  assert.throws(() => d.push(new Uint8Array([...f1, ...f2])), /stop/);
  d.push(b);
  assert.deepEqual(log, ['one', 'two', 'three']);
  assert.equal(d.pending, 0);
});
