// PEER-ORD-1, family (c) with Q = C, carol returning a presence on C of bob: 1000 random interleavings, flushing on.
import { test } from 'node:test';
import { sweepFamily } from './order-sweep.ts';

test('PEER-ORD-1: family (c), Q = C, carol returns a presence on C of bob, 1000 interleavings', () => { sweepFamily('c-C-bob', 1000, 80001); });
