// PEER-ORD-1, family (b3): the result reaches V by a handoff. 1000 random interleavings, flushing on.
import { test } from 'node:test';
import { sweepFamily } from './order-sweep.ts';

test('PEER-ORD-1, PEER-RCV-4, PEER-GIVE-2: family (b3), bob returns a presence on B of an object of C, reached by a handoff, 1000 interleavings', () => {
  sweepFamily('b3', 1000, 40001);
});
