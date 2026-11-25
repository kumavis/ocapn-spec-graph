// The out-of-band `ocapn://` URI form (LOC-URIF-*, LOC-URIP-*).

import { fail, LOCATOR_LIMITS } from './errors.ts';
import {
  AUTHORITY_T,
  QUERY_T,
  SEGMENT_T,
  allIn,
  percentDecode,
  percentEncodeBytes,
  percentEncodeString,
  utf8DecodeStrict,
} from './text.ts';
import {
  HintCollector,
  checkDesignator,
  checkHintCount,
  checkHintKey,
  checkHintValue,
  checkSwiss,
  checkTransport,
  makePeer,
  makeSturdy,
  normalizeLocator,
} from './validate.ts';
import type { Hints, Locator, PeerLocator } from './types.ts';

// req: LOC-URIF-2 — Q(false) = Q([]) = '', else '?' + PE(k)=PE(v) joined by '&'
function queryOf(h: Hints): string {
  if (h === false || h.length === 0) return '';
  const parts: string[] = [];
  for (const [k, v] of h) parts.push(percentEncodeString(k) + '=' + percentEncodeString(v));
  return '?' + parts.join('&');
}

// req: LOC-URIF-2, LOC-ID-2 — 'ocapn://' + PE(designator) + '.' + transport
export function authorityUri(n: PeerLocator): string {
  return 'ocapn://' + percentEncodeString(n.designator) + '.' + n.transport;
}

// req: LOC-URIF-4 — output alphabet follows from PE and the transport rule
export function formatUri(loc: Locator): string {
  const n = normalizeLocator(loc);
  if (n.kind === 'peer') return authorityUri(n) + queryOf(n.hints);
  // req: LOC-URIF-3
  return authorityUri(n.peer) + '/s/' + percentEncodeBytes(n.swissNum) + queryOf(n.peer.hints);
}

const SCHEME = 'ocapn://';

// req: LOC-URIP-14 — checks run in the fixed order 1, 2, 3, 5, 6, 7, 10, 11, 13
export function parseUri(uri: string): Locator {
  // req: LOC-URIP-1 — O(1) rejection before any character is examined
  if (uri.length > LOCATOR_LIMITS.maxUriLength) fail('URI_TOO_LONG', 'URI longer than maxUriLength');

  // req: LOC-URIP-2 — ASCII case-insensitive, only A-Z folded
  if (uri.length < SCHEME.length) fail('BAD_SCHEME', 'URI does not start with ocapn://');
  for (let i = 0; i < SCHEME.length; i++) {
    let c = uri.charCodeAt(i);
    if (c >= 0x41 && c <= 0x5a) c += 0x20;
    if (c !== SCHEME.charCodeAt(i)) fail('BAD_SCHEME', 'URI does not start with ocapn://');
  }
  const rest = uri.slice(SCHEME.length);

  // req: LOC-URIP-3
  if (rest.includes('#')) fail('FRAGMENT', 'URI has a fragment');

  // req: LOC-URIP-4 — P / Q at the first '?', A / T at the first '/' of P
  const qi = rest.indexOf('?');
  const p = qi < 0 ? rest : rest.slice(0, qi);
  const q = qi < 0 ? '' : rest.slice(qi + 1);
  const si = p.indexOf('/');
  const authority = si < 0 ? p : p.slice(0, si);
  const path = si < 0 ? '' : p.slice(si);

  // req: LOC-URIP-5
  if (!allIn(authority, AUTHORITY_T)) fail('BAD_CHAR', 'invalid character in authority');

  // req: LOC-URIP-6 — split at the last raw '.'
  const dot = authority.lastIndexOf('.');
  if (dot < 0) fail('MISSING_SEPARATOR', 'authority has no "." separator');
  const draw = authority.slice(0, dot);
  const traw = authority.slice(dot + 1);

  // req: LOC-URIP-7 — verbatim, no percent-decoding
  checkTransport(traw);

  // req: LOC-URIP-10 — PD (plus is literal), then UD, then LOC-VAL-2
  const designator = utf8DecodeStrict(percentDecode(draw, false));
  checkDesignator(designator);

  // req: LOC-URIP-11
  let swiss: Uint8Array | undefined;
  if (path !== '') {
    if (!path.startsWith('/s/')) fail('BAD_PATH', 'path is not /s/<swiss>');
    const seg = path.slice(3);
    if (seg.includes('/')) fail('BAD_PATH', 'swiss segment contains "/"');
    if (!allIn(seg, SEGMENT_T)) fail('BAD_CHAR', 'invalid character in swiss segment');
    const bytes = percentDecode(seg, false);
    checkSwiss(bytes);
    swiss = bytes;
  }

  // req: LOC-URIP-12 — no query, or an empty one, means hints false
  let hints: Hints = false;
  if (q !== '') {
    // req: LOC-URIP-13
    if (!allIn(q, QUERY_T)) fail('BAD_CHAR', 'invalid character in query');
    let amps = 0;
    for (let i = 0; i < q.length; i++) if (q.charCodeAt(i) === 0x26) amps++;
    checkHintCount(amps + 1);
    const col = new HintCollector();
    for (const pair of q.split('&')) {
      const eq = pair.indexOf('=');
      if (eq < 0) fail('BAD_QUERY', 'query pair has no "="');
      const key = utf8DecodeStrict(percentDecode(pair.slice(0, eq), true));
      const value = utf8DecodeStrict(percentDecode(pair.slice(eq + 1), true));
      checkHintKey(key);
      checkHintValue(value);
      col.add(key, value);
    }
    hints = col.finish();
  }

  // req: LOC-URIP-15 — the normal form; a peer iff the path is empty
  const peer = makePeer(traw, designator, hints);
  return swiss === undefined ? peer : makeSturdy(peer, swiss);
}
