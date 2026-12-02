// The ts target's comparison runner: runs the cases (and the bench) of a unit's check/compare.ts
// against one generation, in a process of its own (`node compare-runner.ts --runner ...`), and
// writes canonical outcomes. The canonical serialisation lives here, in one place.

import * as fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cmp } from '../specgraph.ts';

export const SELF = fileURLToPath(import.meta.url);

// ---------------------------------------------------------------------------
// Canonical serialisation of outcomes

const get = (o: unknown, k: PropertyKey): unknown => (o !== null && (typeof o === 'object' || typeof o === 'function') ? Reflect.get(o, k) : undefined);

function* iterate(x: unknown): Generator<unknown> {
  const f = get(x, Symbol.iterator);
  if (typeof f !== 'function') throw new TypeError('not iterable');
  const it: unknown = Reflect.apply(f, x, []);
  const next = get(it, 'next');
  if (typeof next !== 'function') throw new TypeError('not an iterator');
  for (;;) {
    const r: unknown = Reflect.apply(next, it, []);
    if (get(r, 'done') === true) return;
    yield get(r, 'value');
  }
}

function ctorName(v: unknown): string {
  if (v === null) return 'null';
  if (v === undefined) return 'undefined';
  const n = get(get(Object(v), 'constructor'), 'name');
  return typeof n === 'string' && n !== '' ? n : 'Object';
}

const hex = (bytes: Uint8Array): string => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('hex');

/**
 * A JSON value that two outcomes share exactly when they are the same for the comparison:
 * primitives as themselves except `undefined`, `-0`, `NaN`, ±Infinity and bigints, which are
 * tagged; a symbol by its registry key (`Symbol.keyFor`) or else its description; typed
 * arrays, DataViews and ArrayBuffers by their bytes (and type); arrays element by element;
 * plain objects by sorted keys (a key starting with `$` gets one more `$`, so it never looks
 * like a tag); Maps and Sets by their entries in order; errors by constructor name and
 * `code`; anything else by a tagged description (constructor name and own enumerable fields).
 */
export function canonical(v: unknown, seen: unknown[] = []): unknown {
  switch (typeof v) {
    case 'undefined':
      return { $undefined: true };
    case 'boolean':
    case 'string':
      return v;
    case 'number':
      if (Number.isNaN(v)) return { $number: 'NaN' };
      if (Object.is(v, -0)) return { $number: '-0' };
      if (!Number.isFinite(v)) return { $number: v > 0 ? 'Infinity' : '-Infinity' };
      return v;
    case 'bigint':
      return { $bigint: v.toString() };
    case 'symbol': {
      const key = Symbol.keyFor(v);
      return key !== undefined ? { $symbol: key, registered: true } : { $symbol: v.description ?? null, registered: false };
    }
    case 'function':
      return { $function: v.name };
    default:
      break;
  }
  if (typeof v !== 'object' || v === null) return null;
  const obj: object = v;
  if (seen.includes(v)) return { $cycle: true };
  const inner = [...seen, v];
  try {
    if (ArrayBuffer.isView(v)) return { $bytes: hex(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)), type: ctorName(v) };
    if (v instanceof ArrayBuffer || v instanceof SharedArrayBuffer) return { $bytes: hex(new Uint8Array(v)), type: ctorName(v) };
    if (Array.isArray(v)) return Array.from({ length: v.length }, (_, i) => canonical(get(v, i), inner));
    const proto: unknown = Object.getPrototypeOf(v);
    const fields = (): Record<string, unknown> => {
      const o: Record<string, unknown> = {};
      for (const k of Object.keys(obj).sort(cmp)) o[k.startsWith('$') ? `$${k}` : k] = canonical(get(obj, k), inner);
      return o;
    };
    if (proto === Object.prototype || proto === null) return fields();
    if (v instanceof Map) return { $map: [...v].map(([k, x]) => [canonical(k, inner), canonical(x, inner)]) };
    if (v instanceof Set) return { $set: [...v].map((x) => canonical(x, inner)) };
    if (v instanceof Error) return { $error: ctorName(v), code: 'code' in v ? canonical(get(v, 'code'), inner) : null };
    return { $instance: ctorName(v), fields: fields() };
  } catch (e) {
    return { $unserialisable: e instanceof Error ? `${ctorName(e)}: ${e.message}` : String(e) };
  }
}

/** The outcome of a case that threw: the thrown value's constructor name and its `code`. */
export function thrownOutcome(e: unknown): { throws: string; code: unknown } {
  let code: unknown = null;
  try {
    if (e !== null && typeof e === 'object' && 'code' in e) code = canonical(get(e, 'code'));
  } catch {
    code = { $unserialisable: true };
  }
  return { throws: ctorName(e), code };
}

/** Run one case: `{ returns: <canonical> }` or the thrown outcome; a returned promise is awaited. */
export async function caseOutcome(run: () => unknown): Promise<unknown> {
  try {
    let r = run();
    if (r instanceof Promise) r = await r;
    return { returns: canonical(r) };
  } catch (e) {
    return thrownOutcome(e);
  }
}

// ---------------------------------------------------------------------------
// The runner process: node compare.ts --runner <cases|bench> <compare.ts> <index.ts> <seed> <count> <out.json>

interface CaseResult {
  name: string;
  ids: string[];
  out: unknown;
}

interface BenchResult {
  name: string;
  sizes: number[];
  /** CPU time per size in microseconds, min of 5 runs after a warm-up; null where the run threw. */
  cpuUs: (number | null)[];
}

async function runner(argv: string[]): Promise<void> {
  const [mode, cmpFile, indexFile, seedS, countS, outFile] = argv;
  if (outFile === undefined || cmpFile === undefined || indexFile === undefined) throw new Error('usage: compare.ts --runner <cases|bench> <compare.ts> <index.ts> <seed> <count> <out.json>');
  const write = (v: unknown): void => fs.writeFileSync(outFile, JSON.stringify(v));
  try {
    const mod: unknown = await import(pathToFileURL(cmpFile).href);
    const unit: unknown = await import(pathToFileURL(indexFile).href);
    if (mode === 'cases') {
      const cases = get(mod, 'cases');
      if (typeof cases !== 'function') throw new Error('check/compare.ts does not export cases(seed, count)');
      const out: CaseResult[] = [];
      for (const c of iterate(Reflect.apply(cases, mod, [Number(seedS), Number(countS)]))) {
        const name = get(c, 'name');
        const ids = get(c, 'ids');
        const run = get(c, 'run');
        if (typeof name !== 'string' || typeof run !== 'function') throw new Error(`case ${out.length + 1} has no name or no run(unit)`);
        const idList = [...iterate(ids)].map(String);
        out.push({ name, ids: idList, out: await caseOutcome(() => Reflect.apply(run, c, [unit])) });
      }
      write({ cases: out });
    } else {
      const bench = get(mod, 'bench');
      if (typeof bench !== 'function') {
        write({ bench: null });
        return;
      }
      const out: BenchResult[] = [];
      for (const b of iterate(Reflect.apply(bench, mod, []))) {
        const name = String(get(b, 'name'));
        const run = get(b, 'run');
        const sizes = [...iterate(get(b, 'sizes'))].map(Number);
        if (typeof run !== 'function') throw new Error(`bench '${name}' has no run(unit, n)`);
        const cpuUs: (number | null)[] = [];
        for (const n of sizes) {
          try {
            Reflect.apply(run, b, [unit, n]);
            let min = Infinity;
            for (let i = 0; i < 5; i++) {
              const t0 = process.cpuUsage();
              Reflect.apply(run, b, [unit, n]);
              const d = process.cpuUsage(t0);
              min = Math.min(min, d.user + d.system);
            }
            cpuUs.push(min);
          } catch {
            cpuUs.push(null);
          }
        }
        out.push({ name, sizes, cpuUs });
      }
      write({ bench: out });
    }
  } catch (e) {
    write({ error: e instanceof Error ? `${ctorName(e)}: ${e.message}` : String(e) });
    process.exitCode = 3;
  }
}


const invoked = process.argv[1];
if (invoked !== undefined && process.argv[2] === '--runner' && fs.existsSync(invoked) && fs.realpathSync(invoked) === fs.realpathSync(SELF)) {
  void runner(process.argv.slice(3));
}
