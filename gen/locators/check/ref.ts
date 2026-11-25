// Independent reference model of the locators spec (LOC-VAL-*, LOC-URIF-*,
// LOC-URIP-*, LOC-SYR-4/6/7), written from spec/nodes/locators.md alone.
// Used as an oracle by the property and fuzz checks, and to build expected
// normal forms for the vector tables. It never imports the unit under test
// except for types.
import { isRecord, isStruct, isSymbol, type SyrupValue } from '../../syrup/index.ts';
import type { HintEntry, Hints, Locator, LocatorErrorCode, PeerLocator, SturdyRef } from '../index.ts';

export const LIM = {
  transport: 64,
  designator: 1024,
  hints: 32,
  key: 64,
  value: 1024,
  swiss: 1024,
  uri: 131072,
} as const;

export class RefFail extends Error {
  readonly code: LocatorErrorCode;
  constructor(code: LocatorErrorCode) {
    super(code);
    this.code = code;
  }
}

function fail(code: LocatorErrorCode): never {
  throw new RefFail(code);
}

export type Outcome<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly code: LocatorErrorCode };

export function run<T>(fn: () => T): Outcome<T> {
  try {
    return { ok: true, value: fn() };
  } catch (e) {
    if (e instanceof RefFail) return { ok: false, code: e.code };
    throw e;
  }
}

// ---------- LOC-DEF-1 ----------

export function isWellFormed(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const n = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (n >= 0xdc00 && n <= 0xdfff) {
        i++;
        continue;
      }
      return false;
    }
    if (c >= 0xdc00 && c <= 0xdfff) return false;
  }
  return true;
}

/** UTF-8 length of a well-formed string. */
export function utf8Length(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      n += 4;
      i++;
    } else n += 3;
  }
  return n;
}

/** UTF-8 encoding of a well-formed string, written by hand. */
export function utf8(s: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    let cp = s.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff) {
      cp = 0x10000 + ((cp - 0xd800) << 10) + (s.charCodeAt(i + 1) - 0xdc00);
      i++;
    }
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 63));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
  }
  return Uint8Array.from(out);
}

export function cmpBytes(a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const d = a[i]! - b[i]!;
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}

/** Key order: ascending byte order of UTF-8 encodings. */
export function cmpKeys(a: string, b: string): number {
  return cmpBytes(utf8(a), utf8(b));
}

// ---------- LOC-VAL-* ----------

export function transportOk(t: string): boolean {
  if (t.length < 1 || t.length > LIM.transport) return false;
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    const ok = (c >= 0x61 && c <= 0x7a) || (c >= 0x30 && c <= 0x39) || c === 0x5f || c === 0x2d;
    if (!ok) return false;
  }
  return true;
}

export function designatorOk(d: string): boolean {
  return d.length > 0 && isWellFormed(d) && utf8Length(d) <= LIM.designator;
}

export function keyOk(k: string): boolean {
  return k.length > 0 && isWellFormed(k) && utf8Length(k) <= LIM.key;
}

export function valueOk(v: string): boolean {
  return isWellFormed(v) && utf8Length(v) <= LIM.value;
}

function checkHints(h: Hints): void {
  if (h === false) return;
  if (h.length > LIM.hints) fail('TOO_MANY_HINTS');
  const seen = new Set<string>();
  for (const e of h) {
    if (!keyOk(e[0])) fail('BAD_HINT');
    if (!valueOk(e[1])) fail('BAD_HINT');
    if (seen.has(e[0])) fail('DUPLICATE_HINT');
    seen.add(e[0]);
  }
}

export function validatePeer(p: PeerLocator): void {
  if (!transportOk(p.transport)) fail('BAD_TRANSPORT');
  if (!designatorOk(p.designator)) fail('BAD_DESIGNATOR');
  checkHints(p.hints);
}

export function validateSwiss(s: Uint8Array): void {
  if (s.byteLength < 1 || s.byteLength > LIM.swiss) fail('BAD_SWISS');
}

export function validateLocator(x: Locator): void {
  if (x.kind === 'peer') validatePeer(x);
  else {
    validatePeer(x.peer);
    validateSwiss(x.swissNum);
  }
}

// ---------- LOC-DEF-2 normal form (plain, unfrozen) ----------

export function normHints(h: Hints): Hints {
  if (h === false) return false;
  const out: HintEntry[] = h.map((e): HintEntry => [e[0], e[1]]);
  out.sort((a, b) => cmpKeys(a[0], b[0]));
  return out;
}

export function normPeer(p: PeerLocator): PeerLocator {
  return { kind: 'peer', transport: p.transport, designator: p.designator, hints: normHints(p.hints) };
}

export function normLocator(x: Locator): Locator {
  if (x.kind === 'peer') return normPeer(x);
  const s: SturdyRef = { kind: 'sturdyref', peer: normPeer(x.peer), swissNum: Uint8Array.from(x.swissNum) };
  return s;
}

/** Expected-value builder mirroring `peerLocator(t, d, h)` for valid args. */
export function pl(transport: string, designator: string, hints?: Hints): PeerLocator {
  const p: PeerLocator = { kind: 'peer', transport, designator, hints: hints === undefined ? false : hints };
  validatePeer(p);
  return normPeer(p);
}

/** Expected-value builder mirroring `sturdyRef(peer, swiss)` for valid args. */
export function sr(peer: PeerLocator, swissNum: Uint8Array): SturdyRef {
  const s: SturdyRef = { kind: 'sturdyref', peer, swissNum };
  validateLocator(s);
  const n = normLocator(s);
  if (n.kind !== 'sturdyref') throw new Error('unreachable');
  return n;
}

// ---------- LOC-URIF-* ----------

const HEX = '0123456789ABCDEF';

export function isUnreservedCode(c: number): boolean {
  return (
    (c >= 0x41 && c <= 0x5a) ||
    (c >= 0x61 && c <= 0x7a) ||
    (c >= 0x30 && c <= 0x39) ||
    c === 0x2d ||
    c === 0x2e ||
    c === 0x5f ||
    c === 0x7e
  );
}

const SUB_DELIMS = "!$&'()*+,;=";
export function isSubDelimCode(c: number): boolean {
  return SUB_DELIMS.indexOf(String.fromCharCode(c)) >= 0 && c < 0x80;
}

export function PE(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) {
    if (isUnreservedCode(b)) s += String.fromCharCode(b);
    else s += '%' + HEX[b >> 4]! + HEX[b & 15]!;
  }
  return s;
}

function Q(h: Hints): string {
  if (h === false || h.length === 0) return '';
  return '?' + h.map((e) => PE(utf8(e[0])) + '=' + PE(utf8(e[1]))).join('&');
}

export function refFormatUnchecked(x: Locator): string {
  const n = normLocator(x);
  if (n.kind === 'peer') return 'ocapn://' + PE(utf8(n.designator)) + '.' + n.transport + Q(n.hints);
  return (
    'ocapn://' + PE(utf8(n.peer.designator)) + '.' + n.peer.transport + '/s/' + PE(n.swissNum) + Q(n.peer.hints)
  );
}

export function refFormat(x: Locator): string {
  validateLocator(x);
  return refFormatUnchecked(x);
}

export function refPeerKey(p: PeerLocator): string {
  validatePeer(p);
  return 'ocapn://' + PE(utf8(p.designator)) + '.' + p.transport;
}

// ---------- LOC-URIP-* ----------

function isHexCode(c: number): boolean {
  return (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x46) || (c >= 0x61 && c <= 0x66);
}

function hexVal(c: number): number {
  if (c <= 0x39) return c - 0x30;
  if (c <= 0x46) return c - 0x41 + 10;
  return c - 0x61 + 10;
}

export function PD(s: string, plusIsSpace: boolean): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 0x25) {
      if (i + 2 >= s.length) fail('BAD_PERCENT');
      const h1 = s.charCodeAt(i + 1);
      const h2 = s.charCodeAt(i + 2);
      if (!isHexCode(h1) || !isHexCode(h2)) fail('BAD_PERCENT');
      out.push(hexVal(h1) * 16 + hexVal(h2));
      i += 2;
    } else if (plusIsSpace && c === 0x2b) out.push(0x20);
    else {
      if (c >= 0x80) throw new Error('reference: non-ASCII reached PD');
      out.push(c);
    }
  }
  return Uint8Array.from(out);
}

const STRICT_DECODER = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export function UD(bytes: Uint8Array): string {
  try {
    return STRICT_DECODER.decode(bytes);
  } catch {
    return fail('BAD_UTF8');
  }
}

function allChars(s: string, extra: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (isUnreservedCode(c) || isSubDelimCode(c) || c === 0x25) continue;
    if (c < 0x80 && extra.indexOf(String.fromCharCode(c)) >= 0) continue;
    return false;
  }
  return true;
}

const SCHEME = 'ocapn://';

export function refParseUnchecked(uri: string): Locator {
  if (uri.length > LIM.uri) fail('URI_TOO_LONG');
  if (uri.length < 8) fail('BAD_SCHEME');
  for (let i = 0; i < 8; i++) {
    let c = uri.charCodeAt(i);
    if (c >= 0x41 && c <= 0x5a) c += 0x20;
    if (c !== SCHEME.charCodeAt(i)) fail('BAD_SCHEME');
  }
  const R = uri.slice(8);
  if (R.indexOf('#') >= 0) fail('FRAGMENT');
  const qi = R.indexOf('?');
  const P = qi < 0 ? R : R.slice(0, qi);
  const Qs: string | undefined = qi < 0 ? undefined : R.slice(qi + 1);
  const si = P.indexOf('/');
  const A = si < 0 ? P : P.slice(0, si);
  const T = si < 0 ? '' : P.slice(si);
  if (!allChars(A, '')) fail('BAD_CHAR');
  const di = A.lastIndexOf('.');
  if (di < 0) fail('MISSING_SEPARATOR');
  const Draw = A.slice(0, di);
  const Traw = A.slice(di + 1);
  if (!transportOk(Traw)) fail('BAD_TRANSPORT');
  const designator = UD(PD(Draw, false));
  if (!designatorOk(designator)) fail('BAD_DESIGNATOR');
  let swiss: Uint8Array | undefined;
  if (T !== '') {
    if (!T.startsWith('/s/')) fail('BAD_PATH');
    const G = T.slice(3);
    if (G.indexOf('/') >= 0) fail('BAD_PATH');
    if (!allChars(G, ':@')) fail('BAD_CHAR');
    swiss = PD(G, false);
    validateSwiss(swiss);
  }
  let hints: Hints = false;
  if (Qs !== undefined && Qs !== '') {
    if (!allChars(Qs, ':@/?')) fail('BAD_CHAR');
    const pairs = Qs.split('&');
    if (pairs.length > LIM.hints) fail('TOO_MANY_HINTS');
    const entries: HintEntry[] = [];
    const seen = new Set<string>();
    for (const pair of pairs) {
      const eq = pair.indexOf('=');
      if (eq < 0) fail('BAD_QUERY');
      const key = UD(PD(pair.slice(0, eq), true));
      const value = UD(PD(pair.slice(eq + 1), true));
      if (!keyOk(key)) fail('BAD_HINT');
      if (!valueOk(value)) fail('BAD_HINT');
      if (seen.has(key)) fail('DUPLICATE_HINT');
      seen.add(key);
      entries.push([key, value]);
    }
    hints = normHints(entries);
  }
  const peer: PeerLocator = { kind: 'peer', transport: Traw, designator, hints };
  if (swiss === undefined) return peer;
  const s: SturdyRef = { kind: 'sturdyref', peer, swissNum: swiss };
  return s;
}

export function refParse(uri: string): Outcome<Locator> {
  return run(() => refParseUnchecked(uri));
}

// ---------- LOC-SYR-4, 6, 7 ----------

export function refPeerFromSyrup(v: SyrupValue): PeerLocator {
  if (!isRecord(v)) fail('NOT_RECORD');
  if (!isSymbol(v.label, 'ocapn-peer')) fail('WRONG_LABEL');
  if (v.fields.length !== 3) fail('WRONG_ARITY');
  const f0 = v.fields[0]!;
  const f1 = v.fields[1]!;
  const f2 = v.fields[2]!;
  if (!isSymbol(f0)) fail('BAD_FIELD_TYPE');
  if (!transportOk(f0.name)) fail('BAD_TRANSPORT');
  if (typeof f1 !== 'string') fail('BAD_FIELD_TYPE');
  if (!designatorOk(f1)) fail('BAD_DESIGNATOR');
  let hints: Hints;
  if (f2 === false) hints = false;
  else {
    if (!isStruct(f2)) fail('BAD_FIELD_TYPE');
    if (f2.entries.length > LIM.hints) fail('TOO_MANY_HINTS');
    const entries: HintEntry[] = [];
    const seen = new Set<string>();
    for (const e of f2.entries) {
      const k = e[0];
      const val = e[1];
      if (typeof k !== 'string' || !keyOk(k)) fail('BAD_HINT');
      if (typeof val !== 'string' || !valueOk(val)) fail('BAD_HINT');
      if (seen.has(k)) fail('DUPLICATE_HINT');
      seen.add(k);
      entries.push([k, val]);
    }
    hints = normHints(entries);
  }
  return { kind: 'peer', transport: f0.name, designator: f1, hints };
}

export function refSturdyRefFromSyrup(v: SyrupValue): SturdyRef {
  if (!isRecord(v)) fail('NOT_RECORD');
  if (!isSymbol(v.label, 'ocapn-sturdyref')) fail('WRONG_LABEL');
  if (v.fields.length !== 2) fail('WRONG_ARITY');
  const peer = refPeerFromSyrup(v.fields[0]!);
  const s = v.fields[1]!;
  if (!(s instanceof Uint8Array)) fail('BAD_FIELD_TYPE');
  validateSwiss(s);
  return { kind: 'sturdyref', peer, swissNum: Uint8Array.from(s) };
}

export function refLocatorFromSyrup(v: SyrupValue): Locator {
  if (!isRecord(v)) fail('NOT_RECORD');
  if (isSymbol(v.label, 'ocapn-peer')) return refPeerFromSyrup(v);
  if (isSymbol(v.label, 'ocapn-sturdyref')) return refSturdyRefFromSyrup(v);
  return fail('WRONG_LABEL');
}

// ---------- LOC-SYR-3: hand-written Syrup encoding of a locator ----------

function cat(parts: readonly Uint8Array[]): Uint8Array {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function ascii(s: string): Uint8Array {
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

function sStr(s: string): Uint8Array {
  const b = utf8(s);
  return cat([ascii(String(b.length) + '"'), b]);
}

function sSym(s: string): Uint8Array {
  const b = utf8(s);
  return cat([ascii(String(b.length) + "'"), b]);
}

function sBytes(b: Uint8Array): Uint8Array {
  return cat([ascii(String(b.length) + ':'), b]);
}

function sPeer(p: PeerLocator): Uint8Array {
  let h: Uint8Array;
  if (p.hints === false) h = ascii('f');
  else {
    const pairs = p.hints.map((e) => [sStr(e[0]), sStr(e[1])] as const);
    pairs.sort((a, b) => cmpBytes(a[0], b[0]));
    h = cat([ascii('{'), ...pairs.flatMap((x) => [x[0], x[1]]), ascii('}')]);
  }
  return cat([ascii('<'), sSym('ocapn-peer'), sSym(p.transport), sStr(p.designator), h, ascii('>')]);
}

export function refEncode(x: Locator): Uint8Array {
  if (x.kind === 'peer') return sPeer(x);
  return cat([ascii('<'), sSym('ocapn-sturdyref'), sPeer(x.peer), sBytes(x.swissNum), ascii('>')]);
}
