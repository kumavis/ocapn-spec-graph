// Independent reference model of spec/nodes/locators.md, written from the node text only.
// It is the oracle for the property and fuzz tests. It shares only the `syrup` contract with the unit.
import type { SyrupRecord, SyrupValue } from '../../syrup/index.ts';
import { isRecord, isStruct, isSymbol, record, struct, symbol } from '../../syrup/index.ts';
import type { HintEntry, Hints, Locator, LocatorErrorCode, PeerLocator, SturdyRef } from '../index.ts';
import type { Api } from './api.ts';

export class RefError extends Error {
  readonly code: LocatorErrorCode;
  constructor(code: LocatorErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = 'LocatorError';
  }
}
const fail = (code: LocatorErrorCode): never => {
  throw new RefError(code, code);
};

export const LIMITS = Object.freeze({
  maxTransportBytes: 64,
  maxDesignatorBytes: 1024,
  maxHints: 32,
  maxHintKeyBytes: 64,
  maxHintValueBytes: 1024,
  maxSwissBytes: 1024,
  maxUriLength: 131072,
} as const);

// ---------- UTF-8 (own encoder/decoder, RFC 3629) ----------

export function wellFormed(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = s.charCodeAt(i + 1);
      if (!(d >= 0xdc00 && d <= 0xdfff)) return false;
      i++;
    } else if (c >= 0xdc00 && c <= 0xdfff) return false;
  }
  return true;
}

/** UTF-8 encoding of a well-formed string. */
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

/** Strict UTF-8 decoding; null if ill-formed. A leading EF BB BF is kept. */
export function utf8Decode(b: Uint8Array): string | null {
  let s = '';
  let i = 0;
  while (i < b.length) {
    const x = b[i]!;
    let cp: number;
    let n: number;
    if (x < 0x80) { cp = x; n = 0; }
    else if (x >= 0xc2 && x <= 0xdf) { cp = x & 0x1f; n = 1; }
    else if (x >= 0xe0 && x <= 0xef) { cp = x & 0x0f; n = 2; }
    else if (x >= 0xf0 && x <= 0xf4) { cp = x & 0x07; n = 3; }
    else return null;
    for (let k = 1; k <= n; k++) {
      const y = b[i + k];
      if (y === undefined || (y & 0xc0) !== 0x80) return null;
      cp = (cp << 6) | (y & 0x3f);
    }
    if (n === 2 && (cp < 0x800 || (cp >= 0xd800 && cp <= 0xdfff))) return null;
    if (n === 3 && (cp < 0x10000 || cp > 0x10ffff)) return null;
    s += String.fromCodePoint(cp);
    i += n + 1;
  }
  return s;
}

export function cmpBytes(a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i]! < b[i]! ? -1 : 1;
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}

// ---------- Validation (LOC-VAL-*) ----------

const len8 = (s: string): number => utf8(s).length;

export function transportOk(t: string): boolean {
  return wellFormed(t) && !t.includes('.') && len8(t) <= 64;
}
export function designatorOk(d: string): boolean {
  return wellFormed(d) && len8(d) <= 1024;
}
export function hintKeyOk(k: string): boolean {
  return wellFormed(k) && len8(k) <= 64;
}
export function hintValueOk(v: string): boolean {
  return wellFormed(v) && len8(v) <= 1024;
}

function checkHints(h: Hints): void {
  if (h === false) return;
  if (h.length > 32) fail('TOO_MANY_HINTS');
  const seen = new Set<string>();
  for (const [k, v] of h) {
    if (!hintKeyOk(k)) fail('BAD_HINT');
    if (!hintValueOk(v)) fail('BAD_HINT');
    if (seen.has(k)) fail('DUPLICATE_HINT');
    seen.add(k);
  }
}
function checkPeer(p: PeerLocator): void {
  if (!transportOk(p.transport)) fail('BAD_TRANSPORT');
  if (!designatorOk(p.designator)) fail('BAD_DESIGNATOR');
  checkHints(p.hints);
}
function checkSwiss(s: Uint8Array): void {
  if (s.byteLength > 1024) fail('BAD_SWISS');
}
function checkLocator(x: Locator): void {
  if (x.kind === 'peer') checkPeer(x);
  else {
    checkPeer(x.peer);
    checkSwiss(x.swissNum);
  }
}

// ---------- Normal form (LOC-DEF-2) ----------

function sortHints(entries: readonly HintEntry[]): readonly HintEntry[] {
  const keyed = entries.map((e) => ({ k: utf8(e[0]), e }));
  keyed.sort((a, b) => cmpBytes(a.k, b.k));
  return Object.freeze(keyed.map(({ e }) => Object.freeze([e[0], e[1]] as const)));
}
function normHints(h: Hints): Hints {
  return h === false ? false : sortHints(h);
}
function normPeer(p: PeerLocator): PeerLocator {
  return Object.freeze({ kind: 'peer', transport: p.transport, designator: p.designator, hints: normHints(p.hints) });
}
function copyBytes(b: Uint8Array): Uint8Array {
  const out = new Uint8Array(b.byteLength);
  for (let i = 0; i < b.byteLength; i++) out[i] = b[i]!;
  return out;
}
function normRef(r: SturdyRef): SturdyRef {
  return Object.freeze({ kind: 'sturdyref', peer: normPeer(r.peer), swissNum: copyBytes(r.swissNum) });
}

// ---------- Construction ----------

export function peerLocator(transport: string, designator: string, hints?: Hints): PeerLocator {
  const p: PeerLocator = { kind: 'peer', transport, designator, hints: hints === undefined ? false : hints };
  checkPeer(p);
  return normPeer(p);
}
export function sturdyRef(peer: PeerLocator, swissNum: Uint8Array): SturdyRef {
  checkPeer(peer);
  checkSwiss(swissNum);
  return normRef({ kind: 'sturdyref', peer, swissNum });
}

// ---------- Syrup ----------

export function peerToSyrup(p: PeerLocator): SyrupRecord {
  checkPeer(p);
  const n = normPeer(p);
  const H: SyrupValue = n.hints === false ? false : struct(n.hints.map((e) => [e[0], e[1]] as const));
  return record(symbol('ocapn-peer'), [symbol(n.transport), n.designator, H]);
}
export function sturdyRefToSyrup(r: SturdyRef): SyrupRecord {
  checkLocator(r);
  return record(symbol('ocapn-sturdyref'), [peerToSyrup(r.peer), copyBytes(r.swissNum)]);
}
export function locatorToSyrup(x: Locator): SyrupRecord {
  return x.kind === 'peer' ? peerToSyrup(x) : sturdyRefToSyrup(x);
}

export function peerFromSyrup(v: SyrupValue): PeerLocator {
  if (!isRecord(v)) return fail('NOT_RECORD');
  if (!isSymbol(v.label, 'ocapn-peer')) fail('WRONG_LABEL');
  if (v.fields.length !== 3) fail('WRONG_ARITY');
  const [f0, f1, f2] = v.fields;
  if (typeof f0 !== 'symbol') return fail('BAD_FIELD_TYPE');
  const name = Symbol.keyFor(f0);
  if (name === undefined) return fail('BAD_FIELD_TYPE');
  if (!transportOk(name)) fail('BAD_TRANSPORT');
  if (typeof f1 !== 'string') return fail('BAD_FIELD_TYPE');
  if (!designatorOk(f1)) fail('BAD_DESIGNATOR');
  if (f2 === undefined) return fail('WRONG_ARITY');
  let hints: Hints;
  if (f2 === false) hints = false;
  else {
    if (!isStruct(f2)) return fail('BAD_FIELD_TYPE');
    const es = f2.entries;
    if (es.length > 32) fail('TOO_MANY_HINTS');
    const seen = new Set<string>();
    const out: HintEntry[] = [];
    for (const [k, val] of es) {
      if (typeof k !== 'string' || !hintKeyOk(k)) return fail('BAD_HINT');
      if (typeof val !== 'string' || !hintValueOk(val)) return fail('BAD_HINT');
      if (seen.has(k)) fail('DUPLICATE_HINT');
      seen.add(k);
      out.push([k, val]);
    }
    hints = out;
  }
  return normPeer({ kind: 'peer', transport: name, designator: f1, hints });
}

export function sturdyRefFromSyrup(v: SyrupValue): SturdyRef {
  if (!isRecord(v)) return fail('NOT_RECORD');
  if (!isSymbol(v.label, 'ocapn-sturdyref')) fail('WRONG_LABEL');
  if (v.fields.length !== 2) fail('WRONG_ARITY');
  const [f0, f1] = v.fields;
  if (f0 === undefined) return fail('WRONG_ARITY');
  const peer = peerFromSyrup(f0);
  if (!(f1 instanceof Uint8Array)) return fail('BAD_FIELD_TYPE');
  if (f1.byteLength > 1024) fail('BAD_SWISS');
  return normRef({ kind: 'sturdyref', peer, swissNum: f1 });
}

// ---------- Hand-written Syrup encoder for locator records (LOC-SYR-3) ----------

const ascii = (s: string): number[] => Array.from(s, (c) => c.charCodeAt(0));
function encString(s: string, tag: string): number[] {
  const b = utf8(s);
  return [...ascii(String(b.length) + tag), ...b];
}
function encPeerBytes(n: PeerLocator): number[] {
  const out = [0x3c, ...encString('ocapn-peer', "'"), ...encString(n.transport, "'"), ...encString(n.designator, '"')];
  if (n.hints === false) out.push(0x66);
  else {
    const es = n.hints.map(([k, v]) => ({ k: Uint8Array.from(encString(k, '"')), v: encString(v, '"') }));
    es.sort((a, b) => cmpBytes(a.k, b.k));
    out.push(0x7b);
    for (const e of es) out.push(...e.k, ...e.v);
    out.push(0x7d);
  }
  out.push(0x3e);
  return out;
}
/** The Syrup bytes LOC-SYR-1..3 give for a valid locator. */
export function refEncode(x: Locator): Uint8Array {
  checkLocator(x);
  if (x.kind === 'peer') return Uint8Array.from(encPeerBytes(normPeer(x)));
  const n = normRef(x);
  return Uint8Array.from([
    0x3c, ...encString('ocapn-sturdyref', "'"), ...encPeerBytes(n.peer),
    ...ascii(String(n.swissNum.length) + ':'), ...n.swissNum, 0x3e,
  ]);
}

// ---------- URI form ----------

const UNRES = /^[A-Za-z0-9\-._~]$/;
const isU = (c: string): boolean => UNRES.test(c);
const isSD = (c: string): boolean => "!$&'()*+,;=".includes(c) && c.length === 1;

export function PE(s: string): string {
  let out = '';
  for (const b of utf8(s)) {
    const c = String.fromCharCode(b);
    out += isU(c) ? c : '%' + b.toString(16).toUpperCase().padStart(2, '0');
  }
  return out;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export function B64U(b: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 3 <= b.length; i += 3) {
    const n = (b[i]! << 16) | (b[i + 1]! << 8) | b[i + 2]!;
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]! + B64[n & 63]!;
  }
  const r = b.length - i;
  if (r === 1) {
    const n = b[i]! << 16;
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]!;
  } else if (r === 2) {
    const n = (b[i]! << 16) | (b[i + 1]! << 8);
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]!;
  }
  return out;
}
export function B64D(g: string): Uint8Array {
  const vals: number[] = [];
  for (const c of g) {
    const v = B64.indexOf(c);
    if (v < 0 || c.length !== 1) fail('BAD_SWISS');
    vals.push(v);
  }
  if (g.length % 4 === 1) fail('BAD_SWISS');
  const last = vals[vals.length - 1];
  if (g.length % 4 === 2 && last !== undefined && (last & 15) !== 0) fail('BAD_SWISS');
  if (g.length % 4 === 3 && last !== undefined && (last & 3) !== 0) fail('BAD_SWISS');
  const out: number[] = [];
  let acc = 0;
  let bits = 0;
  for (const v of vals) {
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((acc >> bits) & 255);
      acc &= (1 << bits) - 1;
    }
  }
  return Uint8Array.from(out);
}

function Q(h: Hints): string {
  if (h === false) return '';
  return '?' + h.map(([k, v]) => PE(k) + '=' + PE(v)).join('&');
}

export function formatUri(x: Locator): string {
  checkLocator(x);
  if (x.kind === 'peer') {
    const n = normPeer(x);
    return 'ocapn://' + PE(n.designator) + '.' + PE(n.transport) + Q(n.hints);
  }
  const r = normRef(x);
  return 'ocapn://' + PE(r.peer.designator) + '.' + PE(r.peer.transport) + '/s/' + B64U(r.swissNum) + Q(r.peer.hints);
}

const HEX = '0123456789abcdefABCDEF';
function PD(s: string, plus: boolean): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === '%') {
      const a = s[i + 1];
      const b = s[i + 2];
      if (a === undefined || b === undefined || !HEX.includes(a) || !HEX.includes(b)) fail('BAD_PERCENT');
      out.push(parseInt(s.slice(i + 1, i + 3), 16));
      i += 2;
    } else if (plus && c === '+') out.push(0x20);
    else out.push(c.charCodeAt(0));
  }
  return Uint8Array.from(out);
}
function UD(b: Uint8Array): string {
  const s = utf8Decode(b);
  if (s === null) return fail('BAD_UTF8');
  return s;
}
function lowerAscii(s: string): string {
  let out = '';
  for (const c of s) {
    const x = c.charCodeAt(0);
    out += x >= 0x41 && x <= 0x5a && c.length === 1 ? String.fromCharCode(x + 32) : c;
  }
  return out;
}

export function parseUri(uri: string): Locator {
  if (uri.length > 131072) fail('URI_TOO_LONG');
  if (uri.length < 8 || lowerAscii(uri.slice(0, 8)) !== 'ocapn://') fail('BAD_SCHEME');
  const R = uri.slice(8);
  if (R.includes('#')) fail('FRAGMENT');
  const qi = R.indexOf('?');
  const P = qi >= 0 ? R.slice(0, qi) : R;
  const Qs = qi >= 0 ? R.slice(qi + 1) : null;
  const si = P.indexOf('/');
  const A = si >= 0 ? P.slice(0, si) : P;
  const T = si >= 0 ? P.slice(si) : '';
  for (let i = 0; i < A.length; i++) {
    const c = A[i]!;
    if (!(isU(c) || isSD(c) || c === '%')) fail('BAD_CHAR');
  }
  const dot = A.lastIndexOf('.');
  if (dot < 0) fail('MISSING_SEPARATOR');
  const transport = UD(PD(A.slice(dot + 1), false));
  if (!transportOk(transport)) fail('BAD_TRANSPORT');
  const designator = UD(PD(A.slice(0, dot), false));
  if (!designatorOk(designator)) fail('BAD_DESIGNATOR');
  let swiss: Uint8Array | null = null;
  if (T !== '') {
    if (!T.startsWith('/s/')) fail('BAD_PATH');
    const G = T.slice(3);
    if (G.includes('/')) fail('BAD_PATH');
    swiss = B64D(G);
    if (swiss.length > 1024) fail('BAD_SWISS');
  }
  let hints: Hints;
  if (Qs === null) hints = false;
  else if (Qs === '') hints = [];
  else {
    for (let i = 0; i < Qs.length; i++) {
      const c = Qs[i]!;
      if (!(isU(c) || isSD(c) || ':@/?%'.includes(c))) fail('BAD_CHAR');
    }
    const pairs = Qs.split('&');
    if (pairs.length > 32) fail('TOO_MANY_HINTS');
    const seen = new Set<string>();
    const out: HintEntry[] = [];
    for (const pair of pairs) {
      const eq = pair.indexOf('=');
      if (eq < 0) fail('BAD_QUERY');
      const k = UD(PD(pair.slice(0, eq), true));
      const v = UD(PD(pair.slice(eq + 1), true));
      if (!hintKeyOk(k)) fail('BAD_HINT');
      if (!hintValueOk(v)) fail('BAD_HINT');
      if (seen.has(k)) fail('DUPLICATE_HINT');
      seen.add(k);
      out.push([k, v]);
    }
    hints = out;
  }
  const peer = normPeer({ kind: 'peer', transport, designator, hints });
  if (swiss === null) return peer;
  return Object.freeze({ kind: 'sturdyref', peer, swissNum: swiss });
}

// ---------- Identity ----------

export function samePeer(a: PeerLocator, b: PeerLocator): boolean {
  checkPeer(a);
  checkPeer(b);
  return a.transport === b.transport && a.designator === b.designator;
}
export function peerKey(p: PeerLocator): string {
  checkPeer(p);
  return 'ocapn://' + PE(p.designator) + '.' + PE(p.transport);
}

export const ref: Api = {
  LOCATOR_LIMITS: LIMITS,
  LocatorError: RefError,
  peerLocator,
  sturdyRef,
  peerToSyrup,
  sturdyRefToSyrup,
  locatorToSyrup,
  peerFromSyrup,
  sturdyRefFromSyrup,
  formatUri,
  parseUri,
  samePeer,
  peerKey,
};
