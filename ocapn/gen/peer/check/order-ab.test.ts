// PEER-ORD-1, families (a), (b1) and (b2): 2000 random interleavings each, flushing on.
import { test } from 'node:test';
import { sweepFamily } from './order-sweep.ts';

test('PEER-ORD-1, PEER-TURN-1: family (a), r an object of V, 2000 interleavings', () => { sweepFamily('a-local', 2000, 1); });
test('PEER-ORD-1: family (a), r a presence on V of an object of B, 2000 interleavings', () => { sweepFamily('a-remote', 2000, 10001); });
test('PEER-ORD-1: family (b1), bob returns another object of B, 2000 interleavings', () => { sweepFamily('b1', 2000, 20001); });
test('PEER-ORD-1, PEER-CONN-6: family (b2), bob returns a presence on B of an object of V, 2000 interleavings', () => { sweepFamily('b2', 2000, 30001); });
