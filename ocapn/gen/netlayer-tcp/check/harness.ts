// Test harness for the netlayer-tcp checks (a helper module, not a check).
// Everything here follows the node's "Notation and harness": netlayers listen on
// 127.0.0.1, `rec` records connections, a plain peer is a node:net socket that
// records every byte it receives, and every wait is on an event with a timeout
// that fails the test with a message naming what was awaited.
import net from 'node:net';
import assert from 'node:assert/strict';
import {
  listenTcp,
  TcpError,
  type TcpNetlayer,
  type TcpConnection,
  type ConnectionHandlers,
  type CloseInfo,
  type TcpListenOptions,
  type TcpErrorCode,
} from '../index.ts';
import { frame, MessageError, type Op } from '../../messages/index.ts';
import { type PeerLocator } from '../../locators/index.ts';

// ---------- Waiting ----------

/** Default timeout of one wait, in ms. Generous: the suite must pass with several suites running at once. */
export const WAIT_MS = 15_000;

/** `p`, or an AssertionError naming `what` if `p` has not settled within `ms`. */
export function within<T>(p: Promise<T>, what: string, ms: number = WAIT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new assert.AssertionError({ message: `timed out after ${ms} ms waiting for ${what}` }));
    }, ms);
    p.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e: unknown) => { clearTimeout(timer); reject(e); },
    );
  });
}

export interface Deferred<T> {
  readonly promise: Promise<T>;
  resolve(v: T): void;
  readonly settled: () => boolean;
}

export function deferred<T>(): Deferred<T> {
  let res: (v: T) => void = () => undefined;
  let done = false;
  const promise = new Promise<T>((r) => { res = r; });
  return {
    promise,
    resolve(v: T): void { if (!done) { done = true; res(v); } },
    settled: () => done,
  };
}

/** One turn of the event loop (setImmediate). */
export function turn(): Promise<void> {
  return new Promise((r) => setImmediate(r));
}

/** Waits until `cond()` holds, re-testing after each event-loop turn; fails naming `what` after `ms`. */
export async function until(cond: () => boolean, what: string, ms: number = WAIT_MS): Promise<void> {
  const d = deferred<void>();
  let stop = false;
  const loop = (): void => {
    if (stop) return;
    if (cond()) { d.resolve(undefined); return; }
    setImmediate(loop);
  };
  loop();
  try {
    await within(d.promise, what, ms);
  } finally {
    stop = true;
  }
}

/** Expects `p` to reject within the timeout and returns the rejection value. */
export async function rejection(p: Promise<unknown>, what: string, ms: number = WAIT_MS): Promise<unknown> {
  const outcome = await within(
    p.then((v: unknown) => ({ ok: true as const, v }), (e: unknown) => ({ ok: false as const, e })),
    what,
    ms,
  );
  if (outcome.ok) assert.fail(`${what}: expected a rejection, but it fulfilled`);
  return outcome.e;
}

export function assertTcpError(e: unknown, code: TcpErrorCode, what: string): TcpError {
  assert.ok(e instanceof TcpError, `${what}: expected a TcpError, got ${String(e)}`);
  assert.ok(e instanceof Error, `${what}: a TcpError is an Error`);
  assert.equal(e.code, code, `${what}: code`);
  return e;
}

// ---------- Calls into the unit ----------

let unitDepth = 0;

/** Runs a call into the unit, marking that we are inside it, so handlers can tell
 *  whether the unit called them synchronously inside an embedder's call (they must not). */
export function inUnit<R>(f: () => R): R {
  unitDepth++;
  try {
    return f();
  } finally {
    unitDepth--;
  }
}

export function send(conn: TcpConnection, op: Op): unknown {
  return inUnit(() => conn.send(op));
}

export function closeConn(conn: TcpConnection): unknown {
  return inUnit(() => conn.close());
}

export function connect(n: TcpNetlayer, peer: PeerLocator): Promise<TcpConnection> {
  return inUnit(() => n.connect(peer));
}

export function closeNet(n: TcpNetlayer): Promise<void> {
  return inUnit(() => n.close());
}

// ---------- Operations of the vectors ----------

export const A: Op = { type: 'op:abort', reason: 'bye' };
export const B: Op = { type: 'op:gc-answers', answerPositions: [3] };
export const G: Op = {
  type: 'op:deliver',
  to: { type: 'desc:export', position: 0 },
  args: ['hi'],
  answerPos: false,
  resolveMe: false,
};
export const fA: Uint8Array = frame(A);
export const fB: Uint8Array = frame(B);
/** An `op:get` with `newAnswerPos: 0`, which `frame` rejects (X16, X18). */
export const BAD_GET: Op = {
  type: 'op:get',
  receiver: { type: 'desc:export', position: 0 },
  fieldName: 'x',
  newAnswerPos: 0,
};

export function ascii(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

export function cat(...parts: readonly Uint8Array[]): Uint8Array {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let k = 0;
  for (const p of parts) { out.set(p, k); k += p.length; }
  return out;
}

export function hex(b: Uint8Array): string {
  return Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString('hex');
}

// ---------- Recording handlers (`rec`) ----------

export interface ConnRecord {
  readonly conn: TcpConnection;
  readonly ops: Op[];
  readonly fe: MessageError[];
  /** 'op', 'fe' and 'close', in call order. */
  readonly events: string[];
  readonly closeInfos: CloseInfo[];
  /** Resolves with the first CloseInfo. */
  readonly closed: Promise<CloseInfo>;
  readonly isClosed: () => boolean;
  /** Faults seen by the handlers themselves (called synchronously inside a call into the unit, wrong `open`, ...). */
  readonly violations: string[];
}

export interface RecOptions {
  /** Extra action inside onConnection, before handlers are returned (may throw). */
  readonly onConnection?: (conn: TcpConnection) => void;
  /** Extra action inside onOp, after recording (may throw). */
  readonly onOp?: (op: Op, cr: ConnRecord) => void;
  /** When present, the handlers have an onFrameError that records, then does this (may throw). */
  readonly onFrameError?: (e: MessageError, cr: ConnRecord) => void;
}

export class Rec {
  readonly conns: ConnRecord[] = [];
  /** Number of onConnection calls, including those that threw. */
  calls = 0;
  readonly onConnectionArgs: TcpConnection[] = [];
  readonly violations: string[] = [];
  private readonly waiters: Array<{ n: number; d: Deferred<void> }> = [];
  private readonly options: RecOptions;

  constructor(options: RecOptions = {}) {
    this.options = options;
  }

  readonly handler = (conn: TcpConnection): ConnectionHandlers => {
    this.calls++;
    this.onConnectionArgs.push(conn);
    if (unitDepth > 0) this.violations.push('onConnection called synchronously inside a call into the unit');
    if (conn.open !== true) this.violations.push('conn.open is not true inside onConnection');
    const options = this.options;
    const ops: Op[] = [];
    const fe: MessageError[] = [];
    const events: string[] = [];
    const closeInfos: CloseInfo[] = [];
    const violations: string[] = [];
    const closedD = deferred<CloseInfo>();
    const cr: ConnRecord = {
      conn, ops, fe, events, closeInfos, closed: closedD.promise, isClosed: closedD.settled, violations,
    };
    if (options.onConnection !== undefined) options.onConnection(conn);
    const check = (what: string): void => {
      if (unitDepth > 0) violations.push(`${what} called synchronously inside a call into the unit`);
      if (closedD.settled()) violations.push(`${what} called after onClose`);
    };
    const onOp = (op: Op): void => {
      check('onOp');
      if (conn.open !== true) violations.push('onOp called while conn.open is not true');
      ops.push(op);
      events.push('op');
      this.wake();
      if (options.onOp !== undefined) options.onOp(op, cr);
    };
    const onClose = (info: CloseInfo): void => {
      if (unitDepth > 0) violations.push('onClose called synchronously inside a call into the unit');
      if (conn.open !== false) violations.push('conn.open is not false inside onClose');
      if (!Object.isFrozen(info)) violations.push('CloseInfo is not frozen');
      closeInfos.push(info);
      events.push('close');
      closedD.resolve(info);
      this.wake();
    };
    this.conns.push(cr);
    this.wake();
    const onFe = options.onFrameError;
    if (onFe === undefined) return { onOp, onClose };
    const onFrameError = (e: MessageError): void => {
      check('onFrameError');
      if (conn.open !== true) violations.push('onFrameError called while conn.open is not true');
      fe.push(e);
      events.push('fe');
      this.wake();
      onFe(e, cr);
    };
    return { onOp, onFrameError, onClose };
  };

  private wake(): void {
    for (const w of this.waiters) if (this.conns.length >= w.n) w.d.resolve(undefined);
  }

  /** The `k`-th connection (0-based) whose onConnection returned. */
  async conn(k: number, what = `connection #${k} handed to onConnection`): Promise<ConnRecord> {
    if (this.conns.length <= k) {
      const d = deferred<void>();
      this.waiters.push({ n: k + 1, d });
      await within(d.promise, what);
    }
    const c = this.conns[k];
    assert.ok(c !== undefined);
    return c;
  }

  /** Asserts that no handler saw a violation of the calling rules. */
  assertClean(): void {
    assert.deepEqual(this.violations, [], 'onConnection violations');
    for (const c of this.conns) {
      assert.deepEqual(c.violations, [], 'handler violations');
      assert.ok(c.closeInfos.length <= 1, 'onClose is called at most once');
    }
  }
}

export async function waitOps(cr: ConnRecord, n: number, what = `${n} onOp call(s)`): Promise<void> {
  await until(() => cr.ops.length >= n, what);
}

export async function waitClose(cr: ConnRecord, what = 'onClose'): Promise<CloseInfo> {
  return within(cr.closed, what);
}

// ---------- Netlayers ----------

export function portOf(n: TcpNetlayer): number {
  const hints = n.location.hints;
  assert.ok(hints !== false, 'location has hints');
  const p = hints.find((h) => h[0] === 'port');
  assert.ok(p !== undefined, 'location has a port hint');
  return Number(p[1]);
}

/** A port found free: listen on 0, read the port, close. */
export async function freePort(): Promise<number> {
  const s = net.createServer();
  await within(new Promise<void>((r, j) => { s.once('error', j); s.listen(0, '127.0.0.1', () => r()); }), 'a probe server to listen');
  const addr = s.address();
  assert.ok(addr !== null && typeof addr === 'object');
  const port = addr.port;
  await within(new Promise<void>((r) => s.close(() => r())), 'a probe server to close');
  return port;
}

/** Whether something accepts TCP connections on 127.0.0.1:port. */
export async function accepting(port: number): Promise<boolean> {
  const s = net.connect({ host: '127.0.0.1', port });
  const r = await within(
    new Promise<boolean>((res) => {
      s.once('connect', () => res(true));
      s.once('error', () => res(false));
    }),
    `a probe connection to port ${port}`,
  );
  s.destroy();
  return r;
}

// ---------- Plain peers ----------

export interface PeerOptions {
  readonly allowHalfOpen?: boolean;
  /** Called with every chunk received; when given, chunks are not kept. */
  readonly onData?: (chunk: Buffer) => void;
  /** Call pause() at once, before the connection is established. */
  readonly pauseAtOnce?: boolean;
  readonly port: number;
  /** Bytes to write in the connect callback. */
  readonly writeOnConnect?: Uint8Array;
}

export class PlainPeer {
  readonly sock: net.Socket;
  readonly chunks: Buffer[] = [];
  received = 0;
  readonly errors: Error[] = [];
  readonly connected = deferred<void>();
  /** Resolves when the unit's end of stream has arrived ('end'). */
  readonly ended = deferred<void>();
  /** Resolves with hadError when the socket closes. */
  readonly closedD = deferred<boolean>();
  readonly firstByte = deferred<void>();
  readonly errored = deferred<Error>();
  private readonly byteWaiters: Array<{ n: number; d: Deferred<void> }> = [];

  constructor(o: PeerOptions) {
    this.sock = net.connect({ host: '127.0.0.1', port: o.port, allowHalfOpen: o.allowHalfOpen === true });
    if (o.pauseAtOnce === true) this.sock.pause();
    this.sock.on('connect', () => {
      if (o.writeOnConnect !== undefined) this.sock.write(o.writeOnConnect);
      this.connected.resolve(undefined);
    });
    this.sock.on('data', (chunk: Buffer) => {
      this.received += chunk.length;
      if (o.onData !== undefined) o.onData(chunk);
      else this.chunks.push(chunk);
      this.firstByte.resolve(undefined);
      for (const w of this.byteWaiters) if (this.received >= w.n) w.d.resolve(undefined);
    });
    this.sock.on('end', () => this.ended.resolve(undefined));
    this.sock.on('error', (e: Error) => { this.errors.push(e); this.errored.resolve(e); });
    this.sock.on('close', (hadError: boolean) => this.closedD.resolve(hadError));
    if (o.pauseAtOnce !== true) this.sock.resume();
  }

  bytes(): Uint8Array {
    return new Uint8Array(Buffer.concat(this.chunks));
  }

  hex(): string {
    return Buffer.concat(this.chunks).toString('hex');
  }

  async waitConnected(): Promise<void> {
    await within(this.connected.promise, 'the plain peer to connect');
  }

  async waitEnd(what = "the unit's end of stream at the plain peer", ms: number = WAIT_MS): Promise<void> {
    await within(this.ended.promise, what, ms);
  }

  async waitClosed(what = "the plain peer's 'close'"): Promise<boolean> {
    return within(this.closedD.promise, what);
  }

  async waitBytes(n: number, what = `${n} bytes at the plain peer`, ms: number = WAIT_MS): Promise<void> {
    if (this.received >= n) return;
    const d = deferred<void>();
    this.byteWaiters.push({ n, d });
    await within(d.promise, what, ms);
  }

  /** write(x) in one call, resolving when its callback reports success. */
  write(x: Uint8Array | string, what = 'a plain-peer write to complete'): Promise<void> {
    const data = typeof x === 'string' ? ascii(x) : x;
    return within(
      new Promise<void>((res, rej) => {
        this.sock.write(data, (err?: Error | null) => { if (err) rej(err); else res(); });
      }),
      what,
    );
  }

  end(): void {
    this.sock.end();
  }

  reset(): void {
    this.sock.resetAndDestroy();
  }

  destroy(): void {
    this.sock.destroy();
  }
}

// ---------- Scope: everything a test opens, closed at its end ----------

export class Scope {
  readonly nets: TcpNetlayer[] = [];
  readonly peers: PlainPeer[] = [];
  readonly servers: net.Server[] = [];

  /** `N(d)`: listenTcp on 127.0.0.1, port 0, with `rec`'s handler. */
  async N(rec: Rec, designator = 'd', extra: Partial<TcpListenOptions> = {}): Promise<TcpNetlayer> {
    const options: TcpListenOptions = { host: '127.0.0.1', port: 0, designator, ...extra };
    const n = await within(inUnit(() => listenTcp(options, rec.handler)), `listenTcp(${designator}) to fulfil`);
    this.nets.push(n);
    return n;
  }

  track(n: TcpNetlayer): TcpNetlayer {
    this.nets.push(n);
    return n;
  }

  peer(o: PeerOptions): PlainPeer {
    const p = new PlainPeer(o);
    this.peers.push(p);
    return p;
  }

  async dispose(): Promise<void> {
    for (const p of this.peers) p.destroy();
    for (const s of this.servers) s.close();
    for (const n of this.nets) await within(closeNet(n), 'netlayer close() at the end of the test');
  }
}

export async function scoped(body: (s: Scope) => Promise<void>): Promise<void> {
  const s = new Scope();
  try {
    await body(s);
  } finally {
    await s.dispose();
  }
}

/** Asserts `e` is a MessageError with `code` (and optionally, `cause.code`). */
export function assertMessageError(e: unknown, code: string, what: string): MessageError {
  assert.ok(e instanceof MessageError, `${what}: expected a MessageError, got ${String(e)}`);
  assert.equal(e.code, code, `${what}: MessageError code`);
  return e;
}

/** Reads the `code` property of an unknown value, or undefined. */
export function codeOf(e: unknown): unknown {
  if (typeof e === 'object' && e !== null && 'code' in e) return e.code;
  return undefined;
}
