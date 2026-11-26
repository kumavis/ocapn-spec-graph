import { getRandomValues } from 'node:crypto';
import { CryptoError } from './errors.ts';
import { freshCopy } from './bytes.ts';

export type RandomSource = (length: number) => Uint8Array;

const MAX_RANDOM = 65536;

// req: CRYPTO-RAND-1 — the only call of the CSPRNG in this unit (D9).
export const systemRandom: RandomSource = (length: number): Uint8Array => {
  if (typeof length !== 'number' || !Number.isInteger(length) || length < 0 || length > MAX_RANDOM) {
    throw new RangeError(`systemRandom: length must be an integer in 0..${MAX_RANDOM}`);
  }
  const out = new Uint8Array(length === 0 ? 0 : length);
  getRandomValues(out);
  return out;
};

// req: CRYPTO-RAND-2 — undefined means systemRandom; a function is used as given; else TypeError.
export function resolveRandom(random: RandomSource | undefined): RandomSource {
  if (random === undefined) return systemRandom;
  if (typeof random !== 'function') {
    throw new TypeError('random must be a function or undefined');
  }
  return random;
}

// req: CRYPTO-RAND-3 — call once with 32, propagate throws, check kind and length, copy at once.
export function obtain32(random: RandomSource): Uint8Array {
  const result: unknown = random(32);
  if (!(result instanceof Uint8Array) || result.byteLength !== 32) {
    throw new CryptoError('RANDOM_SOURCE', 'RandomSource must return exactly 32 bytes as a Uint8Array');
  }
  return freshCopy(result);
}
