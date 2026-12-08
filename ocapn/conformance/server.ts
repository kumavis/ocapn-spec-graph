// Conformance server: the first runtime slice (netlayer-tcp + session) served
// over TCP so that the pinned ocapn-test-suite can be run against it.
//
//   node conformance/server.ts [port]     (port 0, the default, asks the OS)
//
// Prints its locator URI on one line when ready; stops on SIGTERM or SIGINT.
// The session module is loaded from OCAPN_SESSION_MODULE when set, otherwise
// from ../gen/session/index.ts. This file is the reference for how the two
// units are joined: one session per connection, ops in both directions, a
// turn queue drained after every event, and the connection's end mapped onto
// the session's.

import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { listenTcp } from '../gen/netlayer-tcp/index.ts';
import type { CloseInfo, ConnectionHandlers, TcpConnection, TcpNetlayer } from '../gen/netlayer-tcp/index.ts';
import { formatUri } from '../gen/locators/index.ts';
import type { PeerLocator } from '../gen/locators/index.ts';
import { generateKeyPair } from '../gen/crypto/index.ts';
import type { KeyPair } from '../gen/crypto/index.ts';
import type { Op } from '../gen/messages/index.ts';

// ---------- The part of the session Contract this glue uses ----------
// Written out here (not imported) so the harness type-checks whether or not
// gen/session exists yet; it is a subset of spec/nodes/session.md `## Contract`.

interface Ref { readonly type: string }
type Value = unknown;
type Handler = (args: readonly Value[]) => Value;
type Turn = () => void;
interface SessionOptions {
  readonly keyPair: KeyPair;
  readonly location: PeerLocator;
  readonly output: (op: Op) => void;
  readonly enqueue: (turn: Turn) => void;
  readonly fetch?: (swissNum: Uint8Array) => Ref | undefined;
  readonly onEnd?: (reason: string) => void;
}
interface Session {
  receive(op: Op): void;
  receiveInvalid(error: unknown): void;
  disconnected(): void;
  makeObject(handler: Handler): Ref;
  makePromise(): { readonly promise: Ref; readonly resolver: Ref };
  send(target: Ref, args: readonly Value[], options?: { readonly answer?: boolean }): Ref | undefined;
  whenSettled(ref: Ref, callback: (settlement: unknown) => void): void;
  release(ref: Ref): void;
}
interface SessionModule {
  createSession(options: SessionOptions): Session;
  Ref: abstract new (...args: never[]) => Ref;
}

const defaultSessionModule = fileURLToPath(new URL('../gen/session/index.ts', import.meta.url));

async function loadSessionModule(): Promise<SessionModule> {
  const path = resolve(process.env['OCAPN_SESSION_MODULE'] ?? defaultSessionModule);
  if (!existsSync(path)) {
    throw new Error(`session module not found at ${path} (generate gen/session, or set OCAPN_SESSION_MODULE)`);
  }
  return (await import(pathToFileURL(path).href)) as SessionModule;
}

// ---------- The suite's test objects (ocapn-test-suite README, tests/*.py) ----------

const SWISS = {
  carFactoryBuilder: 'JadQ0++RzsD4M+40uLxTWVaVqM10DcBJ',
  echoGc: 'IO58l1laTyhcrgDKbEzFOO32MDd6zE5w',
  greeter: 'VMDDd1voKWarCe2GvgLbxbVFysNzRPzx',
  promiseResolver: 'IokCxYmMj04nos2JN1TDoY1bT8dXh6Lr',
  // 'gi02I1qghIwPiKGKleCQAOhpy3ZtYRpB' (sturdyref enlivener) needs a multi-session
  // layer that can dial other peers; it is not served, so fetching it breaks.
};

/** The test objects of one session, keyed by swiss number (ASCII). */
function testObjects(S: Session, isRef: (v: Value) => v is Ref, later: (t: Turn) => void): Map<string, Ref> {
  const refsIn = (v: Value): Ref[] =>
    isRef(v) ? [v] : Array.isArray(v) ? v.flatMap(refsIn) : [];

  // Car: [color, model] symbols -> an object answering "Vroom! I am a <color> <model> car!"
  // (op_deliver.py sends one [color, model] pair and expects that exact text).
  const carFactory = (): Ref => S.makeObject((args) => {
    const pair = args[0];
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every((s) => typeof s === 'symbol')) {
      throw new Error('car factory: expected [color, model] symbols');
    }
    const [color, model] = pair as [symbol, symbol];
    const text = `Vroom! I am a ${Symbol.keyFor(color)} ${Symbol.keyFor(model)} car!`;
    return S.makeObject(() => text);
  });

  return new Map<string, Ref>([
    [SWISS.carFactoryBuilder, S.makeObject(() => carFactory())],
    // Echo GC: returns its arguments and keeps no reference to them: the
    // application hold on each imported Ref is dropped in the next turn
    // (SES-REL-1), after this turn has answered with them.
    [SWISS.echoGc, S.makeObject((args) => {
      later(() => { for (const r of refsIn(args)) S.release(r); });
      return args;
    })],
    // Greeter: sends 'Hello' to its argument as a question and keeps nothing:
    // the target is released at once, the question once it settles (SES-REL-2
    // then emits op:gc-answers).
    [SWISS.greeter, S.makeObject((args) => {
      const target = args[0];
      if (!isRef(target)) throw new Error('greeter: expected a reference');
      const question = S.send(target, ['Hello'], { answer: true });
      if (question !== undefined) S.whenSettled(question, () => S.release(question));
      S.release(target);
      return true;
    })],
    // Promise resolver: a fresh [promise, resolver] pair.
    [SWISS.promiseResolver, S.makeObject(() => {
      const { promise, resolver } = S.makePromise();
      return [promise, resolver];
    })],
  ]);
}

// ---------- Joining the netlayer and the session ----------

function serveConnection(mod: SessionModule, location: PeerLocator, conn: TcpConnection): ConnectionHandlers {
  // The embedder's turn queue (SES-TURN-1): the engine enqueues, we run them
  // one at a time, never inside a session method.
  const turns: Turn[] = [];
  const drain = (): void => { for (let t = turns.shift(); t !== undefined; t = turns.shift()) t(); };
  const isRef = (v: Value): v is Ref => v instanceof mod.Ref;

  let objects = new Map<string, Ref>();
  const session = mod.createSession({
    keyPair: generateKeyPair(),
    location,
    // An op emitted after the connection ended has nowhere to go.
    output: (op) => { if (conn.open) conn.send(op); },
    enqueue: (turn) => { turns.push(turn); },
    fetch: (swiss) => objects.get(Buffer.from(swiss).toString('latin1')),
    // SES-END-1: the session is over; end the connection (pending bytes,
    // such as our op:abort, are written first: TCP-END-5).
    onEnd: () => { conn.close(); },
  });
  objects = testObjects(session, isRef, (t) => { turns.push(t); });

  return {
    onOp: (op) => { session.receive(op); drain(); },
    // TCP-RECV-6: the connection can still send here, so the op:abort the
    // session emits for an undecodable operation (SES-ERR-1) reaches the peer.
    onFrameError: (error) => { session.receiveInvalid(error); drain(); },
    onClose: (info: CloseInfo) => {
      switch (info.reason) {
        case 'truncated': // the peer stopped in the middle of an operation
          session.receiveInvalid(info);
          break;
        case 'frame-error': // already told through onFrameError
        case 'handler-error': // a fault of this glue, not of the peer
          console.error('conformance server: handler error:', info.error);
          session.disconnected();
          break;
        case 'local': // we closed it (after onEnd, or at shutdown)
        case 'end':
        case 'socket-error':
          session.disconnected();
          break;
      }
      drain();
    },
  };
}

async function main(): Promise<void> {
  const port = Number(process.argv[2] ?? 0);
  const mod = await loadSessionModule();
  let location: PeerLocator | undefined;
  const netlayer: TcpNetlayer = await listenTcp(
    { host: '127.0.0.1', port, designator: randomBytes(16).toString('hex') },
    (conn) => {
      if (location === undefined) throw new Error('connection before the listener was ready');
      return serveConnection(mod, location, conn);
    },
  );
  location = netlayer.location;

  const stop = (): void => { void netlayer.close().then(() => process.exit(0)); };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  console.log(formatUri(location));
}

main().catch((e: unknown) => {
  console.error(`conformance server: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
