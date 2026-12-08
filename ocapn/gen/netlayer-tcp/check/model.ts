// Reference model of the netlayer-tcp rules (a helper module, not a check).
// Written from the node alone; it uses the locators and messages units only
// through their contracts, as the requirements themselves do (TCP-LISTEN-1 step 3
// and 4 and TCP-DIAL-1 step 2 are stated in terms of those contracts).
import { createFrameDecoder, MessageError, frame, type Op, type FrameDecoderOptions } from '../../messages/index.ts';
import { peerLocator, peerKey, LocatorError, type PeerLocator, type HintEntry } from '../../locators/index.ts';
import type { TcpErrorCode } from '../index.ts';

export const TRANSPORT = 'tcp-testing-only';

// ---------- PRNG (deterministic, fixed seeds) ----------

/** mulberry32 */
export class Prng {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n: number): number { return Math.floor(this.next() * n); }
  pick<T>(xs: readonly T[]): T {
    const k = this.int(xs.length);
    for (const [i, x] of xs.entries()) if (i === k) return x;
    throw new Error('pick from an empty list');
  }
  bool(p = 0.5): boolean { return this.next() < p; }
}

// ---------- listenTcp option faults (TCP-LISTEN-1, steps 1 to 4) ----------

export type ListenFault =
  | { readonly kind: 'RangeError' }
  | { readonly kind: 'BAD_LOCATION'; readonly causeCode: string }
  | { readonly kind: 'none' };

export interface ListenArgs {
  readonly host: string;
  readonly port: number;
  readonly designator: string;
  readonly frameOptions?: FrameDecoderOptions;
}

export function listenFault(o: ListenArgs): ListenFault {
  if (typeof o.port !== 'number' || !Number.isInteger(o.port) || o.port < 0 || o.port > 65535) return { kind: 'RangeError' };
  if (o.host === '') return { kind: 'RangeError' };
  try {
    createFrameDecoder(() => undefined, o.frameOptions);
  } catch (e) {
    if (e instanceof RangeError) return { kind: 'RangeError' };
    throw e;
  }
  try {
    peerLocator(TRANSPORT, o.designator, [['host', o.host], ['port', '1']]);
  } catch (e) {
    if (e instanceof LocatorError) return { kind: 'BAD_LOCATION', causeCode: e.code };
    throw e;
  }
  return { kind: 'none' };
}

// ---------- connect faults (TCP-DIAL-1) ----------

export interface DialFault {
  readonly code: TcpErrorCode | null;
  /** For BAD_LOCATION: the LocatorError code peerKey threw. */
  readonly causeCode?: string;
}

function hint(peer: PeerLocator, key: string): string | undefined {
  if (peer.hints === false) return undefined;
  const h = peer.hints.find((e) => e[0] === key);
  return h === undefined ? undefined : h[1];
}

/** The first fault of TCP-DIAL-1 steps 2 to 7 (step 1, a closed netlayer, is the caller's). */
export function dialFault(peer: PeerLocator): DialFault {
  try {
    peerKey(peer);
  } catch (e) {
    if (e instanceof LocatorError) return { code: 'BAD_LOCATION', causeCode: e.code };
    throw e;
  }
  if (peer.transport !== TRANSPORT) return { code: 'WRONG_TRANSPORT' };
  const host = hint(peer, 'host');
  const port = hint(peer, 'port');
  if (host === undefined) return { code: 'MISSING_HINT' };
  if (port === undefined) return { code: 'MISSING_HINT' };
  if (host === '') return { code: 'BAD_HINT' };
  if (!/^[1-9][0-9]*$/.test(port) || Number(port) > 65535) return { code: 'BAD_HINT' };
  return { code: null };
}

/** Random locators for the TCP-DIAL-1 property: `port` is the placeholder for a reachable port. */
export function randomDialLocator(r: Prng, port: number): PeerLocator {
  const transports = [TRANSPORT, TRANSPORT, TRANSPORT, 'onion', 'TCP-testing-only', 'tcp-testing-only ', 'tcp.x', '', 'tcp-testing-onl'];
  const designators = ['d', 'peer-1', 'a2ef69ddd5f84840970612ff660f5058', '', 'x'.repeat(1025)];
  const hosts = ['127.0.0.1', '127.0.0.1', '', 'x'.repeat(1025)];
  const ports = [String(port), String(port), '0', '65536', '080', '+80', ' 80', '', '8e1', '١', '-1', '99999999999999999999', '65535x', 'x'];
  const otherKeys = ['Host', 'PORT', 'x', 'host ', 'via', 'port '];
  const entries: HintEntry[] = [];
  if (r.bool(0.85)) entries.push(['host', r.pick(hosts)]);
  if (r.bool(0.85)) entries.push(['port', r.pick(ports)]);
  const extra = r.int(3);
  for (let i = 0; i < extra; i++) entries.push([r.pick(otherKeys), r.pick(['1', '', 'y', '127.0.0.1'])]);
  if (r.bool(0.08) && entries.length > 0) entries.push(entries[0]!);
  for (let i = entries.length - 1; i > 0; i--) {
    const j = r.int(i + 1);
    const t = entries[i]!; entries[i] = entries[j]!; entries[j] = t;
  }
  const hints = entries.length === 0 && r.bool() ? false : entries;
  // A literal object: the locators contract validates it in peerKey (TCP-DIAL-1 step 2).
  return { kind: 'peer', transport: r.pick(transports), designator: r.pick(designators), hints };
}

/** Random listenTcp options for the TCP-LISTEN-1 property; valid ones bind port 0 on 127.0.0.1. */
export function randomListenArgs(r: Prng): ListenArgs {
  const ports = [0, 0, 0, -0, -1, 65536, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 2 ** 53, -0.5, 1e10];
  const hosts = ['127.0.0.1', '127.0.0.1', '127.0.0.1', '', '\uD800', 'x'.repeat(1025)];
  const designators = ['d', 'peer-1', '', 'x'.repeat(1024), 'x'.repeat(1025), '\uDC00'];
  const frameOpts: ReadonlyArray<FrameDecoderOptions | undefined> = [
    undefined, undefined, {}, { maxFrameBytes: 0 }, { maxFrameBytes: 1 }, { maxFrameBytes: 2 ** 30 },
    { maxFrameBytes: 2 ** 30 + 1 }, { maxFrameBytes: 1.5 }, { maxDepth: -1 }, { maxDepth: 0 }, { maxDepth: 1000 },
    { maxDepth: 1001 }, { maxIntegerDigits: 0 }, { maxIntegerDigits: 1 }, { maxIntegerDigits: 100000 },
    { maxIntegerDigits: 100001 }, { maxFrameBytes: Number.NaN },
  ];
  const fo = r.pick(frameOpts);
  const base = { host: r.pick(hosts), port: r.pick(ports), designator: r.pick(designators) };
  return fo === undefined ? base : { ...base, frameOptions: fo };
}

// ---------- One inbound connection fed by a plain peer (TCP-RECV-*, TCP-END-1, TCP-DET-1) ----------

/** What the embedder's onOp does at one op index (0-based): end the connection. */
export type OpAction = { readonly at: number; readonly kind: 'throw' | 'close' } | null;

export interface StreamOutcome {
  readonly ops: readonly Op[];
  /** The code of the MessageError given to onFrameError, if any (one at most). */
  readonly fe: readonly string[];
  readonly reason: 'end' | 'truncated' | 'frame-error' | 'handler-error' | 'local';
  readonly pending?: number;
  readonly code?: string;
}

/** What TCP-RECV-1/2/4/6 and TCP-END-1 predict when a peer sends `bytes` and then
 *  end of stream, using one frame decoder of the messages contract as the oracle
 *  (whose deliveries and error do not depend on chunking). */
export function expectedStream(bytes: Uint8Array, options: FrameDecoderOptions | undefined, action: OpAction, hasOnFrameError: boolean): StreamOutcome {
  const ops: Op[] = [];
  const state: { ended: StreamOutcome | null } = { ended: null };
  const dec = createFrameDecoder((op) => {
    if (state.ended !== null) return;
    ops.push(op);
    if (action !== null && action.at === ops.length - 1) {
      state.ended = { ops: [], fe: [], reason: action.kind === 'throw' ? 'handler-error' : 'local' };
    }
  }, options);
  let err: MessageError | null = null;
  try {
    dec.push(bytes);
  } catch (e) {
    if (!(e instanceof MessageError)) throw e;
    err = e;
  }
  const endedNow = state.ended;
  if (endedNow !== null) return { ...endedNow, ops };
  if (err !== null) return { ops, fe: hasOnFrameError ? [err.code] : [], reason: 'frame-error', code: err.code };
  if (dec.pending === 0) return { ops, fe: [], reason: 'end' };
  return { ops, fe: [], reason: 'truncated', pending: dec.pending };
}

const POOL: readonly Op[] = [
  { type: 'op:abort', reason: 'bye' },
  { type: 'op:abort', reason: '' },
  { type: 'op:abort', reason: 'hé\u{1F600}' },
  { type: 'op:gc-answers', answerPositions: [3] },
  { type: 'op:gc-answers', answerPositions: [] },
  { type: 'op:gc-answers', answerPositions: [0, 1, 9007199254740991] },
  { type: 'op:deliver', to: { type: 'desc:export', position: 0 }, args: ['hi'], answerPos: false, resolveMe: false },
  { type: 'op:deliver', to: { type: 'desc:answer', position: 7 }, args: [new Uint8Array([0, 58, 255]), 5n, true], answerPos: 4, resolveMe: { type: 'desc:import-promise', position: 2 } },
];

/** A random byte stream: frames from a pool, then perhaps a faulty or unfinished tail. */
export function randomStream(r: Prng): Uint8Array {
  const parts: Uint8Array[] = [];
  const n = r.int(6);
  for (let i = 0; i < n; i++) parts.push(frame(r.pick(POOL)));
  const tail = r.int(7);
  const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
  if (tail === 1) {
    const f = frame(r.pick(POOL));
    parts.push(f.subarray(0, 1 + r.int(f.length - 1)));
  } else if (tail === 2) {
    parts.push(enc(r.pick(['x', '1:t', '0:', '012:', '12:<5\'op:zz1"x>', ':', '-1:', '1:1', '3:abc'])));
  } else if (tail === 3) {
    const alphabet = '0123456789:<>\'"x';
    let s = '';
    const len = 1 + r.int(8);
    for (let i = 0; i < len; i++) s += alphabet[r.int(alphabet.length)];
    parts.push(enc(s));
  } else if (tail === 4) {
    parts.push(enc(r.pick(['268435457:', '99999999999:'])));
  }
  if (r.bool(0.2) && tail >= 2 && tail <= 4) parts.push(frame(r.pick(POOL)));
  let len = 0;
  for (const p of parts) len += p.length;
  const out = new Uint8Array(len);
  let k = 0;
  for (const p of parts) { out.set(p, k); k += p.length; }
  return out;
}

/** Random split points of `n` bytes into at most `max` + 1 non-empty pieces. */
export function randomSplits(r: Prng, n: number, max: number): number[] {
  const cuts = new Set<number>();
  const k = r.int(max + 1);
  for (let i = 0; i < k && n > 1; i++) cuts.add(1 + r.int(n - 1));
  return [...cuts].sort((a, b) => a - b);
}
