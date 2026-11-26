// Helpers for the adv-*.test.ts gap tests: memory measurement (forced GC,
// settle, arrayBuffers growth) and byte notation.
import v8 from 'node:v8';
import vm from 'node:vm';

v8.setFlagsFromString('--expose-gc');
const gcValue: unknown = vm.runInNewContext('gc');
if (typeof gcValue !== 'function') throw new Error('gc is not available');
// narrow: typeof gcValue === 'function' checked above
const gc = gcValue as () => void;

export async function settle(): Promise<void> {
  for (let i = 0; i < 4; i++) {
    gc();
    await new Promise((r) => setImmediate(r));
  }
}

export async function growth(build: () => unknown[]): Promise<number> {
  await settle();
  const before = process.memoryUsage().arrayBuffers;
  const keep = build();
  await settle();
  const after = process.memoryUsage().arrayBuffers;
  void keep.length;
  return after - before;
}

export const ascii = (s: string): Uint8Array => new TextEncoder().encode(s);
export const hex = (h: string): Uint8Array => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
export function concat(...a: Uint8Array[]): Uint8Array {
  const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
  let p = 0;
  for (const x of a) {
    o.set(x, p);
    p += x.length;
  }
  return o;
}
