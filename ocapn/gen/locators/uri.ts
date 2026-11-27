// Out-of-band form: `ocapn://` URIs. The grammar is this node's own
// (LOC-URIF-*, LOC-URIP-*); no URL library is used.

import { b64d, b64u } from './base64url.ts';
import { fail, LOCATOR_LIMITS } from './errors.ts';
import { utf8 } from './text.ts';
import {
  checkDesignator,
  checkHintKey,
  checkHintValue,
  checkSwiss,
  checkTransport,
  normalPeer,
  normalSturdyRef,
  validPeer,
  validSturdyRef,
} from './values.ts';
import type { HintEntry, Hints, Locator, PeerLocator } from './values.ts';

// ---------- formatting ----------

const HEX = '0123456789ABCDEF';

function isUnreservedCode(c: number): boolean {
  return (
    (c >= 0x41 && c <= 0x5a) || // A-Z
    (c >= 0x61 && c <= 0x7a) || // a-z
    (c >= 0x30 && c <= 0x39) || // 0-9
    c === 0x2d || c === 0x2e || c === 0x5f || c === 0x7e // - . _ ~
  );
}

// req: LOC-URIF-1 — one text per byte value, upper-case hex
const PE_TABLE: readonly string[] = Array.from({ length: 256 }, (_, b) =>
  isUnreservedCode(b) ? String.fromCharCode(b) : '%' + HEX[b >> 4]! + HEX[b & 15]!,
);

// req: LOC-URIF-1
export function pe(s: string): string {
  const bytes = utf8(s);
  const parts: string[] = new Array<string>(bytes.length);
  for (let i = 0; i < bytes.length; i++) parts[i] = PE_TABLE[bytes[i]!]!;
  return parts.join('');
}

// req: LOC-URIF-2
function q(h: Hints): string {
  if (h === false) return '';
  return '?' + h.map((e) => pe(e[0]) + '=' + pe(e[1])).join('&');
}

function authority(p: PeerLocator): string {
  return 'ocapn://' + pe(p.designator) + '.' + pe(p.transport);
}

// req: LOC-URIF-2, LOC-URIF-3, LOC-URIF-4, LOC-VAL-8
export function formatUri(loc: Locator): string {
  if (loc.kind === 'peer') {
    const n = validPeer(loc);
    return authority(n) + q(n.hints);
  }
  const r = validSturdyRef(loc);
  return authority(r.peer) + '/s/' + b64u(r.swissNum) + q(r.peer.hints);
}

// req: LOC-ID-2
export function peerKey(peer: PeerLocator): string {
  const n = validPeer(peer);
  return authority(n);
}

// ---------- parsing ----------

// Character classes over ASCII code units.
const U = 1;
const SD = 2;
const EXTRA_Q = 4; // ':' '@' '/' '?'
const PCT = 8;
const CLASS: Uint8Array = (() => {
  const t = new Uint8Array(128);
  for (let c = 0; c < 128; c++) if (isUnreservedCode(c)) t[c] = U;
  for (const ch of "!$&'()*+,;=") t[ch.charCodeAt(0)] = SD;
  for (const ch of ':@/?') t[ch.charCodeAt(0)] = EXTRA_Q;
  t[0x25] = PCT;
  return t;
})();

function allIn(s: string, mask: number): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 128 || (CLASS[c]! & mask) === 0) return false;
  }
  return true;
}

function hexVal(c: number): number {
  if (c >= 0x30 && c <= 0x39) return c - 0x30;
  if (c >= 0x41 && c <= 0x46) return c - 0x41 + 10;
  if (c >= 0x61 && c <= 0x66) return c - 0x61 + 10;
  return -1;
}

// req: LOC-URIP-8
function pd(s: string, plusIsSpace: boolean): Uint8Array {
  const out = new Uint8Array(s.length);
  let o = 0;
  const n = s.length;
  for (let i = 0; i < n; i++) {
    const c = s.charCodeAt(i);
    if (c === 0x25) {
      const hi = i + 1 < n ? hexVal(s.charCodeAt(i + 1)) : -1;
      const lo = i + 2 < n ? hexVal(s.charCodeAt(i + 2)) : -1;
      if (hi < 0 || lo < 0) fail('BAD_PERCENT', 'bad percent escape');
      out[o++] = (hi << 4) | lo;
      i += 2;
    } else if (plusIsSpace && c === 0x2b) {
      out[o++] = 0x20;
    } else {
      // Only ASCII reaches here (LOC-URIP-5, LOC-URIP-13 step 1).
      out[o++] = c;
    }
  }
  return out.subarray(0, o);
}

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

// req: LOC-URIP-9
function ud(bytes: Uint8Array): string {
  try {
    return decoder.decode(bytes);
  } catch {
    return fail('BAD_UTF8', 'ill-formed UTF-8');
  }
}

const SCHEME = 'ocapn://';

// req: LOC-URIP-14 — the order of the steps below is the check order
// req: LOC-URIP-15, LOC-LIM-2
export function parseUri(uri: string): Locator {
  // req: LOC-URIP-1
  if (uri.length > LOCATOR_LIMITS.maxUriLength) fail('URI_TOO_LONG', 'URI too long');

  // req: LOC-URIP-2
  if (uri.length < 8) fail('BAD_SCHEME', 'missing ocapn:// scheme');
  for (let i = 0; i < 8; i++) {
    let c = uri.charCodeAt(i);
    if (c >= 0x41 && c <= 0x5a) c += 0x20;
    if (c !== SCHEME.charCodeAt(i)) fail('BAD_SCHEME', 'missing ocapn:// scheme');
  }
  const r = uri.slice(8);

  // req: LOC-URIP-3
  if (r.indexOf('#') !== -1) fail('FRAGMENT', 'fragments are not allowed');

  // req: LOC-URIP-4
  const qi = r.indexOf('?');
  const p = qi === -1 ? r : r.slice(0, qi);
  const query = qi === -1 ? undefined : r.slice(qi + 1);
  const si = p.indexOf('/');
  const a = si === -1 ? p : p.slice(0, si);
  const t = si === -1 ? '' : p.slice(si);

  // req: LOC-URIP-5
  if (!allIn(a, U | SD | PCT)) fail('BAD_CHAR', 'invalid character in authority');

  // req: LOC-URIP-6
  const dot = a.lastIndexOf('.');
  if (dot === -1) fail('MISSING_SEPARATOR', 'authority has no "."');
  const dRaw = a.slice(0, dot);
  const tRaw = a.slice(dot + 1);

  // req: LOC-URIP-7
  const transport = ud(pd(tRaw, false));
  checkTransport(transport);

  // req: LOC-URIP-10
  const designator = ud(pd(dRaw, false));
  checkDesignator(designator);

  // req: LOC-URIP-11
  let swiss: Uint8Array | undefined;
  if (t !== '') {
    if (!t.startsWith('/s/')) fail('BAD_PATH', 'path must be /s/<swiss>');
    const g = t.slice(3);
    if (g.indexOf('/') !== -1) fail('BAD_PATH', 'path must be /s/<swiss>');
    swiss = b64d(g);
    checkSwiss(swiss);
  }

  // req: LOC-URIP-12, LOC-URIP-13
  let hints: Hints;
  if (query === undefined) {
    hints = false;
  } else if (query === '') {
    hints = [];
  } else {
    hints = parseQuery(query);
  }

  const peer = normalPeer(transport, designator, hints);
  if (swiss === undefined) return peer;
  return normalSturdyRef(peer, swiss);
}

// req: LOC-URIP-13
function parseQuery(query: string): HintEntry[] {
  // step 1
  if (!allIn(query, U | SD | EXTRA_Q | PCT)) fail('BAD_CHAR', 'invalid character in query');
  // step 2: count pairs before splitting
  let amps = 0;
  for (let i = 0; i < query.length; i++) if (query.charCodeAt(i) === 0x26) amps++;
  if (amps + 1 > LOCATOR_LIMITS.maxHints) fail('TOO_MANY_HINTS', 'too many hints');
  // step 3
  const out: HintEntry[] = [];
  const seen = new Set<string>();
  for (const pair of query.split('&')) {
    const eq = pair.indexOf('=');
    if (eq === -1) fail('BAD_QUERY', 'query pair without "="');
    const key = ud(pd(pair.slice(0, eq), true));
    const value = ud(pd(pair.slice(eq + 1), true));
    checkHintKey(key);
    checkHintValue(value);
    if (seen.has(key)) fail('DUPLICATE_HINT', 'duplicate hint key');
    seen.add(key);
    out.push([key, value]);
  }
  return out;
}
