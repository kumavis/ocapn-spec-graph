// PEER-ORD-1, family (c) with Q the peer that owns V: 2000 random interleavings per choice, flushing on.
import { test } from 'node:test';
import { sweepFamily } from './order-sweep.ts';

test('PEER-ORD-1: family (c), Q the peer that owns V, carol returns itself, 2000 interleavings', () => { sweepFamily('c-V-carol', 2000, 50001); });
test('PEER-ORD-1: family (c), Q the peer that owns V, carol returns a presence on Q of bob, 2000 interleavings', () => { sweepFamily('c-V-bob', 2000, 60001); });
