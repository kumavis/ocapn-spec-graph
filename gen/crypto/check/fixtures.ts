// Shared fixtures for the crypto checks (spec/nodes/crypto.md vectors notation).
import { keyPairFromSeed, type KeyPair } from '../index.ts';
import { symbol, struct, record, type SyrupValue } from '../../syrup/index.ts';
import { hex, Prng } from './util.ts';
import { rRow, iRow } from './vectors.ts';

export interface Recorded {
  readonly self: unknown;
  readonly args: readonly unknown[];
}

/** `fixed(h)`: a RandomSource that records its calls and returns a fresh `hex(h)`. */
export function fixed(h: string): {
  readonly fn: (this: unknown, ...args: unknown[]) => Uint8Array;
  readonly calls: Recorded[];
  readonly returned: Uint8Array[];
} {
  const calls: Recorded[] = [];
  const returned: Uint8Array[] = [];
  const fn = function (this: unknown, ...args: unknown[]): Uint8Array {
    calls.push({ self: this, args });
    const r = hex(h);
    returned.push(r);
    return r;
  };
  return { fn, calls, returned };
}

/** A recording source returning arbitrary values. */
export function recording(make: () => unknown): {
  readonly fn: (this: unknown, ...args: unknown[]) => unknown;
  readonly calls: Recorded[];
} {
  const calls: Recorded[] = [];
  const fn = function (this: unknown, ...args: unknown[]): unknown {
    calls.push({ self: this, args });
    return make();
  };
  return { fn, calls };
}

export function kpR(id: string): KeyPair {
  return keyPairFromSeed(hex(rRow(id).seed));
}

/** `loc` of table SV. */
export function loc(): SyrupValue {
  return record(symbol('ocapn-peer'), [
    symbol('tcp-testing-only'),
    'a1b2c3',
    struct([
      ['port', '4000'],
      ['host', '127.0.0.1'],
    ]),
  ]);
}

export function svValues(): Readonly<Record<string, SyrupValue>> {
  return {
    SV1: 'hello',
    SV2: [1n, 2n, 3n],
    SV3: record(symbol('my-location'), [loc()]),
    SV4: struct([
      [symbol('b'), true],
      [symbol('a'), hex('00ff')],
    ]),
    SV5: struct([
      [symbol('a'), hex('00ff')],
      [symbol('b'), true],
    ]),
    SV6: record(symbol('desc:handoff-give'), [
      hex(rRow('R2').publicKey),
      loc(),
      hex('11'.repeat(32)),
      hex(iRow('I1').publicId),
      hex('22'.repeat(32)),
    ]),
    SV7: hex(''),
  };
}

/** A random encodable Syrup value (ASCII strings, unique struct keys). */
export function randomValue(rng: Prng, depth = 3): SyrupValue {
  const leaf = depth <= 0;
  switch (rng.int(leaf ? 6 : 9)) {
    case 0:
      return rng.int(2) === 0;
    case 1:
      return BigInt(rng.u32()) * (rng.int(2) === 0 ? 1n : -1n) * (rng.int(3) === 0 ? 2n ** 70n : 1n);
    case 2:
      return rng.u32() / 7;
    case 3: {
      let s = '';
      const n = rng.int(12);
      for (let i = 0; i < n; i++) s += String.fromCharCode(32 + rng.int(95));
      return s;
    }
    case 4:
      return rng.bytes(rng.int(40));
    case 5:
      return symbol('sym-' + rng.int(1000).toString());
    case 6: {
      const n = rng.int(5);
      const out: SyrupValue[] = [];
      for (let i = 0; i < n; i++) out.push(randomValue(rng, depth - 1));
      return out;
    }
    case 7: {
      const n = rng.int(5);
      const entries: (readonly [SyrupValue, SyrupValue])[] = [];
      for (let i = 0; i < n; i++) entries.push([`k${i}-${rng.int(100)}`, randomValue(rng, depth - 1)]);
      return struct(entries);
    }
    default: {
      const n = rng.int(4);
      const fields: SyrupValue[] = [];
      for (let i = 0; i < n; i++) fields.push(randomValue(rng, depth - 1));
      return record(symbol('rec-' + rng.int(10).toString()), fields);
    }
  }
}
