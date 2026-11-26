// Extracts the vector tables of spec/nodes/syrup.md into vectors.data.ts.
//
//   node gen/syrup/check/extract-vectors.ts
//
// Run by hand after a spec revision; the output is committed and the tests
// never read the spec at runtime. Cells that are TS expressions in the node's
// notation are emitted verbatim; cells written in prose get an explicit
// translation in OVERRIDES below, keyed by row id. Every row of every table
// must be emitted, or this script fails.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname;
const specPath = path.resolve(here, '../../../spec/nodes/syrup.md');
const outPath = path.resolve(here, 'vectors.data.ts');
const md = readFileSync(specPath, 'utf8');
const lines = md.split('\n');

// ---------------------------------------------------------------------------
// Markdown helpers

function sectionLines(heading: string): string[] {
  const start = lines.findIndex((l) => l.startsWith(heading));
  if (start < 0) throw new Error(`missing heading ${heading}`);
  let end = start + 1;
  while (end < lines.length && !/^#{2,3} /.test(lines[end] ?? '')) end++;
  return lines.slice(start + 1, end);
}

/** Splits a table row into cells; `|` inside code spans does not split. */
function cells(row: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inCode = false;
  const body = row.trim().replace(/^\|/, '').replace(/\|$/, '');
  for (const ch of body) {
    if (ch === '`') inCode = !inCode;
    if (ch === '|' && !inCode) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function tableRows(heading: string): string[][] {
  const rows: string[][] = [];
  for (const l of sectionLines(heading)) {
    if (!l.startsWith('|')) continue;
    const c = cells(l);
    if (c[0] === '#' || /^-+$/.test(c[0] ?? '')) continue;
    rows.push(c);
  }
  return rows;
}

/** The code spans of a cell, in order. */
function spans(cell: string): string[] {
  const out: string[] = [];
  const re = /`([^`]*)`/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cell)) !== null) out.push(m[1] ?? '');
  return out;
}

/** Removes balanced parentheticals that lie outside code spans. */
function stripParens(cell: string): string {
  let out = '';
  let depth = 0;
  let inCode = false;
  for (const ch of cell) {
    if (ch === '`' && depth === 0) inCode = !inCode;
    if (!inCode && ch === '(') {
      depth++;
      continue;
    }
    if (!inCode && ch === ')' && depth > 0) {
      depth--;
      continue;
    }
    if (depth === 0) out += ch;
  }
  return out;
}

/** Splits on top-level commas (outside brackets, quotes and code spans). */
function splitTop(s: string, sep = ','): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i] ?? '';
    if (quote !== null) {
      cur += ch;
      if (ch === '\\') {
        cur += s[i + 1] ?? '';
        i++;
      } else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      cur += ch;
      continue;
    }
    if ('([{'.includes(ch)) depth++;
    if (')]}'.includes(ch)) depth--;
    if (ch === sep && depth === 0) {
      out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim() !== '') out.push(cur.trim());
  return out;
}

/** Escapes non-ASCII characters (all of which lie inside string literals). */
function js(code: string): string {
  let out = '';
  for (const ch of code) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp <= 0x7e) out += ch;
    else for (let i = 0; i < ch.length; i++) out += `\\u${ch.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')}`;
  }
  return out;
}

const q = (s: string): string => JSON.stringify(s);
const isHex = (s: string): boolean => /^([0-9a-f]{2})*$/.test(s);
const hexCode = (cell: string): string => {
  const sp = spans(stripParens(cell));
  if (sp.length !== 1) throw new Error(`bytes cell: ${cell}`);
  const s = sp[0] ?? '';
  return isHex(s) ? q(s) : js(s);
};

function codeBlockAfter(marker: string, prefix: string): string {
  const i = lines.findIndex((l) => l.startsWith(marker));
  if (i < 0) throw new Error(`missing ${marker}`);
  let j = i;
  while (!(lines[j] ?? '').startsWith('```')) j++;
  j++;
  const body: string[] = [];
  while (!(lines[j] ?? '').startsWith('```')) body.push(lines[j++] ?? '');
  const text = body.join('\n');
  if (prefix === 'hex:') {
    const m = /hex: ([0-9a-f]+)/.exec(text) ?? /^([0-9a-f]+)$/m.exec(text);
    if (!m) throw new Error(`no hex in block after ${marker}`);
    return m[1] ?? '';
  }
  const v = text.indexOf('value:');
  if (v < 0) throw new Error('no value in block');
  return text.slice(v + 'value:'.length).trim();
}

// ---------------------------------------------------------------------------
// Output

const out: string[] = [];
const emit = (s: string): void => {
  out.push(s);
};
const seen = new Map<string, string[]>();
const used = new Set<string>();
const note = (table: string, id: string): void => {
  const l = seen.get(table) ?? [];
  if (l.includes(id)) throw new Error(`duplicate row ${id}`);
  l.push(id);
  seen.set(table, l);
};
function override(id: string): string | undefined {
  const o = OVERRIDES[id];
  if (o !== undefined) used.add(id);
  return o;
}

const ERROR_CODES = [
  'UNEXPECTED_BYTE', 'UNSUPPORTED_TYPE', 'TRUNCATED', 'TRAILING_BYTES', 'LEADING_ZERO', 'NEGATIVE_ZERO',
  'NON_CANONICAL_NAN', 'INVALID_UTF8', 'UNSORTED_KEYS', 'STRUCT_MISSING_VALUE', 'RECORD_MISSING_LABEL',
  'LIMIT_DIGITS', 'INVALID_VALUE', 'LONE_SURROGATE', 'DUPLICATE_KEY', 'LIMIT_DEPTH', 'LIMIT_SIZE',
];
const code = (s: string): string => {
  if (!ERROR_CODES.includes(s)) throw new Error(`unknown code ${s}`);
  return q(s);
};

// ---------------------------------------------------------------------------
// Overrides: prose cells, translated by hand. Each is the TS source of the
// row object (or, for E/O/S/H, of the row's `cases`/fields) exactly as it is
// emitted.

const OVERRIDES: Record<string, string> = {
  // V
  V51: `{ id: 'V51', hex: '5b'.repeat(128) + '5d'.repeat(128), value: (): SyrupValue => nestLists(128), note: '128 nested empty lists (succeeds at default maxDepth)' }`,
  // E
  E2: `[{ label: "V42's struct with its entries reversed", value: (): unknown => reversedStruct(vValue('V42')), options: undefined, expect: { hex: vHex('V42') } }]`,
  E7: `[{ label: 'struct([[-0, 1n], [0, 2n]])', value: (): unknown => struct([[-0, 1n], [0, 2n]]), options: undefined, expect: { hex: vHex('V44') } }]`,
  E23: `[{ label: 'a = []; a.push(a)', value: (): unknown => { const a: SyrupValue[] = []; a.push(a); return a; }, options: undefined, expect: { code: 'LIMIT_DEPTH' } }]`,
  E24: `[{ label: '1000 nested empty lists, maxDepth 1000', value: (): unknown => nestLists(1000), options: { maxDepth: 1000 }, expect: { hex: '5b'.repeat(1000) + '5d'.repeat(1000) } }]`,
  E46: `[{ label: 's.entries.push([s, 1n], [1n])', value: (): unknown => { const entries: unknown[] = []; const s = { kind: 'struct', entries }; entries.push([s, 1n], [1n]); return s; }, options: undefined, expect: { code: 'INVALID_VALUE' } }]`,
  E47: `[{ label: 'c = ["\\\\uD800"]; c.push(c)', value: (): unknown => { const c: SyrupValue[] = ['\\uD800']; c.push(c); return c; }, options: undefined, expect: { code: 'LONE_SURROGATE' } }]`,
  E48: `[
      { label: 'l = [l], maxDepth 1000', value: (): unknown => { const l: SyrupValue[] = []; l.push(l); return l; }, options: { maxDepth: 1000 }, expect: { code: 'LIMIT_DEPTH' } },
      { label: 'l = [l], maxOutputBytes 10', value: (): unknown => { const l: SyrupValue[] = []; l.push(l); return l; }, options: { maxOutputBytes: 10 }, expect: { code: 'LIMIT_SIZE' } },
    ]`,
  E74: `[{ label: 'v = [v, v] 60 times, maxOutputBytes 2^20', value: (): unknown => doubling(60), options: { maxOutputBytes: 2 ** 20 }, expect: { code: 'LIMIT_SIZE' } }]`,
  E75: `[
      { label: 'w = [w, w] 10 times, maxOutputBytes 3070', value: (): unknown => doubling(10), options: { maxOutputBytes: 3070 }, expect: { hex: doublingHex(10) } },
      { label: 'w = [w, w] 10 times, maxOutputBytes 3069', value: (): unknown => doubling(10), options: { maxOutputBytes: 3069 }, expect: { code: 'LIMIT_SIZE' } },
    ]`,
  E78: `[{ label: 'new Uint8Array(268435446)', value: (): unknown => new Uint8Array(268435446), options: undefined, expect: { prefixHex: '3236383433353434363a', zeros: 268435446 } }]`,
  // M
  M48: `{ id: 'M48', hex: ZOO_WITH_SETS_HEX, note: '290 bytes, upstream zoo with sets', options: undefined, code: 'UNSUPPORTED_TYPE', offset: 44, T: 44, tNote: '' }`,
  // S
  S2: `{ id: 'S2', options: undefined, chunks: (): unknown[] => [...hex(vHex('V53'))].map((b) => Uint8Array.of(b)), delivered: (): SyrupValue[][] => [...Array.from({ length: 197 }, (): SyrupValue[] => []), [vValue('V53')]], outcomes: Array.from({ length: 198 }, (): Outcome => ({ kind: 'return' })), pending: [...Array.from({ length: 197 }, (_, i) => i + 1), 0], special: false }`,
  S10: `{ id: 'S10', options: undefined, chunks: (): unknown[] => [ascii('1'), '+', ascii('+')], delivered: (): SyrupValue[][] => [[], [], [1n]], outcomes: [{ kind: 'return' }, { kind: 'type' }, { kind: 'return' }], pending: [1, 1, 0], special: false }`,
  S11: `{ id: 'S11', options: undefined, chunks: (): unknown[] => [ascii('x'), null, ascii('t')], delivered: (): SyrupValue[][] => [[], [], []], outcomes: [{ kind: 'syrup', code: 'UNEXPECTED_BYTE', offset: 0 }, { kind: 'same' }, { kind: 'same' }], pending: [1, 1, 1], special: false }`,
  S15: `{ id: 'S15', options: undefined, chunks: (): unknown[] => [ascii('[]')], delivered: (): SyrupValue[][] => [[[]]], outcomes: [{ kind: 'return' }], pending: [0], special: true }`,
  S17: `{ id: 'S17', options: undefined, chunks: (): unknown[] => [...ascii('t1+[]x')].map((b) => Uint8Array.of(b)), delivered: (): SyrupValue[][] => [[true], [], [1n], [], [[]], []], outcomes: [{ kind: 'return' }, { kind: 'return' }, { kind: 'return' }, { kind: 'return' }, { kind: 'return' }, { kind: 'syrup', code: 'UNEXPECTED_BYTE', offset: 5 }], pending: [0, 1, 0, 1, 0, 1], special: false }`,
  S22: `{ id: 'S22', options: undefined, chunks: (): unknown[] => [ascii('t1+f'), new Uint8Array(0), ascii('t')], delivered: (): SyrupValue[][] => [[true], [1n, false], [true]], outcomes: [{ kind: 'callback' }, { kind: 'return' }, { kind: 'return' }], pending: [3, 0, 0], special: true }`,
  S23: `{ id: 'S23', options: undefined, chunks: (): unknown[] => [ascii('t1+x'), new Uint8Array(0), ascii('t')], delivered: (): SyrupValue[][] => [[true], [1n], []], outcomes: [{ kind: 'callback' }, { kind: 'syrup', code: 'UNEXPECTED_BYTE', offset: 3 }, { kind: 'same' }], pending: [3, 1, 1], special: true }`,
  S24: `{ id: 'S24', options: undefined, chunks: (): unknown[] => [ascii('t1+'), ascii('t')], delivered: (): SyrupValue[][] => [[true, 1n], [true]], outcomes: [{ kind: 'return' }, { kind: 'return' }], pending: [0, 0], special: true }`,
  S26: `{ id: 'S26', options: undefined, chunks: (): unknown[] => [ascii('t1+')], delivered: (): SyrupValue[][] => [[true, 1n]], outcomes: [{ kind: 'return' }], pending: [0], special: true }`,
  S27: `{ id: 'S27', options: undefined, chunks: (): unknown[] => [], delivered: (): SyrupValue[][] => [], outcomes: [], pending: [], special: true, params: [64, 100, 1000, 70000] }`,
  S28: `{ id: 'S28', options: undefined, chunks: (): unknown[] => [], delivered: (): SyrupValue[][] => [], outcomes: [], pending: [], special: true, params: [[1000, 100], [5000, 300], [70, 65], [20000, 2000]] }`,
  S29: `{ id: 'S29', options: undefined, chunks: (): unknown[] => [ascii('t'), new Uint8Array(0)], delivered: (): SyrupValue[][] => [[true], []], outcomes: [{ kind: 'return' }, { kind: 'return' }], pending: [0, 0], special: false }`,
  // H (rows that are statements, not lists of expressions)
  H7: `special`,
  H8: `special`,
  H9: `special`,
  H11: `special`,
  H15: `special`,
  H21: `special`,
  H22: `special`,
  H23: `special`,
  H25: `special`,
  // O
  O1: `[
      ...[{ maxDepth: -1 }, { maxDepth: 1001 }, { maxDepth: 1.5 }, { maxDepth: NaN }].map((o) => ({ label: 'decode(74, ' + showOpts(o) + ')', run: (): unknown => unit.decode(hex('74'), o), expect: { error: 'RangeError' as const } })),
    ]`,
  O2: `[
      ...[{ maxIntegerDigits: 0 }, { maxValueBytes: 0 }, { maxValueBytes: 2 ** 53 }].map((o) => ({ label: 'decode(74, ' + showOpts(o) + ')', run: (): unknown => unit.decode(hex('74'), o), expect: { error: 'RangeError' as const } })),
    ]`,
  O4: `[{ label: 'createStreamDecoder(f, { maxDepth: -1 })', run: (): unknown => unit.createStreamDecoder(f, { maxDepth: -1 }), expect: { error: 'RangeError' } }]`,
  O5: `[{ label: 'encode(1n, { maxDepth: 1001 })', run: (): unknown => unit.encode(1n, { maxDepth: 1001 }), expect: { error: 'RangeError' } }]`,
  O6: `[{ label: 'decode(empty, { maxDepth: -1 })', run: (): unknown => unit.decode(new Uint8Array(0), { maxDepth: -1 }), expect: { error: 'RangeError' } }]`,
  O7: `[{ label: 'decode([0x74])', run: (): unknown => callUnknown(unit.decode, [0x74]), expect: { error: 'TypeError' } }]`,
  O8: `[{ label: "decode(Buffer.from('t'))", run: (): unknown => unit.decode(Buffer.from('t')), expect: { value: (): SyrupValue => true } }]`,
  O9: `[{ label: 'decode(74, all maxima)', run: (): unknown => unit.decode(hex('74'), { maxDepth: 1000, maxIntegerDigits: 100000, maxValueBytes: 2 ** 52 }), expect: { value: (): SyrupValue => true } }]`,
  O10: `[{ label: 'decode(74, { maxDepth: undefined })', run: (): unknown => callUnknown(unit.decode, hex('74'), { maxDepth: undefined }), expect: { value: (): SyrupValue => true } }]`,
  O12: `[{ label: 'decode(74, { unknownOption: 1 })', run: (): unknown => callUnknown(unit.decode, hex('74'), { unknownOption: 1 }), expect: { value: (): SyrupValue => true } }]`,
  O18: `[
      ...[{ maxDepth: Infinity }, { maxValueBytes: 0.5 }].map((o) => ({ label: 'decode(74, ' + showOpts(o) + ')', run: (): unknown => unit.decode(hex('74'), o), expect: { error: 'RangeError' as const } })),
    ]`,
  O19: `[{ label: 'encode(1n, { maxValueBytes: 0, maxIntegerDigits: 0 })', run: (): unknown => callUnknown(unit.encode, 1n, { maxValueBytes: 0, maxIntegerDigits: 0 }), expect: { hex: '312b' } }]`,
  O20: `[{ label: 'encode(undefined, { maxDepth: -1 })', run: (): unknown => callUnknown(unit.encode, undefined, { maxDepth: -1 }), expect: { error: 'RangeError' } }]`,
  O22: `[{ label: 'createStreamDecoder(f).push([0x74])', run: (): unknown => callUnknown(unit.createStreamDecoder(f).push, [0x74]), expect: { error: 'TypeError' } }]`,
  O23: `[{ label: 'decodePrefix([0x74])', run: (): unknown => callUnknown(unit.decodePrefix, [0x74]), expect: { error: 'TypeError' } }]`,
  O24: `[{ label: 'decode(747474.subarray(1, 2))', run: (): unknown => unit.decode(hex('747474').subarray(1, 2)), expect: { value: (): SyrupValue => true } }]`,
  O25: `[{ label: 'decode(00787400.subarray(1, 3))', run: (): unknown => unit.decode(hex('00787400').subarray(1, 3)), expect: { code: 'UNEXPECTED_BYTE', offset: 0 } }]`,
  O26: `[{ label: 'decodePrefix(0074312b.subarray(1))', run: (): unknown => unit.decodePrefix(hex('0074312b').subarray(1)), expect: { prefixOk: (): SyrupValue => true, consumed: 1 } }]`,
  O27: `special`,
  O28: `[
      ...[{ maxValueBytes: 2 ** 52 + 1 }, { maxValueBytes: Number.MAX_SAFE_INTEGER }].map((o) => ({ label: 'decode(74, ' + showOpts(o) + ')', run: (): unknown => unit.decode(hex('74'), o), expect: { error: 'RangeError' as const } })),
    ]`,
  O29: `[
      ...[{ maxOutputBytes: 0 }, { maxOutputBytes: 2 ** 52 + 1 }, { maxOutputBytes: 1.5 }, { maxOutputBytes: NaN }].map((o) => ({ label: 'encode(1n, ' + showOpts(o) + ')', run: (): unknown => unit.encode(1n, o), expect: { error: 'RangeError' as const } })),
    ]`,
  O30: `[{ label: 'encode(1n, { maxDepth: 1000, maxOutputBytes: 2 ** 52 })', run: (): unknown => unit.encode(1n, { maxDepth: 1000, maxOutputBytes: 2 ** 52 }), expect: { hex: '312b' } }]`,
  O31: `[
      { label: 'decode(74, { maxOutputBytes: 0 })', run: (): unknown => callUnknown(unit.decode, hex('74'), { maxOutputBytes: 0 }), expect: { value: (): SyrupValue => true } },
      { label: 'createStreamDecoder(f, { maxOutputBytes: -1 })', run: (): unknown => callUnknown(unit.createStreamDecoder, f, { maxOutputBytes: -1 }), expect: { decoder: true } },
    ]`,
  O36: `[
      { label: 'createStreamDecoder()', run: (): unknown => callUnknown(unit.createStreamDecoder), expect: { error: 'TypeError' } },
      { label: 'createStreamDecoder(undefined)', run: (): unknown => callUnknown(unit.createStreamDecoder, undefined), expect: { error: 'TypeError' } },
    ]`,
  O38: `special`,
};

// ---------------------------------------------------------------------------
// Header

emit(`// GENERATED by gen/syrup/check/extract-vectors.ts from spec/nodes/syrup.md.
// Do not edit by hand; re-run the script after a spec revision.
import * as unit from '../index.ts';
import type { DecodeOptions, EncodeOptions, SyrupErrorCode, SyrupValue } from '../index.ts';
import { ascii, callUnknown, hex, NaNp, nestLists, record, reversedStruct, struct, symbol } from './notation.ts';

void ascii;
void NaNp;
void callUnknown;
void unit;

const f = (): void => {};
const showOpts = (o: object): string => JSON.stringify(o);

/** v = true; repeated k times: v = [v, v]. */
function doubling(k: number): SyrupValue {
  let v: SyrupValue = true;
  for (let i = 0; i < k; i++) v = [v, v];
  return v;
}
/** b0 = 74, bk = 5b + bk-1 + bk-1 + 5d. */
function doublingHex(k: number): string {
  let b = '74';
  for (let i = 0; i < k; i++) b = '5b' + b + b + '5d';
  return b;
}

export interface VRow { readonly id: string; readonly hex: string; readonly value: () => SyrupValue; readonly note: string }
export type EExpect = { readonly hex: string } | { readonly code: SyrupErrorCode } | { readonly prefixHex: string; readonly zeros: number };
export interface ECase { readonly label: string; readonly value: () => unknown; readonly options: EncodeOptions | undefined; readonly expect: EExpect }
export interface ERow { readonly id: string; readonly raw: string; readonly cases: readonly ECase[] }
export interface MRow {
  readonly id: string; readonly hex: string; readonly note: string; readonly options: DecodeOptions | undefined;
  readonly code: SyrupErrorCode; readonly offset: number; readonly T: number | null; readonly tNote: string;
}
export type PResult =
  | { readonly status: 'incomplete' }
  | { readonly status: 'ok'; readonly value: () => SyrupValue; readonly consumed: number }
  | { readonly status: 'throws'; readonly code: SyrupErrorCode; readonly offset: number; readonly T: number };
export interface PRow { readonly id: string; readonly hex: string; readonly options: DecodeOptions | undefined; readonly result: PResult }
export type Outcome =
  | { readonly kind: 'return' }
  | { readonly kind: 'syrup'; readonly code: SyrupErrorCode; readonly offset: number }
  | { readonly kind: 'same' }
  | { readonly kind: 'type' }
  | { readonly kind: 'callback' };
export interface SRow {
  readonly id: string; readonly options: DecodeOptions | undefined; readonly chunks: () => unknown[];
  readonly delivered: () => SyrupValue[][]; readonly outcomes: readonly Outcome[]; readonly pending: readonly number[];
  /** true: the row's onValue or setup is not the default logging one; its test is written by hand. */
  readonly special: boolean;
  readonly params?: readonly unknown[];
}
export interface RRow { readonly id: string; readonly case: string; readonly measure: string; readonly bound: string; readonly limit: { readonly mib: number } | { readonly ratio: number } }
export interface CRow { readonly id: string; readonly a: () => Uint8Array; readonly b: () => Uint8Array; readonly result: -1 | 0 | 1 }
export interface HCheck { readonly expr: string; readonly run: () => unknown; readonly expect: unknown }
export interface HRow { readonly id: string; readonly raw: string; readonly result: string; readonly checks: readonly HCheck[] | 'special' }
export type OExpect =
  | { readonly error: 'RangeError' | 'TypeError' }
  | { readonly value: () => SyrupValue }
  | { readonly hex: string }
  | { readonly code: SyrupErrorCode; readonly offset: number }
  | { readonly prefixOk: () => SyrupValue; readonly consumed: number }
  | { readonly decoder: true };
export interface OCase { readonly label: string; readonly run: () => unknown; readonly expect: OExpect }
export interface ORow { readonly id: string; readonly raw: string; readonly result: string; readonly cases: readonly OCase[] | 'special' }
`);

// ---------------------------------------------------------------------------
// V

const zooHex = codeBlockAfter('V53 (198 bytes)', 'hex:');
const zooValue = codeBlockAfter('V53 (198 bytes)', 'value:');
const zooSetsHex = codeBlockAfter("M48's bytes", 'hex:');
emit(`export const ZOO_HEX = ${q(zooHex)};`);
emit(`export const ZOO_WITH_SETS_HEX = ${q(zooSetsHex)};`);
emit('');
emit('export const V: readonly VRow[] = [');
for (const c of tableRows('### V —')) {
  const [id = '', bytes = '', , value = ''] = c;
  note('V', id);
  const o = override(id);
  if (o !== undefined) {
    emit(`  ${o},`);
    continue;
  }
  const vs = spans(value);
  if (vs.length === 0) throw new Error(`${id}: value has no code span`);
  const rest = value.replace(/^`[^`]*`;?\s*/, '');
  emit(`  { id: ${q(id)}, hex: ${hexCode(bytes)}, value: (): SyrupValue => ${js(vs[0] ?? '')}, note: ${q(js(rest))} },`);
}
note('V', 'V53');
emit(`  { id: 'V53', hex: ZOO_HEX, value: (): SyrupValue => ${js(zooValue)}, note: 'zoo without sets' },`);
emit('];');
emit(`
function vRow(id: string): VRow {
  const r = V.find((x) => x.id === id);
  if (r === undefined) throw new Error('no row ' + id);
  return r;
}
export function vValue(id: string): SyrupValue {
  return vRow(id).value();
}
export function vHex(id: string): string {
  return vRow(id).hex;
}
`);

// ---------------------------------------------------------------------------
// E

function parseEncodeCall(span: string): { value: string; options: string } {
  const m = /^encode\((.*)\)$/s.exec(span);
  if (!m) return { value: span, options: 'undefined' };
  const args = splitTop(m[1] ?? '');
  if (args.length === 1) return { value: args[0] ?? '', options: 'undefined' };
  if (args.length === 2) return { value: args[0] ?? '', options: args[1] ?? '' };
  throw new Error(`encode call: ${span}`);
}

function parseResults(cell: string): string[] {
  const s = stripParens(cell).replace(/, not `[^`]*`/g, '');
  const toks: string[] = [];
  const re = /throws `([A-Z0-9_]+)`|`([0-9a-f]*)`/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    if (m[1] !== undefined) toks.push(`{ code: ${code(m[1])} }`);
    else toks.push(`{ hex: ${q(m[2] ?? '')} }`);
  }
  return toks;
}

emit('export const E: readonly ERow[] = [');
for (const c of tableRows('### E —')) {
  const [id = '', call = '', result = ''] = c;
  note('E', id);
  const o = override(id);
  let casesCode: string;
  if (o !== undefined) casesCode = o;
  else if (call.startsWith('each of ')) {
    // E49, E55: each string literal, both as a string and as symbol(...) of it.
    const strs = spans(call).filter((x) => x.startsWith('"'));
    const results = parseResults(result).slice(0, strs.length);
    if (results.length !== 1 && results.length !== strs.length) throw new Error(`${id}: ${strs.length} strings, ${results.length} results`);
    const items = strs.flatMap((sp, i) => {
      const r = results.length === 1 ? (results[0] ?? '') : (results[i] ?? '');
      const symR = r.replace(/hex: "(3[0-9])22/, 'hex: "$127');
      if (!r.includes('code') && symR === r) throw new Error(`${id}: cannot derive symbol bytes`);
      return [
        `{ label: ${q('string ' + js(sp))}, value: (): unknown => (${js(sp)}), options: undefined, expect: ${r} }`,
        `{ label: ${q('symbol ' + js(sp))}, value: (): unknown => symbol(${js(sp)}), options: undefined, expect: ${symR} }`,
      ];
    });
    casesCode = `[\n      ${items.join(',\n      ')},\n    ]`;
  } else {
    const callSpans = spans(stripParens(call)).filter((s) => s !== 'unknown');
    const results = parseResults(result);
    if (callSpans.length === 0 || results.length === 0) throw new Error(`${id}: cannot parse`);
    if (results.length !== 1 && results.length !== callSpans.length) throw new Error(`${id}: ${callSpans.length} calls, ${results.length} results`);
    const items = callSpans.map((sp, i) => {
      const { value, options } = parseEncodeCall(sp);
      return `{ label: ${q(js(sp))}, value: (): unknown => (${js(value)}), options: ${js(options)}, expect: ${results.length === 1 ? results[0] : results[i]} }`;
    });
    casesCode = `[\n      ${items.join(',\n      ')},\n    ]`;
  }
  emit(`  { id: ${q(id)}, raw: ${q(js(call + ' => ' + result))}, cases: ${casesCode} },`);
}
emit('];');
emit('');

// ---------------------------------------------------------------------------
// M

emit('export const M: readonly MRow[] = [');
for (const c of tableRows('### M —')) {
  const [id = '', bytes = '', asciiNote = '', options = '', codeCell = '', offset = '', t = ''] = c;
  note('M', id);
  const o = override(id);
  if (o !== undefined) {
    emit(`  ${o},`);
    continue;
  }
  const opt = spans(options)[0];
  const cd = spans(codeCell)[0] ?? '';
  const tm = /^(\d+)\s*(.*)$/.exec(t);
  if (!/^\d+$/.test(offset)) throw new Error(`${id}: offset ${offset}`);
  emit(
    `  { id: ${q(id)}, hex: ${hexCode(bytes)}, note: ${q(js(asciiNote))}, options: ${opt === undefined ? 'undefined' : js(opt)}, code: ${code(cd)}, offset: ${offset}, T: ${tm ? tm[1] : 'null'}, tNote: ${q(js(tm ? (tm[2] ?? '') : ''))} },`,
  );
  if (!tm && t !== '–') throw new Error(`${id}: T ${t}`);
}
emit('];');
emit('');

// ---------------------------------------------------------------------------
// P

emit('export const P: readonly PRow[] = [');
for (const c of tableRows('### P —')) {
  const [id = '', bytes = '', options = '', result = ''] = c;
  note('P', id);
  const opt = spans(options)[0];
  let r: string;
  const thr = /^throws `([A-Z0-9_]+)` @(\d+), T (\d+)/.exec(result);
  const ok = /^ok `([^`]*)`, consumed (\d+)$/.exec(result);
  if (result === '`incomplete`') r = `{ status: 'incomplete' }`;
  else if (thr) r = `{ status: 'throws', code: ${code(thr[1] ?? '')}, offset: ${thr[2]}, T: ${thr[3]} }`;
  else if (ok) r = `{ status: 'ok', value: (): SyrupValue => ${js(ok[1] ?? '')}, consumed: ${ok[2]} }`;
  else throw new Error(`${id}: result ${result}`);
  emit(`  { id: ${q(id)}, hex: ${hexCode(bytes)}, options: ${opt === undefined ? 'undefined' : js(opt)}, result: ${r} },`);
}
emit('];');
emit('');

// ---------------------------------------------------------------------------
// S

function sChunk(item: string): string {
  if (item === 'empty chunk') return 'new Uint8Array(0)';
  const h = /^hex `([0-9a-f]*)`$/.exec(item);
  if (h) return `hex(${q(h[1] ?? '')})`;
  const a = /^`([^`]*)`$/.exec(item);
  if (a) return `ascii(${q(a[1] ?? '')})`;
  throw new Error(`chunk ${item}`);
}
function sOutcome(tok: string): string | null {
  if (tok === '–') return `{ kind: 'return' }`;
  if (tok === 'same') return `{ kind: 'same' }`;
  const m = /^`([A-Z0-9_]+)` @(\d+)/.exec(tok);
  if (m) return `{ kind: 'syrup', code: ${code(m[1] ?? '')}, offset: ${m[2]} }`;
  return null;
}

emit('export const S: readonly SRow[] = [');
for (const c of tableRows('### S —')) {
  const [id = '', options = '', chunks = '', delivered = '', push = '', pending = ''] = c;
  note('S', id);
  const o = override(id);
  if (o !== undefined) {
    emit(`  ${o},`);
    continue;
  }
  const opt = spans(options)[0];
  const ch = splitTop(stripParens(chunks).replace(/`([^`]*)`/g, (_, s: string) => '`' + s.replace(/,/g, '\u0000') + '`')).map((x) => sChunk(x.replace(/\u0000/g, ',')));
  const dl = spans(delivered).map((s) => js(s));
  const oc = splitTop(stripParens(push)).map(sOutcome).filter((x): x is string => x !== null);
  const pd = pending.split(',').map((x) => x.trim());
  if (dl.length !== ch.length || oc.length !== ch.length || pd.length !== ch.length || !pd.every((x) => /^\d+$/.test(x))) {
    throw new Error(`${id}: ${ch.length} chunks, ${dl.length} delivered, ${oc.length} outcomes, ${pd.length} pending`);
  }
  emit(
    `  { id: ${q(id)}, options: ${opt === undefined ? 'undefined' : js(opt)}, chunks: (): unknown[] => [${ch.join(', ')}], delivered: (): SyrupValue[][] => [${dl.join(', ')}], outcomes: [${oc.join(', ')}], pending: [${pd.join(', ')}], special: false },`,
  );
}
emit('];');
emit('');

// ---------------------------------------------------------------------------
// R

emit('export const R: readonly RRow[] = [');
for (const c of tableRows('### R —')) {
  const [id = '', kase = '', measure = '', bound = ''] = c;
  note('R', id);
  const mib = /^< (\d+) MiB/.exec(bound);
  const ratio = /^below (\d+)/.exec(bound);
  const limit = mib ? `{ mib: ${mib[1]} }` : ratio ? `{ ratio: ${ratio[1]} }` : null;
  if (limit === null) throw new Error(`${id}: bound ${bound}`);
  emit(`  { id: ${q(id)}, case: ${q(js(kase))}, measure: ${q(js(measure))}, bound: ${q(js(bound))}, limit: ${limit} },`);
}
emit('];');
emit('');

// ---------------------------------------------------------------------------
// C

const bytesExpr = (cell: string): string => {
  const s = spans(cell)[0] ?? '';
  return isHex(s) ? `hex(${q(s)})` : js(s);
};
emit('export const C: readonly CRow[] = [');
for (const c of tableRows('### C —')) {
  const [id = '', a = '', b = '', result = ''] = c;
  note('C', id);
  const r = /^(-1|0|1)\b/.exec(result);
  if (!r) throw new Error(`${id}: ${result}`);
  emit(`  { id: ${q(id)}, a: (): Uint8Array => ${bytesExpr(a)}, b: (): Uint8Array => ${bytesExpr(b)}, result: ${r[1]} },`);
}
emit('];');
emit('');

// ---------------------------------------------------------------------------
// H

const UNIT_FNS = /(?<![\w.])(isSymbol|isList|isStruct|isRecord|symbol|struct|record|encode|decode|decodePrefix|createStreamDecoder|compareBytes)\(/g;
emit('export const H: readonly HRow[] = [');
for (const c of tableRows('### H —')) {
  const [id = '', expr = '', result = ''] = c;
  note('H', id);
  const o = override(id);
  if (o !== undefined) {
    emit(`  { id: ${q(id)}, raw: ${q(js(expr))}, result: ${q(js(result))}, checks: 'special' },`);
    continue;
  }
  const exprs = spans(expr);
  const res = spans(stripParens(result));
  const each = /\beach\b/.test(result);
  if (exprs.length === 0 || (res.length !== exprs.length && !(each && res.length === 1))) throw new Error(`${id}: ${exprs.length} exprs, ${res.length} results`);
  const checks = exprs.map((e, i) => {
    const run = js(e).replace(UNIT_FNS, 'unit.$1(').replace(/new SyrupError\(/g, 'new unit.SyrupError(').replace(/\.entries\[0\]\[0\]/g, '.entries[0]?.[0]');
    return `{ expr: ${q(js(e))}, run: (): unknown => ${run}, expect: ${js(each ? (res[0] ?? '') : (res[i] ?? ''))} }`;
  });
  emit(`  { id: ${q(id)}, raw: ${q(js(expr))}, result: ${q(js(result))}, checks: [\n      ${checks.join(',\n      ')},\n    ] },`);
}
emit('];');
emit('');

// ---------------------------------------------------------------------------
// O

emit('export const O: readonly ORow[] = [');
for (const c of tableRows('### O —')) {
  const [id = '', call = '', result = ''] = c;
  note('O', id);
  const o = override(id);
  if (o === undefined) throw new Error(`${id}: table O rows need an override`);
  emit(`  { id: ${q(id)}, raw: ${q(js(call))}, result: ${q(js(result))}, cases: ${o === 'special' ? "'special'" : o} },`);
}
emit('];');
emit('');

// ---------------------------------------------------------------------------
// Row lists, so tests can check that every row has a test.

emit('/** Every row id of every table, as extracted. */');
emit('export const ROW_IDS: Readonly<Record<string, readonly string[]>> = {');
for (const [t, ids] of seen) emit(`  ${t}: [${ids.map(q).join(', ')}],`);
emit('};');

const unused = Object.keys(OVERRIDES).filter((k) => !used.has(k));
if (unused.length > 0) throw new Error(`overrides for rows not in the spec: ${unused.join(', ')}`);

writeFileSync(outPath, out.join('\n') + '\n');
const counts = [...seen].map(([t, ids]) => `${t}=${ids.length}`).join(' ');
console.log(`wrote ${path.relative(process.cwd(), outPath)}: ${counts}`);
