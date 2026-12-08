// Test harness for the netlayer-tcp checks (a helper module, not a check).
// Implements the vector notation of the node ("Notation and harness"):
// `rec`, `N(d)`, plain peers, the operations A, B, G and their frames.
// Every wait is on an event and has a timeout that fails the test with a
// message naming what was awaited; every socket and netlayer is closed by
// the scope that made it.

import * as net from 'node:net';
import assert from 'node:assert/strict';
import { listenTcp } from '../index.ts';
import type {
  TcpConnection, CloseInfo, TcpNetlayer, ConnectionHandlers, TcpListenOptions,
} from '../index.ts';
import { frame } from '../../messages/index.ts';
import type { Op, FrameDecoderOptions } from '../../messages/index.ts';
import type { PeerLocator } from '../../locators/index.ts';

export const WAIT_MS = 10_000;

// ---------- waiting ----------

export function within<T>(p: Promise<T>, what: string, ms: number = WAIT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const t = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new assert.AssertionError({ message: `timed out after ${ms} ms waiting for ${what}` }));
    }, ms);
  });
  return Promise.race([p, t]).finally(() => { clearTimeout(timer); });
}

/** A set of predicates re-checked whenever `changed()` is called. */
export class Watch {
  #waiters: { pred: () => boolean; resolve: () => void }[] = [];
  changed(): void {
    const left: { pred: () => boolean; resolve: () => void }[] = [];
    for (const w of this.#waiters) {
      if (w.pred()) w.resolve(); else left.push(w);
    }
    this.#waiters = left;
  }
  until(pred: () => boolean, what: string, ms: number = WAIT_MS): Promise<void> {
    if (pred()) return Promise.resolve();
    const p = new Promise<void>((resolve) => { this.#waiters.push({ pred, resolve }); });
    return within(p, what, ms);
  }
}

/** Resolves after `n` turns of the event loop (setImmediate), never on a timer. */
export async function turns(n: number): Promise<void> {
  for (let i = 0; i < n; i++) await new Promise<void>((r) => { setImmediate(r); });
}

/** Settles a promise into a plain record without letting it reject. */
export async function settle<T>(p: Promise<T>, what: string): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> {
  return within(p.then(
    (value): { ok: true; value: T } => ({ ok: true, value }),
    (error: unknown): { ok: false; error: unknown } => ({ ok: false, error }),
  ), what);
}

// ---------- operations and frames ----------

export const A: Op = { type: 'op:abort', reason: 'bye' };
export const B: Op = { type: 'op:gc-answers', answerPositions: [3] };
export const G: Op = {
  type: 'op:deliver', to: { type: 'desc:export', position: 0 }, args: ['hi'], answerPos: false, resolveMe: false,
};
export const fA: Uint8Array = frame(A);
export const fB: Uint8Array = frame(B);
/** An op:get the messages contract rejects (newAnswerPos 0 is below its minimum). */
export const BAD_GET: Op = {
  type: 'op:get', receiver: { type: 'desc:export', position: 0 }, fieldName: 'x', newAnswerPos: 0,
};

export function ascii(s: string): Uint8Array { return new Uint8Array(Buffer.from(s, 'latin1')); }
export function cat(...parts: Uint8Array[]): Uint8Array { return catList(parts); }
export function catList(parts: readonly Uint8Array[]): Uint8Array {
  return new Uint8Array(Buffer.concat(parts.map((p) => Buffer.from(p.buffer, p.byteOffset, p.byteLength))));
}
export function hex(b: Uint8Array): string { return Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString('hex'); }

// ---------- rec ----------

export interface ConnRecord {
  readonly conn: TcpConnection;
  readonly ops: Op[];
  readonly closes: CloseInfo[];
  /** `conn.open` as seen inside each handler call. */
  readonly openInOnOp: boolean[];
  readonly openInOnClose: boolean[];
  /** The order of handler calls: 'op' and 'close'. */
  readonly events: string[];
  /** For each onClose call, the name of the embedder call it ran inside (`Rec.during`), or null. */
  readonly insideAtClose: (string | null)[];
  readonly closed: Promise<CloseInfo>;
}

export interface RecOptions {
  /** Runs inside onConnection before handlers are returned; may throw. */
  readonly onConnection?: (conn: TcpConnection) => void;
  /** Runs inside onOp after the op is recorded; may throw. */
  readonly onOp?: (op: Op, rec: ConnRecord) => void;
}

export interface Rec {
  readonly onConnection: (conn: TcpConnection) => ConnectionHandlers;
  readonly conns: ConnRecord[];
  /** Number of onConnection calls, including those that threw. */
  readonly calls: { n: number; inbound: number; outbound: number };
  readonly watch: Watch;
  /** Runs fn marked as being inside the named call; onConnection/onOp of this rec mark themselves. */
  during<T>(name: string, fn: () => T): T;
  conn(i: number, what?: string): Promise<ConnRecord>;
  ops(rec: ConnRecord, n: number, what?: string): Promise<void>;
}

export function makeRec(options: RecOptions = {}): Rec {
  const watch = new Watch();
  const conns: ConnRecord[] = [];
  const calls = { n: 0, inbound: 0, outbound: 0 };
  let inside: string | null = null;
  const during = <T>(name: string, fn: () => T): T => {
    const prev = inside;
    inside = name;
    try { return fn(); } finally { inside = prev; }
  };
  const onConnection = (conn: TcpConnection): ConnectionHandlers => {
    calls.n++;
    if (conn.outbound) calls.outbound++; else calls.inbound++;
    watch.changed();
    const oc = options.onConnection;
    if (oc !== undefined) during('onConnection', () => { oc(conn); });
    let resolveClosed: (c: CloseInfo) => void = () => undefined;
    const closed = new Promise<CloseInfo>((r) => { resolveClosed = r; });
    const record: ConnRecord = {
      conn, ops: [], closes: [], openInOnOp: [], openInOnClose: [], events: [], insideAtClose: [], closed,
    };
    conns.push(record);
    watch.changed();
    return {
      onOp: (op: Op): void => {
        record.ops.push(op);
        record.openInOnOp.push(conn.open);
        record.events.push('op');
        watch.changed();
        const oo = options.onOp;
        if (oo !== undefined) during('onOp', () => { oo(op, record); });
      },
      onClose: (info: CloseInfo): void => {
        record.closes.push(info);
        record.openInOnClose.push(conn.open);
        record.insideAtClose.push(inside);
        record.events.push('close');
        resolveClosed(info);
        watch.changed();
      },
    };
  };
  return {
    onConnection, conns, calls, watch, during,
    async conn(i: number, what?: string): Promise<ConnRecord> {
      await watch.until(() => conns.length > i, what ?? `onConnection call #${i + 1}`);
      const c = conns[i];
      assert.ok(c !== undefined);
      return c;
    },
    async ops(rec: ConnRecord, n: number, what?: string): Promise<void> {
      await watch.until(() => rec.ops.length >= n, what ?? `${n} onOp call(s)`);
    },
  };
}

export function closedWithin(rec: ConnRecord, what = 'onClose'): Promise<CloseInfo> {
  return within(rec.closed, what);
}

// ---------- plain peers ----------

export interface PlainPeer {
  readonly sock: net.Socket;
  readonly watch: Watch;
  bytes(): Uint8Array;
  readonly state: { ended: boolean; closed: boolean; error: Error | null; bytesAtEnd: number };
  /** Resolves on the socket's 'close'. */
  closed(what?: string): Promise<void>;
  /** Resolves on end of stream from the unit. */
  ended(what?: string): Promise<void>;
  gotBytes(n: number, what?: string): Promise<void>;
  /** `peer.reset()` of the notation: Node's resetAndDestroy. */
  reset(): void;
}

function wrapPeer(sock: net.Socket): PlainPeer {
  const watch = new Watch();
  const chunks: Buffer[] = [];
  let total = 0;
  const state: { ended: boolean; closed: boolean; error: Error | null; bytesAtEnd: number } = {
    ended: false, closed: false, error: null, bytesAtEnd: -1,
  };
  sock.on('connect', () => { watch.changed(); });
  sock.on('data', (d: Buffer) => { chunks.push(d); total += d.length; watch.changed(); });
  sock.on('end', () => { state.ended = true; state.bytesAtEnd = total; watch.changed(); });
  sock.on('error', (e: Error) => { state.error = e; watch.changed(); });
  sock.on('close', () => { state.closed = true; watch.changed(); });
  return {
    sock, watch, state,
    bytes: () => new Uint8Array(Buffer.concat(chunks)),
    closed: (what?: string) => watch.until(() => state.closed, what ?? 'the plain peer\'s socket to close'),
    ended: (what?: string) => watch.until(() => state.ended, what ?? 'end of stream at the plain peer'),
    gotBytes: (n: number, what?: string) => watch.until(() => total >= n, what ?? `${n} bytes at the plain peer`),
    reset: () => { sock.resetAndDestroy(); },
  };
}

export interface PeerOptions { readonly allowHalfOpen?: boolean }

/** A plain node:net client connected to 127.0.0.1:port; resolves once connected. */
export async function plainPeer(port: number, scope: Scope, options: PeerOptions = {}): Promise<PlainPeer> {
  const sock = net.connect({ host: '127.0.0.1', port, allowHalfOpen: options.allowHalfOpen ?? false });
  const peer = wrapPeer(sock);
  scope.peers.push(peer);
  await peer.watch.until(() => !sock.connecting || peer.state.error !== null, `plain peer to connect to port ${port}`);
  if (peer.state.error !== null) throw peer.state.error;
  return peer;
}

/** Writes bytes one write call at a time, waiting a setImmediate between writes. */
export async function writeEach(peer: PlainPeer, parts: readonly Uint8Array[]): Promise<void> {
  for (let i = 0; i < parts.length; i++) {
    if (i > 0) await turns(1);
    if (peer.sock.destroyed) return;
    peer.sock.write(parts[i]!);
  }
}

// ---------- netlayers ----------

export class Scope {
  readonly netlayers: TcpNetlayer[] = [];
  readonly peers: PlainPeer[] = [];
  readonly servers: net.Server[] = [];
  async cleanup(): Promise<void> {
    for (const p of this.peers) p.sock.destroy();
    for (const n of this.netlayers) await within(n.close(), 'netlayer.close() during cleanup');
    for (const s of this.servers) await new Promise<void>((r) => { s.close(() => { r(); }); });
  }
}

export async function withScope(fn: (s: Scope) => Promise<void>): Promise<void> {
  const s = new Scope();
  try { await fn(s); } finally { await s.cleanup(); }
}

/** `N(d)` of the notation, on 127.0.0.1 with port 0 unless options say otherwise. */
export async function N(
  scope: Scope, rec: Rec, designator = 'd',
  extra: { readonly port?: number; readonly host?: string; readonly frameOptions?: FrameDecoderOptions } = {},
): Promise<TcpNetlayer> {
  const options: TcpListenOptions = extra.frameOptions === undefined
    ? { host: extra.host ?? '127.0.0.1', port: extra.port ?? 0, designator }
    : { host: extra.host ?? '127.0.0.1', port: extra.port ?? 0, designator, frameOptions: extra.frameOptions };
  const nl = await within(listenTcp(options, rec.onConnection), 'listenTcp to fulfil');
  scope.netlayers.push(nl);
  return nl;
}

export function hint(loc: PeerLocator, key: string): string | undefined {
  if (loc.hints === false) return undefined;
  for (const [k, v] of loc.hints) if (k === key) return v;
  return undefined;
}

/** `P` of the notation: the port read from the location's `port` hint. */
export function portOf(nl: TcpNetlayer): number {
  const p = hint(nl.location, 'port');
  assert.ok(p !== undefined, 'location has a port hint');
  return Number(p);
}

/** A port found free: listen on 0, read the port, close. */
export async function freePort(): Promise<number> {
  const srv = net.createServer();
  await within(new Promise<void>((r) => { srv.listen(0, '127.0.0.1', () => { r(); }); }), 'a probe server to listen');
  const addr = srv.address();
  assert.ok(addr !== null && typeof addr === 'object');
  await within(new Promise<void>((r) => { srv.close(() => { r(); }); }), 'the probe server to close');
  return addr.port;
}

/** Whether a node:net server can listen on 127.0.0.1:port (and closes it again). */
export async function canBind(port: number): Promise<boolean> {
  const srv = net.createServer();
  const ok = await within(new Promise<boolean>((r) => {
    srv.once('error', () => { r(false); });
    srv.listen(port, '127.0.0.1', () => { r(true); });
  }), `a probe bind of port ${port}`);
  if (ok) await within(new Promise<void>((r) => { srv.close(() => { r(); }); }), 'the probe server to close');
  return ok;
}

/** Whether a TCP connection to 127.0.0.1:port is refused. */
export async function refused(port: number): Promise<boolean> {
  const sock = net.connect({ host: '127.0.0.1', port });
  const r = await within(new Promise<boolean>((res) => {
    sock.once('connect', () => { res(false); });
    sock.once('error', () => { res(true); });
  }), `a probe connection to port ${port}`);
  sock.destroy();
  return r;
}

// ---------- assertions on errors ----------

export function assertCode(e: unknown, cls: abstract new (...args: never[]) => Error, code: string, what: string): void {
  assert.ok(e instanceof cls, `${what}: expected an instance of ${cls.name}, got ${String(e)}`);
  const c: unknown = Reflect.get(e, 'code');
  assert.equal(c, code, `${what}: code`);
}
