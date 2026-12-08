// Conformance server: the runtime (netlayer-tcp + peer) served over TCP so
// that the pinned ocapn-test-suite can be run against it.
//
//   node conformance/server.ts [port]     (port 0, the default, asks the OS)
//
// Prints its locator URI on one line when ready; stops on SIGTERM or SIGINT.
//
// Environment:
//   OCAPN_PEER_MODULE       peer module to load (default ../gen/peer/index.ts);
//                           any module exporting the peer Contract's createPeer
//   OCAPN_CONFORMANCE_TRACE file to append every operation sent and received to
//
// This is the reference for how the units are joined: ONE peer for the
// process (spec/nodes/peer.md `## Contract`), one turn queue drained after
// every netlayer event, the netlayer's inbound connections given to
// `peer.accept`, the peer's `dial` made with the netlayer's `connect`. Sessions,
// sturdyrefs and third-party handoffs are the peer's; the glue only carries
// operations and connection events between the two units, and makes the
// suite's test objects on `peer.vat`.

import { appendFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { listenTcp, TcpError } from '../gen/netlayer-tcp/index.ts';
import type { CloseInfo, ConnectionHandlers, TcpConnection } from '../gen/netlayer-tcp/index.ts';
import { formatUri, sturdyRefFromSyrup } from '../gen/locators/index.ts';
import { systemRandom } from '../gen/crypto/index.ts';
import type { Op } from '../gen/messages/index.ts';
import type { SyrupValue } from '../gen/syrup/index.ts';
// Types only (erased at run time), so OCAPN_PEER_MODULE can name any module
// that exports the same Contract.
import type { Connection, Link, PeerOptions, Peer } from '../gen/peer/index.ts';
import type { Ref, Turn, Value } from '../gen/session/index.ts';

const peerModule = resolve(process.env['OCAPN_PEER_MODULE'] ?? fileURLToPath(new URL('../gen/peer/index.ts', import.meta.url)));
if (!existsSync(peerModule)) throw new Error(`peer module not found at ${peerModule} (generate gen/peer, or set OCAPN_PEER_MODULE)`);
const { createPeer } = (await import(pathToFileURL(peerModule).href)) as { createPeer(options: PeerOptions): Peer };

// ---------- The turn queue ----------

const turns: Turn[] = [];
/** Runs the queued turns, in order; called after every event, never inside a unit's method. */
function drain(): void {
  for (let t = turns.shift(); t !== undefined; t = turns.shift()) t();
}

// ---------- Optional traffic log ----------

const traceFile = process.env['OCAPN_CONFORMANCE_TRACE'];
let connections = 0;
const show = (_k: string, v: unknown): unknown =>
  v instanceof Uint8Array ? Buffer.from(v).toString('hex') : typeof v === 'bigint' ? `${v}n` : typeof v === 'symbol' ? `'${Symbol.keyFor(v) ?? String(v)}` : v;
const trace = (id: number, what: string, x?: unknown): void => {
  if (traceFile !== undefined) appendFileSync(traceFile, `${Date.now()} #${id} ${what} ${x === undefined ? '' : JSON.stringify(x, show)}\n`);
};

// ---------- Joining the netlayer and the peer ----------

/** The peer's view of a netlayer connection. `closedByPeer` runs when the peer closes the link. */
function linkOf(conn: TcpConnection, id: number, closedByPeer?: () => void): Link {
  return {
    // An op emitted after the connection ended has nowhere to go.
    send: (op: Op) => { trace(id, '<-', op); if (conn.open) conn.send(op); },
    // Nothing here calls into the peer: `close` runs inside one of its methods.
    close: () => { trace(id, 'close'); conn.close(); closedByPeer?.(); },
  };
}

// ---------- The dial timeout ----------

// The protocol states no timeout (decision `peer-dial-timeout`, hole `peer-0011`); this one is
// this embedder's. When the peer closes a dialled link, its dial may still be pending: its own
// session lost to crossed hellos, and the requests wait for the connection that was kept
// (PEER-DIAL-5). If that connection never comes, this ends the wait. `failed` does nothing when
// the dial was served meanwhile (PEER-DIAL-4), so the timer is never cancelled.
const DIAL_TIMEOUT_MS = Number(process.env['OCAPN_DIAL_TIMEOUT_MS'] ?? 30_000);
function giveUpLater(connection: Connection, id: number): void {
  setTimeout(() => { trace(id, 'dial timeout'); connection.failed('dial timed out'); drain(); }, DIAL_TIMEOUT_MS).unref();
}

/** Netlayer handlers that report a connection's events to the peer's `Connection`. */
function handlersFor(connection: () => Connection, id: number): ConnectionHandlers {
  return {
    onOp: (op) => { trace(id, '->', op); connection().receive(op); drain(); },
    // TCP-RECV-6: told while the connection can still send the session's op:abort.
    onFrameError: (error) => { trace(id, 'frame-error', error.message); connection().receiveInvalid(error); drain(); },
    onClose: (info: CloseInfo) => {
      trace(id, `closed ${info.reason}`);
      if (info.reason === 'handler-error') console.error('conformance server: handler error:', info.error);
      if (info.reason === 'truncated') connection().receiveInvalid(info); // stopped in the middle of an operation
      else if (info.reason !== 'local') connection().closed(); // 'local': the peer closed it (or shutdown)
      drain();
    },
  };
}

// `connect` hands an outbound connection to `onConnection` before its promise
// fulfils with it (TCP-DIAL-2), so `onConnection` cannot tell which dial it
// belongs to; its handlers look the peer's Connection up once `connect` has
// fulfilled (no event of the connection can come before that).
const dialled = new WeakMap<TcpConnection, Connection>();
const ids = new WeakMap<TcpConnection, number>(); // for the traffic log

const netlayer = await listenTcp(
  { host: '127.0.0.1', port: Number(process.argv[2] ?? 0), designator: Buffer.from(systemRandom(16)).toString('hex') },
  (conn) => {
    const id = ++connections;
    ids.set(conn, id);
    trace(id, conn.outbound ? 'dialled' : 'accepted');
    if (conn.outbound) {
      return handlersFor(() => {
        const c = dialled.get(conn);
        if (c === undefined) throw new Error('outbound connection used before connect settled');
        return c;
      }, id);
    }
    const c = peer.accept(linkOf(conn, id));
    return handlersFor(() => c, id);
  },
);

const peer: Peer = createPeer({
  location: netlayer.location,
  random: systemRandom,
  enqueue: (turn) => { turns.push(turn); },
  dial: (location, connection) => {
    netlayer.connect(location).then(
      (conn) => {
        const id = ids.get(conn) ?? 0;
        if (conn.open) { dialled.set(conn, connection); connection.opened(linkOf(conn, id, () => giveUpLater(connection, id))); }
        else connection.failed('connection closed');
        drain();
      },
      // The reason reaches the requester as a break reason: the TcpError's code
      // (fixed by the netlayer's requirements; its message is not).
      (e: unknown) => { connection.failed(e instanceof TcpError ? e.code : String(e)); drain(); },
    );
  },
});

// ---------- The suite's test objects (ocapn-test-suite README, tests/*.py) ----------

const V = peer.vat;
// A Ref by the session Contract's types: the only Value with a `type` that is a RefType
// (a handoff descriptor's `type` is 'desc:…'). Not `instanceof Ref`: the peer module, and
// so the session module behind it, may be another one (OCAPN_PEER_MODULE).
const REF_TYPES = new Set(['object', 'promise', 'resolver', 'import-object', 'import-promise', 'question']);
const isRef = (v: Value | undefined): v is Ref =>
  typeof v === 'object' && !Array.isArray(v) && !(v instanceof Uint8Array) && 'type' in v && REF_TYPES.has(v.type);
const refsIn = (v: Value): Ref[] => (isRef(v) ? [v] : Array.isArray(v) ? (v as readonly Value[]).flatMap(refsIn) : []);
const register = (swiss: string, ref: Ref): void => { peer.register(new TextEncoder().encode(swiss), ref); };

// Car factory: one [color, model] pair of symbols -> a car answering
// "Vroom! I am a <color> <model> car!" (what tests/op_deliver.py sends and expects).
const carFactory = V.makeObject((args) => {
  const pair = args[0];
  if (!Array.isArray(pair) || pair.length !== 2 || !pair.every((s) => typeof s === 'symbol')) {
    throw new Error('car factory: expected [color, model] symbols');
  }
  const text = `Vroom! I am a ${Symbol.keyFor(pair[0] as symbol)} ${Symbol.keyFor(pair[1] as symbol)} car!`;
  return V.makeObject(() => text);
});
register('JadQ0++RzsD4M+40uLxTWVaVqM10DcBJ', V.makeObject(() => carFactory));

// Echo GC: returns its arguments and keeps nothing: the hold on each Ref is
// dropped in the next turn, after this one has answered with them (SES-REL-1).
register('IO58l1laTyhcrgDKbEzFOO32MDd6zE5w', V.makeObject((args) => {
  turns.push(() => { for (const r of refsIn(args)) V.release(r); });
  return args;
}));

// Greeter: sends 'Hello' to its argument as a question and keeps nothing.
register('VMDDd1voKWarCe2GvgLbxbVFysNzRPzx', V.makeObject((args) => {
  const target = args[0];
  if (!isRef(target)) throw new Error('greeter: expected a reference');
  const question = V.send(target, ['Hello'], { answer: true });
  if (question !== undefined) V.whenSettled(question, () => V.release(question));
  V.release(target);
  return true;
}));

// Promise resolver: a fresh [promise, resolver] pair.
register('IokCxYmMj04nos2JN1TDoY1bT8dXh6Lr', V.makeObject(() => {
  const { promise, resolver } = V.makePromise();
  return [promise, resolver];
}));

// Sturdyref enlivener: [sturdyref] -> a promise for the object it names.
// A malformed sturdyref throws, which breaks the answer.
register('gi02I1qghIwPiKGKleCQAOhpy3ZtYRpB', V.makeObject((args) => peer.enliven(sturdyRefFromSyrup(args[0] as SyrupValue))));

const stop = (): void => {
  peer.close('shutdown');
  drain();
  void netlayer.close().then(() => process.exit(0));
};
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
console.log(formatUri(netlayer.location));
