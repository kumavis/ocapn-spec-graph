// PEER-ORD-1, family (c) with Q = C and carol returning a presence on C of an object of D (two
// shortenings, two handoffs): 500 of its 1000 random interleavings (seeds from 91001), flushing on.
import { test } from 'node:test';
import { sweepFamily } from './order-sweep.ts';

test('PEER-ORD-1, PEER-RCV-4, PEER-DIAL-1: family (c), Q = C, carol returns a presence on C of an object of D, interleavings 2 of 2', () => {
  sweepFamily('c-C-D', 500, 91001);
});
