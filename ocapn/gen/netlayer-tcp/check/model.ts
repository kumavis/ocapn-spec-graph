// Reference model of the node's rules (a helper module, not a check), written
// from spec/nodes/netlayer-tcp.md alone, with the messages and locators
// contracts as the oracles the node names. Also a deterministic PRNG and
// generators of random inputs.

import { createFrameDecoder, frame, MessageError } from '../../messages/index.ts';
import type { Op, FrameDecoderOptions } from '../../messages/index.ts';
import { peerLocator, peerKey, LocatorError } from '../../locators/index.ts';
import type { PeerLocator, HintEntry, Hints } from '../../locators/index.ts';

export const TRANSPORT = 'tcp-testing-only';

// ---------- PRNG ----------

export class Prng {
  #s: number;
  constructor(seed: number) { this.#s = (seed >>> 0) ^ 0x9e3779b9; }
  /** mulberry32 */
  next(): number {
    this.#s = (this.#s + 0x6d2b79f5) >>> 0;
    let t = this.#s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n: number): number { return Math.floor(this.next() * n); }
  range(lo: number, hi: number): number { return lo + this.int(hi - lo + 1); }
  pick<T>(xs: readonly T[]): T {
    if (xs.length === 0) throw new Error('pick from empty list');
    return xs[this.int(xs.length)]!;
  }
  bool(p = 0.5): boolean { return this.next() < p; }
  str(alphabet: string, lo: number, hi: number): string {
    const n = this.range(lo, hi);
    let s = '';
    for (let i = 0; i < n; i++) s += alphabet[this.int(alphabet.length)];
    return s;
  }
}

// ---------- listenTcp (TCP-LISTEN-1) ----------

export interface ListenInput {
  readonly host: string;
  readonly port: number;
  readonly designator: string;
  readonly frameOptions?: FrameDecoderOptions;
}

export type ListenPrediction =
  | { readonly kind: 'RangeError' }
  | { readonly kind: 'BAD_LOCATION'; readonly causeCode: string }
  | { readonly kind: 'bind' };

/** The first fault of TCP-LISTEN-1 items 1 to 4, or 'bind' when Node is asked to listen. */
export function listenModel(o: ListenInput): ListenPrediction {
  if (typeof o.port !== 'number' || !Number.isInteger(o.port) || o.port < 0 || o.port > 65535) {
    return { kind: 'RangeError' };
  }
  if (o.host === '') return { kind: 'RangeError' };
  try {
    createFrameDecoder(() => undefined, o.frameOptions);
  } catch {
    return { kind: 'RangeError' };
  }
  try {
    peerLocator(TRANSPORT, o.designator, [['host', o.host], ['port', '1']]);
  } catch (e) {
    if (e instanceof LocatorError) return { kind: 'BAD_LOCATION', causeCode: e.code };
    throw e;
  }
  return { kind: 'bind' };
}

// ---------- connect (TCP-DIAL-1) ----------

function hintValue(hints: Hints, key: string): string | undefined {
  if (hints === false) return undefined;
  for (const [k, v] of hints) if (k === key) return v;
  return undefined;
}

/** The code `connect` rejects with by TCP-DIAL-1, or null when it dials. */
export function dialModel(peer: PeerLocator, netlayerClosed: boolean): string | null {
  if (netlayerClosed) return 'NETLAYER_CLOSED';
  try { peerKey(peer); } catch { return 'BAD_LOCATION'; }
  if (peer.transport !== TRANSPORT) return 'WRONG_TRANSPORT';
  const host = hintValue(peer.hints, 'host');
  if (host === undefined) return 'MISSING_HINT';
  const port = hintValue(peer.hints, 'port');
  if (port === undefined) return 'MISSING_HINT';
  if (host === '') return 'BAD_HINT';
  if (!/^[1-9][0-9]*$/.test(port) || Number(port) > 65535) return 'BAD_HINT';
  return null;
}

/** A random locator-shaped value; `goodPort` is a port that is listening. */
export function randomPeer(r: Prng, goodPort: number): PeerLocator {
  const transport = r.pick([TRANSPORT, TRANSPORT, TRANSPORT, 'onion', 'TCP-testing-only', 'tcp.x', 'tcp-testing-onl']);
  const designator = r.pick(['d', 'peer-1', 'x'.repeat(1025), 'other', 'd']);
  let hints: Hints;
  if (r.bool(0.1)) {
    hints = false;
  } else {
    const entries: HintEntry[] = [];
    const hostChoice = r.int(8);
    if (hostChoice <= 4) entries.push(['host', '127.0.0.1']);
    else if (hostChoice === 5) entries.push(['host', '']);
    else if (hostChoice === 6) entries.push(['Host', '127.0.0.1']);
    const g = String(goodPort);
    const ports = [g, g, g, g, g, g, g, g, '0', '65536', '080', '+80', ' 80', '', '8e1', '١', 'x'];
    if (r.int(12) < 11) entries.push(['port', r.pick(ports)]);
    if (r.bool(0.2)) entries.push(['extra', r.pick(['1', 'y', ''])]);
    if (r.bool(0.05)) entries.push(['bad', '\uD800']);
    if (r.bool(0.03)) entries.push(['host', '127.0.0.1']);
    // shuffle: hint order is irrelevant to the locators contract
    for (let i = entries.length - 1; i > 0; i--) {
      const j = r.int(i + 1);
      const a = entries[i]!; const b = entries[j]!;
      entries[i] = b; entries[j] = a;
    }
    hints = entries;
  }
  return { kind: 'peer', transport, designator, hints };
}

// ---------- receiving (TCP-RECV-1, TCP-RECV-3, TCP-END-1) ----------

export type ClosePrediction =
  | { readonly reason: 'end' }
  | { readonly reason: 'truncated'; readonly pending: number }
  | { readonly reason: 'frame-error'; readonly code: string };

export interface StreamPrediction {
  readonly ops: Op[];
  /** The close when the peer sends `bytes` then end of stream. */
  readonly close: ClosePrediction;
}

/** What one inbound connection reports when a peer sends `bytes` and then end of stream. */
export function streamModel(bytes: Uint8Array, options?: FrameDecoderOptions): StreamPrediction {
  const ops: Op[] = [];
  const dec = createFrameDecoder((op) => { ops.push(op); }, options);
  try {
    dec.push(bytes);
  } catch (e) {
    if (e instanceof MessageError) return { ops, close: { reason: 'frame-error', code: e.code } };
    throw e;
  }
  return { ops, close: dec.pending === 0 ? { reason: 'end' } : { reason: 'truncated', pending: dec.pending } };
}

// ---------- random operations ----------

const TEXT = 'abcxyz XYZ019:<>"\'[]{}+-';

export function randomOp(r: Prng): Op {
  switch (r.int(6)) {
    case 0: return { type: 'op:abort', reason: r.str(TEXT, 0, 40) };
    case 1: {
      const n = r.int(5);
      const answerPositions: number[] = [];
      for (let i = 0; i < n; i++) answerPositions.push(r.int(1000));
      return { type: 'op:gc-answers', answerPositions };
    }
    case 2: return {
      type: 'op:deliver',
      to: { type: r.bool() ? 'desc:export' : 'desc:answer', position: r.int(100) },
      args: [r.str(TEXT, 0, 10), r.int(1000), r.bool()],
      answerPos: r.bool() ? false : r.int(100),
      resolveMe: r.bool() ? false : { type: 'desc:import-promise', position: r.int(100) },
    };
    case 3: return {
      type: 'op:get', receiver: { type: 'desc:export', position: r.int(100) },
      fieldName: r.str(TEXT, 0, 8), newAnswerPos: r.range(1, 1000),
    };
    case 4: return {
      type: 'op:index', receiver: { type: 'desc:answer', position: r.int(100) },
      index: r.int(50), newAnswerPos: r.range(1, 1000),
    };
    default: return {
      type: 'op:listen', to: { type: 'desc:export', position: r.int(100) },
      resolver: { type: 'desc:import-object', position: r.int(100) }, wantsPartial: r.bool(),
    };
  }
}

/** An op the messages contract rejects (a value out of its range). */
export function randomBadOp(r: Prng): Op {
  switch (r.int(3)) {
    case 0: return { type: 'op:get', receiver: { type: 'desc:export', position: 0 }, fieldName: 'x', newAnswerPos: 0 };
    case 1: return { type: 'op:gc-answers', answerPositions: [-1] };
    default: return { type: 'op:index', receiver: { type: 'desc:export', position: 1.5 }, index: 0, newAnswerPos: 1 };
  }
}

/** frame(op) or the value it throws. */
export function frameOrThrow(op: Op): { ok: true; bytes: Uint8Array } | { ok: false; error: unknown } {
  try { return { ok: true, bytes: frame(op) }; } catch (error) { return { ok: false, error }; }
}

/** Splits bytes into random chunks (at least one byte each). */
export function randomChunks(r: Prng, bytes: Uint8Array, maxChunks: number): Uint8Array[] {
  const cuts = new Set<number>();
  const k = r.int(Math.min(maxChunks, bytes.length));
  for (let i = 0; i < k; i++) cuts.add(r.range(1, Math.max(1, bytes.length - 1)));
  const sorted = [...cuts].filter((c) => c > 0 && c < bytes.length).sort((a, b) => a - b);
  const out: Uint8Array[] = [];
  let prev = 0;
  for (const c of sorted) { out.push(bytes.subarray(prev, c)); prev = c; }
  out.push(bytes.subarray(prev));
  return out.filter((c) => c.length > 0);
}
