// Mutation fuzz of URIs and Syrup values (fixed seeds). The oracle is the
// reference model in ref.ts: since the spec fixes the check order, the
// implementation must report the same code, or the same value, for every input.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, encode, record, struct, symbol, type SyrupStructEntry, type SyrupValue } from '../../syrup/index.ts';
import {
  formatUri,
  locatorFromSyrup,
  locatorToSyrup,
  parseUri,
  peerFromSyrup,
  sturdyRefFromSyrup,
  type Locator,
  type PeerLocator,
} from '../index.ts';
import { assertLocatorShape, describe, implRun, randomLocator, Rng, sameOutcome, toHex } from './helpers.ts';
import {
  normLocator,
  refEncode,
  refFormat,
  refLocatorFromSyrup,
  refParse,
  refPeerFromSyrup,
  refSturdyRefFromSyrup,
  run,
  type Outcome,
} from './ref.ts';
import { M, N, U } from './vectors.ts';

// ---------- URI mutation fuzz ----------

const URI_TOKENS: readonly string[] = [
  '%', '%FF', '%ff', '%C3', '%C3%B6', '%2E', '%2e', '%2', '%zz', '%G0', '%00', '%25', '%2B', '%20', '%EF%BB%BF', '%ED%A0%80',
  '%F4%90%80%80', '%C0%AF', '/s/', '/S/', '/', '//', '?', '&', '&&', '=', '==', '#', '+', '.', '..', 'ocapn://', 'OCAPN://',
  'a', 'A', 's', 'S', 'tcp', 'TCP', 'é', '\uD800', '\uDC00', '\u{1F600}', ' ', '\t', ':', '@', '[', ']', '\\', '!', '$', "'",
  '(', ')', '*', ',', ';', '~', '-', '_', '?a=b', '&k=v', '=v', '0', '9', 'f', 'F', 'x'.repeat(70), '%41'.repeat(30),
];

function mutateUri(r: Rng, u: string): string {
  let s = u;
  const steps = r.range(1, 3);
  for (let k = 0; k < steps; k++) {
    const i = r.int(s.length + 1);
    switch (r.int(7)) {
      case 0:
        s = s.slice(0, i) + r.pick(URI_TOKENS) + s.slice(i + 1);
        break;
      case 1:
      case 2:
        s = s.slice(0, i) + r.pick(URI_TOKENS) + s.slice(i);
        break;
      case 3:
        s = s.slice(0, i) + s.slice(i + r.range(1, 3));
        break;
      case 4: {
        const j = r.int(s.length + 1);
        s = s.slice(0, Math.min(i, j)) + s.slice(Math.min(i, j), Math.max(i, j)).repeat(2) + s.slice(Math.max(i, j));
        break;
      }
      case 5:
        s = s.slice(0, i);
        break;
      default: {
        const j = r.int(s.length);
        if (j >= 0 && i < s.length) {
          const a = s[i]!;
          const b = s[j]!;
          s = s.slice(0, i) + b + s.slice(i + 1);
          s = s.slice(0, j) + a + s.slice(j + 1);
        }
      }
    }
  }
  return s;
}

interface UriCase {
  readonly input: string;
  readonly impl: Outcome<Locator> | { readonly ok: false; readonly code: 'THREW'; readonly what: string };
  readonly ref: Outcome<Locator>;
}

let uriCases: UriCase[] | undefined;

function getUriCases(): UriCase[] {
  if (uriCases !== undefined) return uriCases;
  const r = new Rng(101);
  const seeds: string[] = [...U.map((x) => x.uri), ...N.map((x) => x.input), ...M.map((x) => x.input)];
  for (let i = 0; i < 150; i++) seeds.push(refFormat(randomLocator(r)));
  const out: UriCase[] = [];
  for (let i = 0; i < 6000; i++) {
    const input = mutateUri(r, r.pick(seeds));
    let impl: UriCase['impl'];
    try {
      impl = implRun(() => parseUri(input));
    } catch (e) {
      impl = { ok: false, code: 'THREW', what: describe(e) };
    }
    out.push({ input, impl, ref: refParse(input) });
  }
  uriCases = out;
  return out;
}

test('LOC-ERR-3: URI mutation fuzz: parseUri throws only LocatorError', () => {
  const bad = getUriCases().filter((c) => !c.impl.ok && c.impl.code === 'THREW');
  assert.deepStrictEqual(
    bad.slice(0, 10).map((c) => `${JSON.stringify(c.input.slice(0, 120))}: ${'what' in c.impl ? c.impl.what : ''}`),
    [],
  );
});

test('LOC-URIP-14, LOC-URIP-15: URI mutation fuzz agrees with the reference parser (same code or same value)', () => {
  const cases = getUriCases();
  const problems: string[] = [];
  let accepted = 0;
  for (const c of cases) {
    if (!c.impl.ok && c.impl.code === 'THREW') continue;
    if (c.ref.ok) accepted++;
    const impl: Outcome<Locator> = c.impl.ok ? c.impl : { ok: false, code: c.impl.code };
    const p = sameOutcome(impl, c.ref, JSON.stringify(c.input.slice(0, 160)));
    if (p !== undefined) problems.push(p);
  }
  assert.ok(accepted > 300, `enough accepted inputs (${accepted})`);
  assert.deepStrictEqual(problems.slice(0, 15), []);
});

test('LOC-RT-4, LOC-TYPE-1, LOC-TYPE-2: every accepted fuzzed URI has a fixed-point canonical form', () => {
  for (const c of getUriCases()) {
    if (!c.impl.ok) continue;
    assertLocatorShape(c.impl.value);
    const canon = formatUri(c.impl.value);
    assert.deepStrictEqual(parseUri(canon), c.impl.value, c.input);
    assert.equal(formatUri(parseUri(canon)), canon);
  }
});

// ---------- Syrup value mutation fuzz ----------

function syrupOf(x: Locator): SyrupValue {
  const peer = (p: PeerLocator): SyrupValue =>
    record(symbol('ocapn-peer'), [symbol(p.transport), p.designator, p.hints === false ? false : struct(p.hints.map((e): SyrupStructEntry => [e[0], e[1]]))]);
  if (x.kind === 'peer') return peer(x);
  return record(symbol('ocapn-sturdyref'), [peer(x.peer), Uint8Array.from(x.swissNum)]);
}

const LABELS = ['ocapn-peer', 'ocapn-sturdyref', 'ocapn-peer ', 'OCAPN-PEER', 'my-location', '', 'tcp', 'a.b', 'TCP', 'tcp-testing-only'];

function randomSyrup(r: Rng, depth: number): SyrupValue {
  const k = r.int(depth > 0 ? 13 : 9);
  switch (k) {
    case 0: return r.chance(0.5);
    case 1: return BigInt(r.range(-3, 40));
    case 2: return r.pick([0, 1.5, -0, Number.NaN]);
    case 3: return r.pick(['', 'd', 'tcp', 'ocapn://d.tcp', 'k', 'v', '\uD800', 'a'.repeat(1100), 'ö', 'host']);
    case 4: return r.pick([new Uint8Array(0), Uint8Array.from([1]), new Uint8Array(1025), Uint8Array.from([0x6d, 0x79])]);
    case 5:
    case 6: return symbol(r.pick(LABELS));
    case 7: return false;
    case 8: return struct([]);
    case 9: return Array.from({ length: r.int(3) }, () => randomSyrup(r, depth - 1));
    case 10: return struct(Array.from({ length: r.int(3) }, (): SyrupStructEntry => [randomSyrup(r, depth - 1), randomSyrup(r, depth - 1)]));
    case 11: return record(symbol(r.pick(LABELS)), Array.from({ length: r.int(4) }, () => randomSyrup(r, depth - 1)));
    default: return record(randomSyrup(r, depth - 1), Array.from({ length: r.int(3) }, () => randomSyrup(r, depth - 1)));
  }
}

function mutateSyrup(r: Rng, v: SyrupValue, depth = 0): SyrupValue {
  if (typeof v !== 'object' || v instanceof Uint8Array || Array.isArray(v) || r.chance(0.08)) return r.chance(0.5) ? randomSyrup(r, 2) : v;
  if (!('kind' in v)) return v;
  if (v.kind === 'record') {
    const fields = [...v.fields];
    let label = v.label;
    switch (r.int(7)) {
      case 0: label = r.chance(0.5) ? symbol(r.pick(LABELS)) : r.pick(LABELS); break;
      case 1: if (fields.length > 0) fields.splice(r.int(fields.length), 1); break;
      case 2: fields.splice(r.int(fields.length + 1), 0, randomSyrup(r, 1)); break;
      case 3: if (fields.length > 0) fields[r.int(fields.length)] = randomSyrup(r, 2); break;
      case 4: if (fields.length > 1) { const a = fields[0]!; fields[0] = fields[1]!; fields[1] = a; } break;
      default: if (fields.length > 0 && depth < 3) { const i = r.int(fields.length); fields[i] = mutateSyrup(r, fields[i]!, depth + 1); }
    }
    return record(label, fields);
  }
  if (v.kind === 'struct') {
    const entries: SyrupStructEntry[] = [...v.entries];
    switch (r.int(6)) {
      case 0: entries.push([r.pick(['k', '', 'host', '\uD800', 'k'.repeat(65)]), r.pick(['v', '', '\uDC00', 'v'.repeat(1025)])]); break;
      case 1: if (entries.length > 0) entries.push([entries[r.int(entries.length)]![0], 'dup']); break;
      case 2: entries.push([randomSyrup(r, 1), randomSyrup(r, 1)]); break;
      case 3: for (let i = 0; i < 33; i++) entries.push(['n' + i, 'v']); break;
      case 4: if (entries.length > 0) entries.splice(r.int(entries.length), 1); break;
      default: if (entries.length > 0) { const i = r.int(entries.length); entries[i] = [entries[i]![0], randomSyrup(r, 1)]; }
    }
    return struct(r.shuffle(entries));
  }
  return v;
}

type FromName = 'peer' | 'sturdyRef' | 'locator';

function implFrom(name: FromName, v: SyrupValue): Locator {
  if (name === 'peer') return peerFromSyrup(v);
  if (name === 'sturdyRef') return sturdyRefFromSyrup(v);
  return locatorFromSyrup(v);
}

function refFrom(name: FromName, v: SyrupValue): Outcome<Locator> {
  if (name === 'peer') return run(() => refPeerFromSyrup(v));
  if (name === 'sturdyRef') return run(() => refSturdyRefFromSyrup(v));
  return run(() => refLocatorFromSyrup(v));
}

interface SyrupCase {
  readonly label: string;
  readonly impl: Outcome<Locator> | { readonly ok: false; readonly code: 'THREW'; readonly what: string };
  readonly ref: Outcome<Locator>;
}

let syrupCases: SyrupCase[] | undefined;

function getSyrupCases(): SyrupCase[] {
  if (syrupCases !== undefined) return syrupCases;
  const r = new Rng(202);
  const out: SyrupCase[] = [];
  for (let i = 0; i < 3000; i++) {
    const x = randomLocator(r);
    const v = mutateSyrup(r, syrupOf(x));
    for (const name of ['peer', 'sturdyRef', 'locator'] as const) {
      let impl: SyrupCase['impl'];
      try {
        impl = implRun(() => implFrom(name, v));
      } catch (e) {
        impl = { ok: false, code: 'THREW', what: describe(e) };
      }
      out.push({ label: `${name}FromSyrup #${i}`, impl, ref: refFrom(name, v) });
    }
  }
  syrupCases = out;
  return out;
}

test('LOC-ERR-3: Syrup value mutation fuzz: fromSyrup functions throw only LocatorError', () => {
  const bad = getSyrupCases().filter((c) => !c.impl.ok && c.impl.code === 'THREW');
  assert.deepStrictEqual(bad.slice(0, 10).map((c) => `${c.label}: ${'what' in c.impl ? c.impl.what : ''}`), []);
});

test('LOC-SYR-4, LOC-SYR-6, LOC-SYR-7: Syrup value mutation fuzz agrees with the reference (same code or same value)', () => {
  const problems: string[] = [];
  let accepted = 0;
  let rejected = 0;
  for (const c of getSyrupCases()) {
    if (!c.impl.ok && c.impl.code === 'THREW') continue;
    if (c.ref.ok) accepted++;
    else rejected++;
    const impl: Outcome<Locator> = c.impl.ok ? c.impl : { ok: false, code: c.impl.code };
    const p = sameOutcome(impl, c.ref, c.label);
    if (p !== undefined) problems.push(p);
    if (c.impl.ok) assertLocatorShape(c.impl.value);
  }
  assert.ok(accepted > 300 && rejected > 3000, `coverage: ${accepted} accepted, ${rejected} rejected`);
  assert.deepStrictEqual(problems.slice(0, 15), []);
});

// ---------- Syrup byte mutation fuzz ----------

test('LOC-RT-2, LOC-ERR-3, LOC-SYR-7: byte mutation fuzz: decodable inputs give the reference outcome and re-encode identically', () => {
  const r = new Rng(303);
  const problems: string[] = [];
  let decoded = 0;
  let accepted = 0;
  for (let i = 0; i < 8000; i++) {
    const x = randomLocator(r);
    const b = Array.from(refEncode(normLocator(x)));
    const steps = r.range(1, 3);
    for (let k = 0; k < steps; k++) {
      const j = r.int(b.length);
      const op = r.int(4);
      if (op === 0) b[j] = r.int(256);
      else if (op === 1) b[j] = r.pick([0x22, 0x27, 0x3a, 0x66, 0x74, 0x7b, 0x7d, 0x3c, 0x3e, 0x30, 0x31, 0x39, 0x5b, 0x5d, 0x2b]);
      else if (op === 2) b.splice(j, 1);
      else b.splice(j, 0, r.int(256));
    }
    const bytes = Uint8Array.from(b);
    let v: SyrupValue;
    try {
      v = decode(bytes);
    } catch {
      continue;
    }
    decoded++;
    for (const name of ['peer', 'sturdyRef', 'locator'] as const) {
      let got: Outcome<Locator>;
      try {
        got = implRun(() => implFrom(name, v));
      } catch (e) {
        problems.push(`${name} #${i}: non-LocatorError ${describe(e)}`);
        continue;
      }
      const p = sameOutcome(got, refFrom(name, v), `${name} #${i} ${toHex(bytes).slice(0, 80)}`);
      if (p !== undefined) problems.push(p);
      if (got.ok) {
        if (name === 'locator') accepted++;
        const re = toHex(encode(locatorToSyrup(got.value)));
        if (re !== toHex(bytes)) problems.push(`${name} #${i}: re-encoding differs`);
      }
    }
  }
  assert.ok(decoded > 500 && accepted > 100, `coverage: ${decoded} decoded, ${accepted} accepted`);
  assert.deepStrictEqual(problems.slice(0, 15), []);
});
