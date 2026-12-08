// PEER-ORD-1, family (c) with Q = C, carol returning itself: 1000 random interleavings, flushing on.
import { test } from 'node:test';
import { sweepFamily } from './order-sweep.ts';

test('PEER-ORD-1: family (c), Q = C, carol returns itself, 1000 interleavings', () => { sweepFamily('c-C-carol', 1000, 70001); });
