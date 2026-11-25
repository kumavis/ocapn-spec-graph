// The one CSPRNG access point, and the RandomSource protocol.

import { getRandomValues } from 'node:crypto';
import { CryptoError, copyBytes } from './errors.ts';

export type RandomSource = (length: number) => Uint8Array;

const MAX_RANDOM = 65536;

// req: CRYPTO-RAND-1
export const systemRandom: RandomSource = (length: number): Uint8Array => {
  if (typeof length !== 'number' || !Number.isInteger(length) || length < 0 || length > MAX_RANDOM) {
    throw new RangeError('systemRandom length must be an integer from 0 to 65536');
  }
  const out = new Uint8Array(length + 0); // -0 becomes 0
  if (out.length > 0) getRandomValues(out);
  return out;
};

// req: CRYPTO-RAND-2
export function resolveRandom(random: unknown): (length: number) => unknown {
  if (random === undefined) return systemRandom;
  if (typeof random !== 'function') {
    throw new TypeError('random must be a function or undefined');
  }
  return (length: number): unknown => Reflect.apply(random, undefined, [length]);
}

// req: CRYPTO-RAND-3
export function obtain32(source: (length: number) => unknown): Uint8Array {
  const result: unknown = source(32); // step 1-2: plain call, this === undefined; throws propagate
  if (!(result instanceof Uint8Array) || result.byteLength !== 32) {
    throw new CryptoError('RANDOM_SOURCE', 'RandomSource must return exactly 32 bytes in a Uint8Array');
  }
  return copyBytes(result); // step 4: copy immediately, drop the reference
}
