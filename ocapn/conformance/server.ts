// Conformance server: the runtime (netlayer-tcp + session) served over TCP so
// that the pinned ocapn-test-suite can be run against it.
//
//   node conformance/server.ts [port]     (port 0, the default, asks the OS)
//
// Prints its locator URI on one line when ready; stops on SIGTERM or SIGINT.
// The session module is loaded from OCAPN_SESSION_MODULE when set, otherwise
// from ../gen/session/index.ts.
//
// How the units are joined: ONE vat for the process, with one turn queue
// drained after every netlayer event; one session per connection, opened on
// that vat; the suite's test objects made once on the vat and served by every
// session's `fetch`. The engine itself refuses a second session with a peer
// and settles crossed hellos (SES-HS-6).
//
// This is a stopgap until the `peer` unit (dialling, sturdyrefs, handoffs)
// exists: the sturdyref enlivener below dials with the netlayer's `connect`,
// and there is no handoff layer (no export or import hook, no
// `bootstrapMethods`), so a Ref of one session is not passable on another.

import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { listenTcp } from '../gen/netlayer-tcp/index.ts';
import type { CloseInfo, ConnectionHandlers, TcpConnection, TcpNetlayer } from '../gen/netlayer-tcp/index.ts';
import { formatUri, peerKey, samePeer, sturdyRefFromSyrup } from '../gen/locators/index.ts';
import type { PeerLocator } from '../gen/locators/index.ts';
import type { SyrupValue } from '../gen/syrup/index.ts';
import { record, symbol } from '../gen/syrup/index.ts';
import { generateKeyPair } from '../gen/crypto/index.ts';
// Types only (erased at run time), so OCAPN_SESSION_MODULE can name any
// module that exports the same Contract (spec/nodes/session.md `## Contract`).
import type { Ref, Session, Turn, Value, Vat, VatOptions } from '../gen/session/index.ts';

interface SessionModule {
  createVat(options: VatOptions): Vat;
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

// ---------- The vat and its turn queue ----------

const turns: Turn[] = [];
let draining = false;
/** Runs the queued turns one at a time, never inside a vat method (SES-TURN-1). */
function drain(): void {
  if (draining) return;
  draining = true;
  try { for (let t = turns.shift(); t !== undefined; t = turns.shift()) t(); } finally { draining = false; }
}

/** A break reason of the glue's own, in the engine's `desc:error` shape (SES-OUT-2). */
const err = (text: string): Value => record(symbol('desc:error'), [text]) as Value;

// ---------- The suite's test objects (ocapn-test-suite README, tests/*.py) ----------

const SWISS = {
  carFactoryBuilder: 'JadQ0++RzsD4M+40uLxTWVaVqM10DcBJ',
  echoGc: 'IO58l1laTyhcrgDKbEzFOO32MDd6zE5w',
  greeter: 'VMDDd1voKWarCe2GvgLbxbVFysNzRPzx',
  promiseResolver: 'IokCxYmMj04nos2JN1TDoY1bT8dXh6Lr',
  sturdyrefEnlivener: 'gi02I1qghIwPiKGKleCQAOhpy3ZtYRpB',
};

/** Opens a session on a new outbound connection to `peer`; calls `then` once with it or with an error. */
type Dial = (peer: PeerLocator, then: (session: Session | Error) => void) => void;

function testObjects(V: Vat, isRef: (v: Value) => v is Ref, dial: Dial): Map<string, Ref> {
  const refsIn = (v: Value): Ref[] =>
    isRef(v) ? [v] : Array.isArray(v) ? (v as readonly Value[]).flatMap(refsIn) : [];

  // Car: [color, model] symbols -> an object answering "Vroom! I am a <color> <model> car!"
  // (op_deliver.py sends one [color, model] pair and expects that exact text).
  const carFactory = V.makeObject((args) => {
    const pair = args[0];
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every((s) => typeof s === 'symbol')) {
      throw new Error('car factory: expected [color, model] symbols');
    }
    const [color, model] = pair as [symbol, symbol];
    const text = `Vroom! I am a ${Symbol.keyFor(color)} ${Symbol.keyFor(model)} car!`;
    return V.makeObject(() => text);
  });

  // Sturdyref enlivener: [sturdyref] -> the object the sturdyref designates,
  // fetched from that peer's bootstrap object. Uses the vat's established
  // session with that peer if there is one; otherwise dials it (one dial per
  // peer at a time) and answers at once with a local promise, resolved with
  // the fetch question when the dialled session is established: the peer's
  // bootstrap object does not exist before that (SES-API-3: `bootstrap()`
  // throws NOT_ESTABLISHED while handshaking).
  const fetchOn = (S: Session, swiss: Uint8Array): Ref =>
    V.send(S.bootstrap(), [symbol('fetch'), swiss], { answer: true }) as Ref;
  const established = (peer: PeerLocator): Session | undefined =>
    V.sessions.find((s) => s.state === 'established' && s.peerLocation !== undefined && samePeer(s.peerLocation, peer));
  const waiting = new Map<string, ((S: Session | Error) => void)[]>(); // peerKey -> waiters of its dial
  const enliven = (args: readonly Value[]): Value => {
    const sr = sturdyRefFromSyrup(args[0] as SyrupValue); // throws on a malformed sturdyref: 'handler failed'
    const S = established(sr.peer);
    if (S !== undefined) return fetchOn(S, sr.swissNum);
    const { promise, resolver } = V.makePromise();
    const key = peerKey(sr.peer);
    const waiter = (D: Session | Error): void => {
      if (D instanceof Error) V.breakPromise(resolver, err(D.message));
      else V.resolve(resolver, fetchOn(D, sr.swissNum));
    };
    const ws = waiting.get(key);
    if (ws !== undefined) { ws.push(waiter); return promise; }
    waiting.set(key, [waiter]);
    dial(sr.peer, (D) => {
      // A dialled session that lost crossed hellos (SES-HS-6) ends before the
      // winning inbound session is established; look for it after the event.
      if (D instanceof Error) {
        turns.push(() => {
          const W = established(sr.peer);
          for (const w of waiting.get(key) ?? []) w(W ?? D);
          waiting.delete(key);
        });
        return;
      }
      for (const w of waiting.get(key) ?? []) w(D);
      waiting.delete(key);
    });
    return promise;
  };

  return new Map<string, Ref>([
    [SWISS.carFactoryBuilder, V.makeObject(() => carFactory)],
    // Echo GC: returns its arguments and keeps no reference to them: the
    // application hold on each imported Ref is dropped in the next turn
    // (SES-REL-1), after this turn has answered with them.
    [SWISS.echoGc, V.makeObject((args) => {
      turns.push(() => { for (const r of refsIn(args)) V.release(r); });
      return args;
    })],
    // Greeter: sends 'Hello' to its argument as a question and keeps nothing:
    // the target is released at once, the question once it settles (SES-REL-2
    // then emits op:gc-answers).
    [SWISS.greeter, V.makeObject((args) => {
      const target = args[0];
      if (target === undefined || !isRef(target)) throw new Error('greeter: expected a reference');
      const question = V.send(target, ['Hello'], { answer: true });
      if (question !== undefined) V.whenSettled(question, () => V.release(question));
      V.release(target);
      return true;
    })],
    // Promise resolver: a fresh [promise, resolver] pair.
    [SWISS.promiseResolver, V.makeObject(() => {
      const { promise, resolver } = V.makePromise();
      return [promise, resolver];
    })],
    [SWISS.sturdyrefEnlivener, V.makeObject(enliven)],
  ]);
}

// ---------- Joining the netlayer and the session ----------

/** Opens a session of `V` on `conn` and returns the netlayer handlers that feed it. */
function attach(
  V: Vat, location: PeerLocator, conn: TcpConnection, fetch: (swiss: Uint8Array) => Ref | undefined,
  dialled?: { readonly peer: PeerLocator; readonly then: (s: Session | Error) => void },
): ConnectionHandlers {
  let told = false;
  const tell = (x: Session | Error): void => { if (!told && dialled) { told = true; dialled.then(x); } };
  const session: Session = V.openSession({
    keyPair: generateKeyPair(),
    location,
    // An op emitted after the connection ended has nowhere to go.
    output: (op) => { if (conn.open) conn.send(op); },
    fetch,
    ...(dialled ? { expectedPeer: dialled.peer } : {}),
    onEstablished: () => { tell(session); },
    // SES-END-1: the session is over; end the connection (pending bytes,
    // such as our op:abort, are written first: TCP-END-5).
    onEnd: (reason) => { tell(new Error(reason)); conn.close(); },
  });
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
          if (info.reason === 'handler-error') console.error('conformance server: handler error:', info.error);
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
  const isRef = (v: Value): v is Ref => v instanceof mod.Ref;
  const V = mod.createVat({ enqueue: (turn) => { turns.push(turn); } });

  let netlayer: TcpNetlayer | undefined;
  // `connect` hands its connection to the listener's `onConnection` before
  // its promise settles (TCP-DIAL-2), and nothing there says which dial it
  // belongs to: an outbound connection gets handlers that forward to the
  // session opened once `connect` has fulfilled with that same connection.
  const outbound = new Map<TcpConnection, (h: ConnectionHandlers) => void>();
  const dial: Dial = (peer, then) => {
    if (netlayer === undefined) { then(new Error('not listening')); return; }
    const location = netlayer.location;
    netlayer.connect(peer).then(
      (conn) => {
        if (!conn.open) { outbound.delete(conn); then(new Error('connection closed')); drain(); return; }
        outbound.get(conn)?.(attach(V, location, conn, fetch, { peer, then })); outbound.delete(conn); drain(); },
      (e: unknown) => { then(e instanceof Error ? e : new Error(String(e))); drain(); },
    );
  };
  const objects = testObjects(V, isRef, dial);
  const fetch = (swiss: Uint8Array): Ref | undefined => objects.get(Buffer.from(swiss).toString('latin1'));

  netlayer = await listenTcp(
    { host: '127.0.0.1', port, designator: randomBytes(16).toString('hex') },
    (conn) => {
      if (netlayer === undefined) throw new Error('connection before the listener was ready');
      if (!conn.outbound) return attach(V, netlayer.location, conn, fetch);
      let h: ConnectionHandlers | undefined;
      outbound.set(conn, (handlers) => { h = handlers; });
      const unbound = (): never => { throw new Error('outbound connection used before connect settled'); };
      return {
        onOp: (op) => { (h ?? unbound()).onOp(op); },
        onFrameError: (e) => { (h ?? unbound()).onFrameError?.(e); },
        onClose: (info) => { outbound.delete(conn); h?.onClose(info); },
      };
    },
  );

  const nl = netlayer;
  const stop = (): void => { void nl.close().then(() => process.exit(0)); };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  console.log(formatUri(nl.location));
}

main().catch((e: unknown) => {
  console.error(`conformance server: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
