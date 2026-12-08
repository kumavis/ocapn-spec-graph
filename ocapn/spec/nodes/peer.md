---
id: peer
kind: behaviour
prefix: PEER
target: ts
depends: [session, messages, crypto, locators, syrup]
upstream:
  - ocapn:draft-specifications/CapTP Specification.md
  - ocapn:implementation-guide/Implementation Guide.md
  - ocapn-test-suite:tests/third_party_handoffs.py
  - ocapn-test-suite:tests/op_start_session.py
---
# Peer: one vat's sessions with other peers, sturdyrefs and third-party handoffs

This unit makes one vat a participant in an OCapN network. It creates the
vat (a vat of the `session` unit) and owns what the vat lacks: the vat's
location, a fresh key pair for each session, the sessions themselves, one
per connection a transport reports, finding or dialling the session with a
given peer, a table of objects served under swiss numbers, enlivening a
sturdyref to a reference, and third-party handoffs in all three roles of
the pinned CapTP draft (d05fd19): as Gifter it deposits a gift and writes a
signed `desc:handoff-give` in place of a reference imported on another
session; as Receiver it turns a received `desc:handoff-give` into a promise
at once and withdraws the gift from the Exporter; as Exporter it serves
`deposit-gift` and `withdraw-gift` on every session's bootstrap object. It
depends on no transport: the embedder joins it to one through a small
interface (a `Link` to send on and close, a `Connection` to report events
to, and a `dial` function), and it does no I/O and has no clock; randomness
is injected. Every effect happens inside a call the embedder makes or a turn
it runs, so a test can hold several peers in one process and choose what
happens next. The application keeps using the vat's own methods.

## Contract

```ts
import type { PeerLocator, SturdyRef } from '../locators/index.ts';
import type { RandomSource } from '../crypto/index.ts';
import type { Op } from '../messages/index.ts';
import type { Vat, Ref, Session, Turn } from '../session/index.ts';

// ---------- Transport ----------

/** This peer's end of one connection, given by the transport. */
export interface Link {
  /** Sends one operation to the other end (PEER-CONN-2). */
  send(op: Op): void;
  /** Closes the connection (PEER-CONN-5). */
  close(): void;
}

/** One connection as this peer sees it; the transport reports the connection's events here. */
export interface Connection {
  /** The session opened on this connection, once there is one (PEER-CONN-3). */
  readonly session: Session | undefined;
  /** A dialled connection is up (PEER-DIAL-2). */
  opened(link: Link): void;
  /** A dialled connection could not be made; or, once this unit has closed its link, the transport gives up on the dial (PEER-DIAL-4). */
  failed(reason: string): void;
  /** One operation received, as the messages decoders return it (PEER-CONN-4). */
  receive(op: Op): void;
  /** The next operation could not be decoded (PEER-CONN-4). */
  receiveInvalid(error: unknown): void;
  /** The connection ended other than by this peer's `close` (PEER-CONN-4). */
  closed(): void;
}

// ---------- Peer ----------

export interface PeerOptions {
  /** This peer's location: the acceptable location of every session it opens. */
  readonly location: PeerLocator;
  /** The only source of randomness this unit uses (PEER-KEY-2). */
  readonly random: RandomSource;
  /** Receives every turn of the vat and of this unit, in the order they are created (PEER-TURN-1). */
  readonly enqueue: (turn: Turn) => void;
  /** Asks the transport to connect to `peer`; it reports the outcome on `connection` (PEER-DIAL-1). */
  readonly dial: (peer: PeerLocator, connection: Connection) => void;
  /** true: every session this peer opens is opened with the session contract's `flush: true` (PEER-CONN-6). */
  readonly flush?: boolean;
  /** Passed to `createVat` as its `maxValueDepth` (PEER-API-1). */
  readonly maxValueDepth?: number;
}

export interface Peer {
  /** The vat this peer created (PEER-API-1). */
  readonly vat: Vat;
  /** `options.location`. */
  readonly location: PeerLocator;
  /** An inbound connection is up (PEER-CONN-1). */
  accept(link: Link): Connection;
  /** Serves `ref` under `swissNum`; `undefined` removes the entry (PEER-REF-1). */
  register(swissNum: Uint8Array, ref: Ref | undefined): void;
  /** A promise for the object `sturdyRef` names (PEER-REF-2, PEER-REF-3). */
  enliven(sturdyRef: SturdyRef): Ref;
  /** Ends every session and every pending dial, and refuses connections from then on (PEER-CLOSE-1). */
  close(reason: string): void;
}

export declare function createPeer(options: PeerOptions): Peer;
```

Observable behaviour that the types do not show:

- **Closed world.** What this Contract and the Requirements do not state is
  outside the contract: callers must not depend on it and checks must not
  assert it (decision `closed-world-contracts`). The embedder (the
  application and the transport glue) is trusted: its arguments and what
  its functions return are genuine values of their declared types, valid
  for the dependency contracts. The remote peers are not trusted: every
  operation a `Connection` is given is inside the contract, whatever it
  holds, and the requirements say what each one causes.
- **Who calls what.** The transport calls a `Connection`'s methods while no
  method of this peer, of its connections, of its vat or of the vat's
  sessions, and no turn, is running. For a connection given to `dial`, it
  first calls exactly one of `opened` and `failed`, and after `opened` any
  number of `receive` and `receiveInvalid` and then at most one `closed`;
  once this unit has called `close()` on the link `opened` was given, the
  transport may also call `failed`, any number of times (PEER-DIAL-4); for a
  connection `accept` returned, any number of `receive` and
  `receiveInvalid` and then at most one `closed`, and never `opened` or
  `failed`. The embedder runs the turns `options.enqueue` received one at a
  time, each once, in the order received (PEER-TURN-1 says what holds when
  they are run in another order). The application calls the
  methods of a `Peer` from turns or while nothing above is running, never
  from inside a method of the vat, of a session, of this peer or of a
  connection. It uses the vat through the session contract's `Vat`
  methods, except `openSession`, and on a session this unit opened it may
  read the properties and call `bootstrap()` and `abort(reason)`. This unit
  sends its fetches, deposits and withdrawals to the Ref `bootstrap()`
  returns; the application may use that Ref as any other, except that it
  does not `release` it. Any other calling pattern, a `release` of a Ref
  `bootstrap()` returned for a session this unit opened, a `dial`,
  `enqueue`, `random`, `Link.send` or `Link.close` that calls back into
  this unit, the vat or its sessions, and any embedder function that
  throws, is outside the contract.
- **Throws.** No method of a `Peer` or a `Connection`, no hook this unit
  gives the vat and no turn this unit creates throws on its own account. A
  remote peer's faults are answered as the requirements say: by the
  session engine (an `op:abort`) or by a broken answer.
- **Values.** Break reasons this unit makes are `err(s)`, the record
  `record(symbol('desc:error'), [s])` with a string `s`, and the value a
  deposit answers is `VOID`, `record(symbol('void'), [])`.
- **Determinism.** PEER-DET-1. **Resources.** PEER-NQ-1, PEER-NQ-2.

## Requirements

Terms. A session *of this peer* is one this unit opened on its vat
(PEER-CONN-1, PEER-DIAL-2). K(S) is the key pair this unit drew for session
S (PEER-KEY-1); it stays known after S ends. Two locators *name the same
peer* when the locators contract's `samePeer` is true for them. *Breaking*
a promise p with reason r is `vat.breakPromise` of p's resolver with r,
*resolving* it with x is `vat.resolve` of its resolver with x; a promise
*made broken with* r is one `vat.makePromise()` returned, broken with r at
once. Byte arrays are compared byte for byte. Once the peer is closed,
its *close reason* is the `reason` of its first `close` (PEER-CLOSE-1).

### Surface

- **PEER-API-1** `createPeer(options)` calls the session contract's
  `createVat` once, with `options.enqueue` as `enqueue`, the hooks of
  PEER-GIVE-1 and PEER-RCV-1 as `exportHook` and `importHook`, and
  `options.maxValueDepth` as `maxValueDepth` when it is given, and returns
  a new Peer whose `vat` is that vat and whose `location` is
  `options.location`. It calls no function of `options` and opens no
  session.

### Connections and sessions

- **PEER-CONN-1** `accept(link)`, while the peer is not closed, opens one
  session of this peer on `link` with no `expectedPeer` (PEER-CONN-2) and
  returns a new Connection whose `session` is that session.
- **PEER-CONN-2** *Opening a session* on a link draws its key pair
  (PEER-KEY-1) and then calls `vat.openSession` once with: `keyPair` that
  key pair; `location` `options.location`; `output` a function that calls
  `link.send(op)` once per operation, at once; for a dialled connection
  (PEER-DIAL-2) `expectedPeer` the dial's locator, and for an accepted one
  (PEER-CONN-1) no `expectedPeer` and `accepted: true`; `fetch`
  PEER-REF-1; `bootstrapMethods` PEER-EXP-1 for that session;
  `onEstablished` PEER-DIAL-3; `onEnd` PEER-END-1. So on a dialled
  connection the session's `op:start-session` is passed to `link.send`
  before `opened` returns, and on an accepted one only once the other
  peer's has passed every check (session Contract, *One session per peer*;
  vectors E1, E2).
- **PEER-CONN-3** A Connection's `session` is the session opened on it:
  from creation for one `accept` returned, from `opened` on for a dialled
  one, and `undefined` before that and for a connection on which no session
  was opened (PEER-DIAL-2, PEER-CLOSE-2).
- **PEER-CONN-4** On a Connection with a session S, `receive(op)` calls
  `S.receive(op)`, `receiveInvalid(error)` calls `S.receiveInvalid(error)`,
  and `closed()` calls `S.disconnected()`, once each; on one without a
  session these three do nothing.
- **PEER-CONN-5** When a session of this peer ends, its link's `close()` is
  called once, inside the session's `onEnd`, whatever the reason, including
  after the transport reported `closed()`. This unit never calls `close()`
  on a link otherwise, except as PEER-DIAL-2 and PEER-CLOSE-2 say, and
  calls no `send` on a link after its `close()` (the engine emits nothing
  on an ended session).
- **PEER-KEY-1** Each session of this peer gets the key pair
  `generateKeyPair(options.random)` drawn immediately before its
  `openSession` call, and no other session gets that key pair.
- **PEER-KEY-2** This unit calls `options.random` only through
  `generateKeyPair` (PEER-KEY-1) and `generateGiftId` (PEER-GIVE-1), each
  of which calls it once with 32, so the draws happen in the order of those
  events.
- **PEER-CONN-6** When `options.flush` is `true`, each `openSession` call of
  PEER-CONN-2, on an accepted or a dialled connection, also passes `flush:
  true`; otherwise none passes `flush: true`. So a session of this peer
  sends `op:flush` (session Contract, *Promise shortening*) only when the
  peer was created with `flush: true` (vectors F2, N2); an `op:flush`
  received is answered either way.

### Finding the session with a peer

A *request* for a locator L is a fetch (PEER-REF-2) or a withdrawal
(PEER-RCV-3); it has an action that *runs on* an established session, and a
way to *fail* with a reason. A *dial* holds a locator, a Connection and a
list of requests, and is *pending* from its creation until it ends as
PEER-DIAL-3, PEER-DIAL-4, PEER-DIAL-5 or PEER-CLOSE-1 says. When several
requests fail in one call or turn, the order among them is outside the
contract: the session contract orders no settlement callbacks of
different promises, so nothing a caller sees shows it.

- **PEER-DIAL-1** *Finding* the session for a request for L: if the vat has
  an established session of this peer whose `peerLocation` names the same
  peer as L, the request runs at once on the first such session in
  `vat.sessions`; otherwise, if a dial is
  pending whose locator names the same peer as L, the request is appended
  to that dial's requests; otherwise a new dial is created with locator L,
  a new Connection and that one request, and `options.dial(L, connection)`
  is called once, before the call that found it returns. At most one dial
  per peer is pending.
- **PEER-DIAL-2** `opened(link)` on a dialled Connection, while the peer is
  not closed: when its dial is pending, opens a session of this peer on
  `link` with the dial's locator as `expectedPeer` (PEER-CONN-2); when its
  dial is no longer pending (a session with that peer was established and
  ran its requests, PEER-DIAL-3), calls `link.close()` once and opens no
  session (vector XD3).
- **PEER-DIAL-3** When any session S of this peer becomes established
  (`onEstablished`), and a dial is pending whose locator names the same
  peer as `S.peerLocation`, that dial stops being pending and its requests
  run on S in the order they were added, inside `onEstablished`. S need not
  be the dial's own session: an inbound session from that peer that won
  crossed hellos serves the dial's requests the same way.
- **PEER-DIAL-4** `failed(reason)` on a dialled Connection whose dial is
  pending ends the dial: each of its requests fails with `err(reason)`
  before `failed` returns. On a dial that is no longer pending it does
  nothing. This holds for a `failed` in place of `opened` (the connection
  could not be made) and for one after this unit closed the link `opened`
  was given, such as on a dial left pending by PEER-DIAL-5 (vectors D2, D8,
  D10 to D12, X6, XD5).
- **PEER-DIAL-5** When a session opened on a dialled Connection ends and its
  dial is still pending when that session's end turn runs (PEER-END-2), the
  dial ends: each of its requests fails with `err(r)`, r being the
  session's `endReason`. Except when r is `'CROSSED_HELLOS'`: then the
  dial stays pending, its requests waiting for the session that
  PEER-DIAL-3 finds, until it ends as PEER-DIAL-3, PEER-DIAL-4 or
  PEER-CLOSE-1 says (vectors X4, D9, D10).
- **PEER-DIAL-6** A request that has run on a session is not run again: if
  that session ends later, what it sent fails as the session engine fails
  every question of an ended session, whatever the reason it ended.
- **PEER-DIAL-7** *Crossed dials.* Take a network (*Message order* below)
  of two peers A and B with no session, whose applications each make one
  request of the other (an `enliven` of a sturdyref whose `peer` is the
  other's location) and send one message to the promise it returned,
  before any event. In every run, whatever event is chosen at each step
  until none is left: both dials are served; on exactly one of the two
  connections a session is established at both ends; every session opened
  on the other connection ends without having been established (an end may
  have no session, PEER-DIAL-2); no session that became established ends;
  and both requests run on the established session, so both promises are
  fulfilled and both messages answered by the other peer's object, and no
  request fails, with `err('CROSSED_HELLOS')` or any other reason (vectors
  X3 to X5, XD1 to XD4, XC1 to XC3). As in every network, nothing is
  passed to `failed` during the run; once no event is left, `failed` on
  either dialled Connection changes nothing, both dials being served
  (vectors X6, XD5).

### Sturdyrefs

- **PEER-REF-1** `register(swissNum, ref)` stores `ref` under the bytes of
  `swissNum`, replacing what was stored under the same bytes; with `ref`
  `undefined` it removes that entry. The `fetch` of every session of this
  peer returns the Ref stored under bytes equal to its argument at the time
  of the call, or `undefined` when there is none.
- **PEER-REF-2** `enliven(sturdyRef)`, when PEER-REF-3 does not apply,
  creates a promise p with `vat.makePromise()`, makes a request for
  `sturdyRef.peer` (PEER-DIAL-1) and returns p's promise Ref. The request
  runs on S by calling `q = vat.send(S.bootstrap(), [symbol('fetch'),
  sturdyRef.swissNum], { answer: true })` and then resolving p with q; it
  fails with r by breaking p with r. So messages sent to p before the
  request runs wait in p's queue and follow the `fetch` on S, pipelined on
  its answer.
- **PEER-REF-3** `enliven(sturdyRef)` returns a promise made broken with
  `err` of the close reason when the peer is closed; otherwise, when
  `sturdyRef.peer` names the same peer as `options.location`, it returns a
  promise resolved at once with the Ref PEER-REF-1 stores under
  `sturdyRef.swissNum`, or made broken with `err('unknown swiss number')`
  when there is none, and makes no request.

### Gifter

- **PEER-GIVE-1** The export hook, called with a Ref r of session T to be
  written on session S, does in order: draws a gift id g =
  `generateGiftId(options.random)`; calls `vat.send(T.bootstrap(),
  [symbol('deposit-gift'), g, r])` with no answer; and returns
  `signEnvelope(K(T).privateKey, give)` where give is `{ type:
  'desc:handoff-give', receiverKey: S.peerPublicKey, exporterLocation:
  T.peerLocation, session: T.sessionId, gifterSide:
  publicId(K(T).publicKey), giftId: g }`. It never returns `undefined`.
- **PEER-GIVE-2** *Order.* The deposit is passed to T's `output` during the
  hook, so on T it follows every operation emitted on T before it, and it
  precedes the operation that carries the give on S. A Value with several
  Refs of other sessions makes one gift id and one deposit per occurrence,
  in the order the engine calls the hook.

### Receiver

- **PEER-RCV-1** The import hook, called with a descriptor d received on
  session S: when d is a `desc:sig-envelope` whose `signed` is a
  `desc:handoff-give`, it creates a promise p with `vat.makePromise()`,
  passes one *handoff turn* for (p, d, S) to `options.enqueue`, and returns
  p's promise Ref; for every other descriptor it returns `undefined`, so the
  engine keeps the typed descriptor.
- **PEER-RCV-2** A handoff turn for (p, d, S), with give = `d.signed`,
  checks in this order, whatever the state of S: the peer is closed → p is
  broken with `err` of the close reason; `give.receiverKey` differs from
  `K(S).publicKey` → `err('not the receiver')`; `give.exporterLocation`
  names the same peer as `options.location` → `err('exporter is this
  peer')`. Otherwise it makes a request for `give.exporterLocation`
  (PEER-DIAL-1): the withdrawal of PEER-RCV-3. The give's signature is not
  checked.
- **PEER-RCV-3** *Withdrawal.* Every session E of this peer has a handoff
  counter, starting at 0. The withdrawal runs on E by taking n from E's
  counter and adding 1 to it, building receive = `{ type:
  'desc:handoff-receive', receivingSession: E.sessionId, receivingSide:
  publicId(K(E).publicKey), handoffCount: n, signedGive: d }`, calling `q =
  vat.send(E.bootstrap(), [symbol('withdraw-gift'),
  signEnvelope(K(S).privateKey, receive)], { answer: true })`, and then
  resolving p with q. It fails with r by breaking p with r.
- **PEER-RCV-4** *Order.* So on E the `withdraw-gift` delivery precedes
  every operation carrying a message the application sent to p: messages
  sent before the withdrawal ran wait in p's queue and are routed to q, in
  the order they were sent, when p is resolved; later ones follow them.

### Exporter

- **PEER-EXP-1** The `bootstrapMethods` of session X of this peer handles
  arguments whose first element is `symbol('deposit-gift')` by
  PEER-EXP-2, `symbol('withdraw-gift')` by PEER-EXP-3 and PEER-EXP-4, and
  any other by returning a promise made broken with `err('unknown bootstrap
  method')`. *Refusing* with a text s below means returning a promise made
  broken with `err(s)`, so the message's answer, if any, is broken with
  that reason; nothing else changes. After X has ended, its
  `bootstrapMethods` is called only for a message to X's bootstrap object
  that was not received on X (session Contract, *Ended sessions*); such a
  call changes no table and uses no count, and what it returns is outside
  the contract (vectors E27, E28).
- **PEER-EXP-2** `deposit-gift`: unless the arguments are exactly three,
  the second a `Uint8Array` of at most `MAX_GIFT_ID_LENGTH` (1024) bytes and
  the third a Ref (`instanceof Ref`), it refuses with `'bad deposit-gift arguments'`. The gift
  table is keyed by (gifter session, gift id). If a gift is held under (X,
  the second argument), it refuses with `'gift id in use'`. Otherwise, if a
  withdrawal waits under that key, the withdrawal stops waiting and its
  promise is resolved with the third argument; else the third argument is
  held under the key. In both cases the method returns `VOID`.
- **PEER-EXP-3** `withdraw-gift` checks in this order and refuses at the
  first failure, with the text given: the arguments are exactly two and the
  second is a typed descriptor (an object, not a Ref, whose `type` is
  `'desc:sig-envelope'`) whose `signed.type` is `'desc:handoff-receive'`,
  as the engine hands over an envelope the import hook declined (`'bad
  withdraw-gift arguments'`); with env that
  envelope, receive = `env.signed` and give = `receive.signedGive.signed`:
  `receive.receivingSession` equals `X.sessionId` (`'wrong receiving
  session'`); `receive.receivingSide` equals `publicId(X.peerPublicKey)`
  (`'wrong receiving side'`); `verifyEnvelope(give.receiverKey, env)`
  (`'bad handoff-receive signature'`); there is a session G of this peer
  whose `sessionId` equals `give.session` and that is established, or has
  ended and is kept by PEER-END-1 (`'unknown gifter session'`);
  `give.gifterSide` equals `publicId(G.peerPublicKey)` (`'wrong gifter
  side'`); `verifyEnvelope(G.peerPublicKey, receive.signedGive)` (`'bad
  handoff-give signature'`); `receive.handoffCount` is not among the
  counts used on X (`'handoff count reused'`); no withdrawal waits under (G,
  `give.giftId`) (`'gift already claimed'`); when G has ended, a gift is
  held under (G, `give.giftId`) (`'gifter session ended'`). For an ended
  G, `G.sessionId` and `G.peerPublicKey` are the values PEER-END-1 kept.
  No other field is checked. A `verifyEnvelope` call that throws counts as
  its check failing.
- **PEER-EXP-4** A withdrawal that passes PEER-EXP-3 adds its
  `handoffCount` to the counts used on X. If a gift is held under (G,
  `give.giftId`), it is removed from the table and returned, so the answer
  is fulfilled with it, and when G has ended and holds no other gift, what
  PEER-END-1 kept for G is dropped; otherwise (G is established) the
  method creates a promise with
  `vat.makePromise()`, records a withdrawal waiting under that key with
  that promise and X, and returns the promise, which PEER-EXP-2 or
  PEER-END-2 settles.
- **PEER-EXP-5** A refused deposit or withdrawal changes no table and uses
  no count: a count is used only by a withdrawal that passes every check,
  and a refused count may be used again.

### Ending

- **PEER-END-1** When a session X of this peer ends, inside its `onEnd`
  and in this order: its link is closed (PEER-CONN-5); when the peer is not
  closed and a gift is held with X as gifter session, X is *kept*: its
  gifts stay held, with X's `sessionId` and `peerPublicKey` as they are
  when it ends, until the last of them is withdrawn (PEER-EXP-4) or the
  peer is closed (PEER-CLOSE-1), and nothing else of X is kept; otherwise
  every gift held with X as gifter session is dropped; every withdrawal
  waiting that was received on X is dropped, its promise left pending; X's
  used counts and handoff counter are dropped; and one *end turn* for X is
  passed to `options.enqueue`. So what this unit holds for ended sessions
  is bounded by the gifts they hold (vectors E23 to E26).
- **PEER-END-2** The end turn for X breaks with `err('gifter session
  ended')` the promise of every withdrawal waiting under a key with gifter
  session X when the turn runs (one dropped by PEER-END-1 is not waiting),
  in the order those withdrawals were received, and then applies
  PEER-DIAL-5 when X was opened on a dialled Connection.

### Closing

- **PEER-CLOSE-1** The first `close(reason)` marks the peer closed with
  `reason` and then, in this order: every pending dial stops being
  pending; every session of this peer that has not ended is aborted with
  `abort(reason)`, in `vat.sessions` order; every session kept by
  PEER-END-1 is dropped, with its gifts; every request of those dials
  fails with `err(reason)`. A later `close` does nothing.
- **PEER-CLOSE-2** After `close`: `accept(link)` calls `link.close()` once
  and returns a Connection with no session; `opened(link)` on a dialled
  Connection calls `link.close()` once and opens no session; `enliven`
  returns as PEER-REF-3 says; a handoff turn breaks its promise as
  PEER-RCV-2 says; `register` still changes the table.

### Turns and determinism

- **PEER-TURN-1** This unit's own turns, the handoff turns of PEER-RCV-1
  and the end turns of PEER-END-1, are passed to `options.enqueue` like the
  vat's, in the order they are created. The embedder runs the turns
  `enqueue` received, the vat's and this unit's, one at a time, each once,
  in the order received, while no method of the vat, of its sessions, of
  this peer or of its connections is running. Each turn does its work with
  the state when it runs, also when turns are run in another order; the
  order of messages of PEER-ORD-1 is promised only when they are run in the
  order received.
- **PEER-DET-1** The sequence of calls this unit makes to `options.dial`,
  `options.enqueue`, `options.random`, `Link.send` and `Link.close`, their
  arguments, and every value its methods return depend only on the
  options, the sequence of calls made into this peer, its connections, its
  vat and its sessions, the turns run, and what the embedder's functions
  return.

### Resources

- **PEER-NQ-1** Not counting time inside the vat's methods and turns, the
  dependency contracts' functions and the embedder's functions, each call
  of a method of this unit, each hook call, each `bootstrapMethods` and
  `fetch` call and each turn of this unit costs O(b + k + log n), where b
  is the total byte length of the swiss numbers, gift ids, keys, session
  ids and locators it reads, k the number of requests or withdrawals it
  runs, fails, breaks or drops, and n the number of entries of the tables it
  consults; except `close`, which costs O(sessions + requests).
- **PEER-NQ-2** The NQ-1 scaling tests for this unit cover, at n and 8n:
  n deposits and then n withdrawals of distinct gifts between one gifter
  session and one receiving session; n handoff gives received on one
  session, for one exporter that is reached by one dial, then the dial
  opened; and n requests waiting on one dial, then the dial failed.

### Message order

A *network* is a set of peers of this unit whose connections join them in
pairs: the operations one end passes to its `Link.send` are passed, in the
order sent, to `receive` of the other end's Connection, followed by one
`closed` if that end called `Link.close()`, and nothing is passed to
`receiveInvalid` or `failed`. Its *events* are: a peer running the first
of its queued turns; one end receiving the next operation, or the close,
sent to it; a pending dial being served (its `opened`, then the other
peer's `accept`); and the application sending its next message.

- **PEER-ORD-1** *Order on one reference.* In a network whose peers were
  all created with `flush: true` and run their turns as PEER-TURN-1 says,
  in the order received, let the application of one peer send on its vat
  V the messages m1, …, mk (k ≥ 2), in that order, by `vat.send` on one
  Ref r of V, with or without `answer: true`. Then, in every run of a
  family below in which no `close` is called, whatever event is chosen at
  each step: no session ends; every dial is served and its requests run;
  for every application object o and all i < j, if o's handler is called
  with mj's arguments, it was called with mi's arguments before; and once
  no event is left, one object has received all of m1, …, mk. A family
  starts with nothing queued and the presences it names held, each got by
  its holder's `enliven` of a sturdyref its owner registered, events then
  run until none was left; but one on B of an object of V is x's only
  argument instead. Sessions exist only between the peers they join; any other is
  dialled during the run. B, C
  and D are distinct peers other than the peer that owns V; *a presence on
  P of o* is the import Ref P's vat holds for object o of another peer.
  The families:
  - (a) r is an object of V, or a presence on V of an object of B;
  - (b) r is the promise that a send x, `vat.send(t, args, { answer:
    true })` on V before m1, returned, where t is a presence on V of object
    `bob` of B, and bob's handler returns, for x: another
    object of B (b1); a presence on B of an object of V (b2); or a
    presence on B of an object of C, which reaches V by a handoff (b3);
  - (c) as (b), but bob's handler sends a message with `answer: true` to a
    presence on B of an object `carol` of a peer Q, which is the peer
    that owns V, or C, and returns the promise that send returned; carol's handler returns
    carol itself, a presence on Q of `bob`, or, when Q is C, a presence on
    C of an object of D: two shortenings, one after the other.

  A case is a family and its choices, k, and the run: at each step one
  event, drawn at random among those that can happen, the application's
  sends included (in (b) and (c) the send of x first, then m1 to mk in
  order), until none can.
- **PEER-ORD-2** *Without flushing.* PEER-ORD-1 is not promised for peers
  created without `flush: true`. In the run of family (b2) in vectors N1
  to N4, flushing off, m2 (`w`) reaches the object before m1 (`z`); in
  vectors F1 to F4, the same steps with `flush: true`, `z` arrives first.

## Vectors

Each table below is a script: its rows run in order, in one scope, after
`reset()`, with `v` an empty object for naming values. Every cell is
JavaScript over the names the block below defines. To run a row: set `OUT =
[]`, run the **step**, then check that `OUT.map(show)` deep-equals
(`assert.deepStrictEqual`) the **output** (a JSON array of strings), that
`digest()` equals the **sha** cell, and, unless it is `-`, that the
**then** expression is `true`.

The block builds a small network in one process. `mk(name, flush)` makes a
peer whose location is `loc(name)` (transport `tcp-testing-only`,
designator `name`, no hints), with option `flush` when it is given, whose
turns go to `TURNS[name]` and whose dials go to `DIALS`; its random source
returns, on its n-th call (from 1), 32 bytes:
the character code of `name`'s first character, then n, then zeros
(`drawn(name, n)`). A connection is two half-connections, numbered from 1
in creation order; an operation sent on one is recorded in `OUT` and queued
as `decodeOp(encodeOp(op))`, and a `close()` is recorded and queued as an
end. `connect(i)` serves the i-th pending dial by calling its connection's
`opened` and then the other peer's `accept`; `refuse(i, reason)` calls its
`failed`; `dv(n)` hands the next queued item of half-connection n to its
receiving connection (`receive`, or `closed` for an end); `tn(name)` runs
peer `name`'s queued turns in order until it has none; `go()` runs
everything until nothing is left, choosing at each step the first queued
turn of the first peer that has one, else the first pending dial to a peer
made by `mk`, else the next item of the first half-connection that has one.
`raw(name, seed, to, i)` is a peer the script plays by hand, with the key
pair of `seed`: `send(op)` and `start(location)` are received by peer `to`
at once, and what `to` emits on that connection is only recorded.

`show` writes an emitted item as `<n>:<from>><to>` and the operation (or
`close`): `start <key> @<designator>`, `deliver <to> [<args>] <answerPos or
-> <resolveMe or ->`, `flush <to> <confirm>`, `abort <reason>`,
`gc-exports`, `gc-answers`.
Descriptors are `E<k>` (`desc:export`), `A<n>`, `IO<k>`, `IP<k>`; symbols
`'name`; byte strings `b"..."`; `err("...")` and `void` the records of the
Contract prose. 32-byte values are named: `a1` is the public key of the key
pair seeded by peer a's first draw, `#a3` the bytes of its third draw (a
gift id), `g`, `r`, `x`, `m` and `k` the public keys of the hand-played
peers and keys, `pid(a1)` a Public Identifier, `sid(a1,g)` the Session ID
of two keys. `give(receiverKey @exporter session gifterSide giftId)` is a
signed `desc:handoff-give` and `receive(receivingSession receivingSide
handoffCount give)` a signed `desc:handoff-receive`; either is followed by
`!` when its signature does not verify (a give under the key whose Public
Identifier is its `gifterSide`, a receive under its give's `receiverKey`).
A settlement is shown as `pending`, `fulfilled <value>` or `broken
<reason>`, a Ref as `ref:<type>`.

```js
// From the dependency contracts: symbol, record (syrup); peerLocator, sturdyRef, samePeer (locators);
// keyPairFromSeed, publicId, sessionId (crypto); encodeOp, decodeOp, descFromSyrup, descToSyrup,
// signEnvelope, verifyEnvelope, buildStartSession (messages); Ref (session).
// From this unit: createPeer. From node:crypto: createHash.
const sym = (s) => symbol(s);
const bytes = (s) => new TextEncoder().encode(s);
const hex = (h) => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));
const toHex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const err = (s) => record(symbol('desc:error'), [s]);
const VOID = record(symbol('void'), []);
const E = (k) => record(symbol('desc:export'), [BigInt(k)]);
const A = (n) => record(symbol('desc:answer'), [BigInt(n)]);
const IO = (k) => record(symbol('desc:import-object'), [BigInt(k)]);
const td = (d) => descFromSyrup(d);
const deliver = (to, args, answerPos, resolveMe) =>
  ({ type: 'op:deliver', to: td(to), args, answerPos, resolveMe: resolveMe === false ? false : td(resolveMe) });
const loc = (name) => peerLocator('tcp-testing-only', name);
const SEED_G = '4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb';
const SEED_R = '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60';
const SEED_M = 'c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7';
const SEED_S = '833fe62409237b9d62ec77587520911e9a759cec1d19755b7da901b96dca3d42';

let OUT = [];          // what the peers emit, in order: [label, op] or [label, 'close']
let P = {};            // peers by name, in creation order
let TURNS = {};        // each peer's queued turns
let DIALS = [];        // pending dials: { from, peer, conn }
let WIRES = [];        // half-connections in creation order: { label, q, target, closed }
let NAMES = new Map(); // hex of 32 bytes -> name used by show()
let KEYS = [];         // [name, publicKey] in registration order
let nwire = 0;
const CLOSE = 'close';

function nameKey(name, kp) {
  NAMES.set(toHex(kp.publicKey), name);
  NAMES.set(toHex(publicId(kp.publicKey)), `pid(${name})`);
  for (const [n2, k2] of KEYS) {
    const [x, y] = [name, n2].sort();
    NAMES.set(toHex(sessionId(publicId(kp.publicKey), publicId(k2))), `sid(${x},${y})`);
  }
  KEYS.push([name, kp.publicKey]);
}
// The bytes of the n-th draw (from 1) of peer `name`'s random source, and the key pair they seed.
function drawn(name, n) { const b = new Uint8Array(32); b[0] = name.charCodeAt(0); b[1] = n; return b; }
const kpOf = (name, n) => keyPairFromSeed(drawn(name, n));
function source(name) {
  let n = 0;
  return (length) => {
    n += 1;
    const b = drawn(name, n);
    NAMES.set(toHex(b), `#${name}${n}`);
    nameKey(`${name}${n}`, keyPairFromSeed(b));
    return b;
  };
}
function reset() {
  OUT = []; P = {}; TURNS = {}; DIALS = []; WIRES = []; NAMES = new Map(); KEYS = []; nwire = 0;
}
function mk(name, flush) {
  TURNS[name] = [];
  P[name] = createPeer({
    location: loc(name), random: source(name),
    enqueue: (t) => { TURNS[name].push(t); },
    dial: (peer, conn) => { DIALS.push({ from: name, peer, conn }); },
    ...(flush === undefined ? {} : { flush }),
  });
  return P[name];
}
function half(from, to) {
  const w = { label: `${++nwire}:${from}>${to}`, q: [], target: undefined, closed: false };
  WIRES.push(w);
  return w;
}
function linkOf(w) {
  return {
    send: (op) => { OUT.push([w.label, op]); if (!w.raw) w.q.push(decodeOp(encodeOp(op))); },
    close: () => { OUT.push([w.label, CLOSE]); if (!w.closed && !w.raw) { w.closed = true; w.q.push(CLOSE); } },
  };
}
// The i-th pending dial reaches peer `to` (a name in P).
function connect(i, to = DIALS[i].peer.designator) {
  const { from, conn } = DIALS.splice(i, 1)[0];
  const out = half(from, to);
  const back = half(to, from);
  conn.opened(linkOf(out));
  back.target = conn;
  out.target = P[to].accept(linkOf(back));
}
function refuse(i, reason = 'refused') { DIALS.splice(i, 1)[0].conn.failed(reason); }
function deliverOne(w) {
  const x = w.q.shift();
  if (x === CLOSE) w.target.closed(); else w.target.receive(x);
}
// Delivers the next queued item of half-connection number n.
const dv = (n) => deliverOne(WIRES[n - 1]);
// Runs the queued turns of peer `name`, in order, until it has none.
function tn(name) { while (TURNS[name].length > 0) TURNS[name].shift()(); }
// Runs everything until nothing is left: turns first (peers in creation order), then dials to
// peers in P, then one queued operation of the first half-connection that has one.
function go() {
  for (;;) {
    const n = Object.keys(P).find((k) => TURNS[k].length > 0);
    if (n !== undefined) { TURNS[n].shift()(); continue; }
    const d = DIALS.findIndex((x) => P[x.peer.designator] !== undefined);
    if (d >= 0) { connect(d); continue; }
    const w = WIRES.find((x) => x.q.length > 0);
    if (w !== undefined) { deliverOne(w); continue; }
    return;
  }
}
// A peer the script plays by hand, connected to peer `to`: inbound when `dialIndex` is undefined,
// else the answer to that pending dial of `to`. Its operations are received at once.
function raw(name, seed, to, dialIndex) {
  const kp = keyPairFromSeed(hex(seed));
  nameKey(name, kp);
  const out = half(to, name);
  out.raw = true;
  let conn;
  if (dialIndex === undefined) conn = P[to].accept(linkOf(out));
  else { conn = DIALS.splice(dialIndex, 1)[0].conn; conn.opened(linkOf(out)); }
  return {
    kp, conn, loc: loc(name),
    send: (op) => conn.receive(decodeOp(encodeOp(op))),
    start: (location = loc(name)) => conn.receive(decodeOp(encodeOp(buildStartSession(kp.privateKey, location)))),
  };
}
// A key pair from a seed, named for show().
function key(name, seed) { const kp = keyPairFromSeed(hex(seed)); nameKey(name, kp); return kp; }
// Settlement of a Ref of peer `p`, shown.
const st = (p, r) => show(P[p].vat.settlement(r));
const gift = (kp, fields) => signEnvelope(kp.privateKey, { type: 'desc:handoff-give', ...fields });

function show(x) {
  if (Array.isArray(x) && x.length === 2 && typeof x[0] === 'string' && /^\d+:/.test(x[0])) {
    return `${x[0]} ${x[1] === CLOSE ? 'close' : show(x[1])}`;
  }
  if (x instanceof Ref) return `ref:${x.type}`;
  if (typeof x === 'symbol') return `'${Symbol.keyFor(x)}`;
  if (typeof x === 'string') return JSON.stringify(x);
  if (typeof x === 'bigint') return `${x}n`;
  if (typeof x === 'number' || typeof x === 'boolean') return String(x);
  if (x instanceof Uint8Array) {
    const n = NAMES.get(toHex(x));
    if (n !== undefined) return n;
    if (x.every((c) => c >= 0x20 && c < 0x7f)) return `b"${new TextDecoder().decode(x)}"`;
    return x.length > 8 ? `0x${toHex(x.subarray(0, 4))}...(${x.length})` : `0x${toHex(x)}`;
  }
  if (Array.isArray(x)) return `[${x.map(show).join(' ')}]`;
  if (x.kind === 'record') {
    const l = typeof x.label === 'symbol' ? Symbol.keyFor(x.label) : '';
    const short = { 'desc:export': 'E', 'desc:answer': 'A', 'desc:import-object': 'IO', 'desc:import-promise': 'IP' }[l];
    if (short !== undefined) return `${short}${x.fields[0]}`;
    if (l === 'desc:error') return `err(${JSON.stringify(x.fields[0])})`;
    if (l === 'void') return 'void';
    if (l === 'desc:sig-envelope') return show(descFromSyrup(x));
    return `<${show(x.label)}${x.fields.map((f) => ' ' + show(f)).join('')}>`;
  }
  if (x.kind === 'struct') return `{${x.entries.map(([k, y]) => `${show(k)}:${show(y)}`).join(' ')}}`;
  if (x.state !== undefined) return x.state === 'pending' ? 'pending' : x.state === 'broken' ? `broken ${show(x.reason)}` : `fulfilled ${show(x.value)}`;
  switch (x.type) {
    case 'desc:export': return `E${x.position}`;
    case 'desc:answer': return `A${x.position}`;
    case 'desc:import-object': return `IO${x.position}`;
    case 'desc:import-promise': return `IP${x.position}`;
    case 'desc:sig-envelope': {
      const s = x.signed;
      if (s.type === 'desc:handoff-give') {
        const kp = KEYS.find(([n, k]) => toHex(publicId(k)) === toHex(s.gifterSide));
        const ok = kp !== undefined && verifyEnvelope(kp[1], x);
        return `give(${show(s.receiverKey)} @${s.exporterLocation.designator} ${show(s.session)} ${show(s.gifterSide)} ${show(s.giftId)})${ok ? '' : '!'}`;
      }
      const ok = verifyEnvelope(s.signedGive.signed.receiverKey, x);
      return `receive(${show(s.receivingSession)} ${show(s.receivingSide)} ${s.handoffCount} ${show(s.signedGive)})${ok ? '' : '!'}`;
    }
    case 'op:start-session': return `start ${show(x.sessionPubkey)} @${x.acceptableLocation.designator}`;
    case 'op:deliver': return `deliver ${show(x.to)} ${show(x.args)} ${x.answerPos === false ? '-' : x.answerPos} ${x.resolveMe === false ? '-' : show(x.resolveMe)}`;
    case 'op:abort': return `abort ${x.reason}`;
    case 'op:listen': return `listen ${show(x.to)} ${show(x.resolver)}`;
    case 'op:gc-exports': return `gc-exports [${x.exportPositions.join(' ')}] [${x.wireDeltas.join(' ')}]`;
    case 'op:flush': return `flush ${show(x.to)} ${show(x.confirm)}`;
    case 'op:gc-answers': return `gc-answers [${x.answerPositions.join(' ')}]`;
    default: return '?';
  }
}
// SHA-256 of the encodings of the operations in OUT, in order (closes skipped): first 16 hex digits;
// '-' when OUT holds no operation.
function digest() {
  const ops = OUT.filter(([, op]) => op !== CLOSE);
  if (ops.length === 0) return '-';
  const h = createHash('sha256');
  for (const [, op] of ops) h.update(encodeOp(op));
  return h.digest('hex').slice(0, 16);
}
```

### R: Sturdyrefs between two peers

| # | step | output | sha | then | IDs |
|---|---|---|---|---|---|
| R1 | `mk('a'); mk('b'); v.o = P.b.vat.makeObject((args) => ['b got', ...args]); P.b.register(bytes('obj'), v.o)` | `[]` | - | `P.a.vat.sessions.length === 0 && TURNS.a.length === 0` | PEER-API-1, PEER-REF-1 |
| R2 | `v.p = P.a.enliven(sturdyRef(loc('b'), bytes('obj')))` | `[]` | - | `v.p.type === 'promise' && st('a', v.p) === 'pending' && DIALS.length === 1 && DIALS[0].from === 'a' && samePeer(DIALS[0].peer, loc('b')) && DIALS[0].conn.session === undefined` | PEER-REF-2, PEER-DIAL-1, PEER-CONN-3 |
| R3 | `v.q = P.a.vat.send(v.p, ['hi'], { answer: true }); v.p2 = P.a.enliven(sturdyRef(loc('b'), bytes('obj')))` | `[]` | - | `DIALS.length === 1 && v.q.type === 'promise'` | PEER-DIAL-1, PEER-REF-2 |
| R4 | `go()` | `["1:a>b start a1 @a","2:b>a start b1 @b","1:a>b deliver E0 ['fetch b\"obj\"] 0 IO1","1:a>b deliver A0 [\"hi\"] 1 IO2","1:a>b deliver E0 ['fetch b\"obj\"] 2 IO3","2:b>a deliver E1 ['fulfill IO1] - -","2:b>a gc-exports [1] [1]","2:b>a deliver E2 ['fulfill [\"b got\" \"hi\"]] - -","2:b>a gc-exports [2] [1]","2:b>a deliver E3 ['fulfill IO1] - -","2:b>a gc-exports [3] [1]"]` | `7edb1a6121d29170` | `st('a', v.q) === 'fulfilled ["b got" "hi"]' && st('a', v.p) === 'fulfilled ref:import-object' && P.a.vat.settlement(v.p).value === P.a.vat.settlement(v.p2).value` | PEER-CONN-1, PEER-CONN-2, PEER-DIAL-2, PEER-DIAL-3, PEER-REF-2, PEER-KEY-1 |
| R5 | `v.p3 = P.a.enliven(sturdyRef(loc('b'), bytes('obj')))` | `["1:a>b deliver E0 ['fetch b\"obj\"] 3 IO4"]` | `97cd200b7e937e8a` | `st('a', v.p3) === 'pending'` | PEER-DIAL-1, PEER-REF-2 |
| R6 | `go(); v.p4 = P.a.enliven(sturdyRef(loc('b'), bytes('nope'))); go()` | `["2:b>a deliver E4 ['fulfill IO1] - -","2:b>a gc-exports [4] [1]","1:a>b deliver E0 ['fetch b\"nope\"] 4 IO5","2:b>a deliver E5 ['break err(\"unknown swiss number\")] - -","2:b>a gc-exports [5] [1]"]` | `1a259d2179a12309` | `st('a', v.p3) === 'fulfilled ref:import-object' && st('a', v.p4) === 'broken err("unknown swiss number")'` | PEER-REF-1, PEER-REF-2 |
| R7 | `v.m = P.a.vat.makeObject(() => 1n); P.a.register(bytes('me'), v.m); v.p5 = P.a.enliven(sturdyRef(loc('a'), bytes('me'))); v.p6 = P.a.enliven(sturdyRef(peerLocator('tcp-testing-only', 'a', [['port', '9']]), bytes('other')))` | `[]` | - | `P.a.vat.settlement(v.p5).value === v.m && st('a', v.p6) === 'broken err("unknown swiss number")' && DIALS.length === 0` | PEER-REF-3 |
| R8 | `P.b.register(bytes('obj'), undefined); v.p7 = P.a.enliven(sturdyRef(loc('b'), bytes('obj'))); go()` | `["1:a>b deliver E0 ['fetch b\"obj\"] 5 IO6","2:b>a deliver E6 ['break err(\"unknown swiss number\")] - -","2:b>a gc-exports [6] [1]"]` | `14721d0995316bb1` | `st('a', v.p7) === 'broken err("unknown swiss number")'` | PEER-REF-1 |

### D: Dials that fail

| # | step | output | sha | then | IDs |
|---|---|---|---|---|---|
| D1 | `mk('a'); v.p = P.a.enliven(sturdyRef(loc('z'), bytes('x'))); v.p2 = P.a.enliven(sturdyRef(loc('z'), bytes('y')))` | `[]` | - | `DIALS.length === 1` | PEER-DIAL-1 |
| D2 | `refuse(0)` | `[]` | - | `st('a', v.p) === 'broken err("refused")' && st('a', v.p2) === 'broken err("refused")' && TURNS.a.length === 0` | PEER-DIAL-4 |
| D3 | `v.p3 = P.a.enliven(sturdyRef(loc('m'), bytes('x'))); v.m = raw('m', SEED_M, 'a', 0)` | `["1:a>m start a1 @a"]` | `4ed49cc017abf733` | `DIALS.length === 0 && v.m.conn.session.state === 'handshaking'` | PEER-DIAL-2, PEER-CONN-3 |
| D4 | `v.m.start(loc('w'))` | `["1:a>m abort WRONG_PEER","1:a>m close"]` | `1442fe9777a4cfa9` | `st('a', v.p3) === 'pending' && TURNS.a.length === 1` | PEER-CONN-5, PEER-END-1 |
| D5 | `go()` | `[]` | - | `st('a', v.p3) === 'broken err("WRONG_PEER")'` | PEER-DIAL-5, PEER-END-2 |
| D6 | `v.p4 = P.a.enliven(sturdyRef(loc('m'), bytes('x'))); v.m2 = raw('m', SEED_M, 'a', 0); v.m2.send({ type: 'op:abort', reason: 'go away' }); go()` | `["2:a>m start a2 @a","2:a>m close"]` | `d9a67128a63f4996` | `st('a', v.p4) === 'broken err("go away")'` | PEER-DIAL-5 |
| D7 | `v.p5 = P.a.enliven(sturdyRef(loc('m'), bytes('x'))); v.m3 = raw('m', SEED_M, 'a', 0); v.m3.conn.closed(); go()` | `["3:a>m start a3 @a","3:a>m close"]` | `2dfe25c9193bb6bf` | `st('a', v.p5) === 'broken err("disconnected")'` | PEER-CONN-4, PEER-DIAL-5 |
| D8 | `v.p6 = P.a.enliven(sturdyRef(loc('m'), bytes('x'))); v.m4 = raw('m', SEED_M, 'a', 0); v.m4.conn.closed(); v.m4.conn.failed('timeout'); go()` | `["4:a>m start a4 @a","4:a>m close"]` | `7153f2d50deee48f` | `st('a', v.p6) === 'broken err("timeout")'` | PEER-DIAL-4, PEER-DIAL-5 |
| D9 | `v.p7 = P.a.enliven(sturdyRef(loc('m'), bytes('x'))); v.p8 = P.a.enliven(sturdyRef(loc('m'), bytes('y'))); v.m5 = raw('m', SEED_M, 'a', 0); v.m5.send({ type: 'op:abort', reason: 'CROSSED_HELLOS' }); go()` | `["5:a>m start a5 @a","5:a>m close"]` | `4ccd23fd691db013` | `st('a', v.p7) === 'pending' && st('a', v.p8) === 'pending' && v.m5.conn.session.state === 'ended' && DIALS.length === 0 && TURNS.a.length === 0` | PEER-DIAL-5 |
| D10 | `v.m5.conn.failed('timeout')` | `[]` | - | `st('a', v.p7) === 'broken err("timeout")' && st('a', v.p8) === 'broken err("timeout")' && TURNS.a.length === 0` | PEER-DIAL-4 |
| D11 | `v.p9 = P.a.enliven(sturdyRef(loc('m'), bytes('x')))` | `[]` | - | `DIALS.length === 1 && DIALS[0].conn !== v.m5.conn && st('a', v.p9) === 'pending'` | PEER-DIAL-1, PEER-DIAL-4 |
| D12 | `v.m5.conn.failed('again'); v.m6 = raw('m', SEED_M, 'a', 0); v.m6.start()` | `["6:a>m start a6 @a","6:a>m deliver E0 ['fetch b\"x\"] 0 IO1"]` | `687ee3bff856579a` | `DIALS.length === 0 && v.m6.conn.session.state === 'established' && st('a', v.p7) === 'broken err("timeout")'` | PEER-DIAL-4, PEER-DIAL-3 |

### X: Two peers dial each other at once

| # | step | output | sha | then | IDs |
|---|---|---|---|---|---|
| X1 | `mk('a'); mk('b'); P.a.register(bytes('o'), P.a.vat.makeObject(() => 'from a')); P.b.register(bytes('o'), P.b.vat.makeObject(() => 'from b'))` | `[]` | - | - | PEER-REF-1 |
| X2 | `v.pa = P.a.enliven(sturdyRef(loc('b'), bytes('o'))); v.pb = P.b.enliven(sturdyRef(loc('a'), bytes('o')))` | `[]` | - | `DIALS.length === 2` | PEER-DIAL-1 |
| X3 | `connect(0); connect(0)` | `["1:a>b start a1 @a","3:b>a start b2 @b"]` | `006314cff20750c0` | `P.a.vat.sessions.length === 2 && P.b.vat.sessions.length === 2` | PEER-DIAL-2, PEER-CONN-1, PEER-CONN-2 |
| X4 | `go()` | `["2:b>a abort CROSSED_HELLOS","2:b>a close","1:a>b close","4:a>b start a2 @a","4:a>b deliver E0 ['fetch b\"o\"] 0 IO1","3:b>a deliver E0 ['fetch b\"o\"] 0 IO1","4:a>b deliver E1 ['fulfill IO2] - -","4:a>b gc-exports [1] [1]","3:b>a deliver E1 ['fulfill IO2] - -","3:b>a gc-exports [1] [1]"]` | `2748518123a8cca1` | `P.a.vat.sessions.length === 1 && P.b.vat.sessions.length === 1 && P.a.vat.sessions[0] === WIRES[2].target.session && P.b.vat.sessions[0] === WIRES[3].target.session && st('a', v.pa) === 'fulfilled ref:import-object' && st('b', v.pb) === 'fulfilled ref:import-object'` | PEER-DIAL-3, PEER-DIAL-5, PEER-DIAL-7 |
| X5 | `v.ra = P.a.vat.send(v.pa, [], { answer: true }); v.rb = P.b.vat.send(v.pb, [], { answer: true }); go()` | `["4:a>b deliver E2 [] 1 IO3","3:b>a deliver E2 [] 1 IO3","4:a>b deliver E3 ['fulfill \"from a\"] - -","4:a>b gc-exports [3] [1]","3:b>a deliver E3 ['fulfill \"from b\"] - -","3:b>a gc-exports [3] [1]"]` | `7fa65a4b48ab32e0` | `st('a', v.ra) === 'fulfilled "from b"' && st('b', v.rb) === 'fulfilled "from a"'` | PEER-DIAL-6, PEER-DIAL-7 |
| X6 | `WIRES[1].target.failed('late'); WIRES[1].target.failed('late')` | `[]` | - | `WIRES[1].target.session.endReason === 'CROSSED_HELLOS' && st('a', v.pa) === 'fulfilled ref:import-object' && P.a.vat.sessions.length === 1 && DIALS.length === 0 && TURNS.a.length === 0` | PEER-DIAL-4, PEER-DIAL-7 |

### XD: Two peers dial each other, one connection established before the other dial is served

| # | step | output | sha | then | IDs |
|---|---|---|---|---|---|
| XD1 | `mk('a'); mk('b'); P.a.register(bytes('o'), P.a.vat.makeObject(() => 'from a')); P.b.register(bytes('o'), P.b.vat.makeObject(() => 'from b')); v.pa = P.a.enliven(sturdyRef(loc('b'), bytes('o'))); v.pb = P.b.enliven(sturdyRef(loc('a'), bytes('o'))); connect(0)` | `["1:a>b start a1 @a"]` | `4ed49cc017abf733` | `DIALS.length === 1 && DIALS[0].from === 'b' && WIRES[0].target.session.state === 'handshaking'` | PEER-CONN-2, PEER-DIAL-2 |
| XD2 | `dv(1)` | `["2:b>a start b1 @b","2:b>a deliver E0 ['fetch b\"o\"] 0 IO1"]` | `80e1f8397ec11bf8` | `WIRES[0].target.session.state === 'established' && st('b', v.pb) === 'pending'` | PEER-CONN-2, PEER-DIAL-3 |
| XD3 | `connect(0)` | `["3:b>a close"]` | - | `WIRES[3].target.session === undefined && WIRES[2].target.session.state === 'handshaking' && P.b.vat.sessions.length === 1` | PEER-DIAL-2, PEER-CONN-5 |
| XD4 | `v.ra = P.a.vat.send(v.pa, [], { answer: true }); v.rb = P.b.vat.send(v.pb, [], { answer: true }); go()` | `["2:b>a deliver A0 [] 1 IO2","1:a>b deliver E0 ['fetch b\"o\"] 0 IO1","1:a>b deliver A0 [] 1 IO2","2:b>a deliver E1 ['fulfill IO3] - -","2:b>a gc-exports [1] [1]","2:b>a deliver E2 ['fulfill \"from b\"] - -","2:b>a gc-exports [2] [1]","1:a>b deliver E1 ['fulfill IO3] - -","1:a>b gc-exports [1] [1]","1:a>b deliver E2 ['fulfill \"from a\"] - -","1:a>b gc-exports [2] [1]","4:a>b close"]` | `4af79055abed4a1e` | `P.a.vat.sessions.length === 1 && P.b.vat.sessions.length === 1 && WIRES[2].target.session.endReason === 'disconnected' && st('a', v.ra) === 'fulfilled "from b"' && st('b', v.rb) === 'fulfilled "from a"'` | PEER-DIAL-3, PEER-DIAL-7 |
| XD5 | `WIRES[3].target.failed('late')` | `[]` | - | `WIRES[3].target.session === undefined && st('b', v.pb) === 'fulfilled ref:import-object' && DIALS.length === 0 && TURNS.b.length === 0` | PEER-DIAL-4 |

### E: Exporter: deposits and withdrawals from a gifter g and a receiver r played by hand

| # | step | output | sha | then | IDs |
|---|---|---|---|---|---|
| E1 | `mk('a'); v.o = P.a.vat.makeObject((args) => ['o', ...args]); P.a.register(bytes('obj'), v.o); v.g = raw('g', SEED_G, 'a'); v.r = raw('r', SEED_R, 'a'); v.k = key('k', SEED_M)` | `[]` | - | - | PEER-CONN-1, PEER-KEY-1 |
| E2 | `v.g.start(); v.r.start(); v.G = v.g.conn.session; v.R = v.r.conn.session; v.give = (id, f = {}, kp = v.g.kp) => gift(kp, { receiverKey: v.k.publicKey, exporterLocation: loc('a'), session: v.G.sessionId, gifterSide: publicId(v.g.kp.publicKey), giftId: bytes(id), ...f }); v.rcv = (give, n, f = {}, kp = v.k) => signEnvelope(kp.privateKey, { type: 'desc:handoff-receive', receivingSession: v.R.sessionId, receivingSide: publicId(v.r.kp.publicKey), handoffCount: n, signedGive: give, ...f }); v.wd = (env, k) => v.r.send(deliver(E(0), [sym('withdraw-gift'), descToSyrup(env)], false, IO(k))); v.dep = (id, k) => v.g.send(deliver(E(0), [sym('deposit-gift'), bytes(id), E(1)], false, k === undefined ? false : IO(k)))` | `["1:a>g start a1 @a","2:a>r start a2 @a"]` | `556b47a2d3039829` | `v.G.state === 'established' && v.R.state === 'established'` | PEER-CONN-2, PEER-CONN-4 |
| E3 | `v.g.send(deliver(E(0), [sym('fetch'), bytes('obj')], false, IO(1))); go(); v.dep('g1', 2); go()` | `["1:a>g deliver E1 ['fulfill IO1] - -","1:a>g gc-exports [1] [1]","1:a>g deliver E2 ['fulfill void] - -","1:a>g gc-exports [2] [1]"]` | `d2ccc972449fdded` | - | PEER-EXP-2 |
| E4 | `v.wd(v.rcv(v.give('g1'), 0), 1); go()` | `["2:a>r deliver E1 ['fulfill IO1] - -","2:a>r gc-exports [1] [1]"]` | `3ef2c5b9e214ed9d` | - | PEER-EXP-3, PEER-EXP-4 |
| E5 | `v.wd(v.rcv(v.give('g2'), 1), 2); go()` | `[]` | - | `TURNS.a.length === 0` | PEER-EXP-4 |
| E6 | `v.dep('g2'); go()` | `["2:a>r deliver E2 ['fulfill IO1] - -","2:a>r gc-exports [2] [1]"]` | `dd2cf05b3df8cd3a` | - | PEER-EXP-2, PEER-EXP-4 |
| E7 | `v.dep('g1'); v.wd(v.rcv(v.give('g1'), 0), 3); go()` | `["2:a>r deliver E3 ['break err(\"handoff count reused\")] - -","2:a>r gc-exports [3] [1]"]` | `3b27c9c6a1d7ff3a` | - | PEER-EXP-3, PEER-EXP-5 |
| E8 | `v.wd(v.rcv(v.give('g1'), 4, {}, v.g.kp), 4); go()` | `["2:a>r deliver E4 ['break err(\"bad handoff-receive signature\")] - -","2:a>r gc-exports [4] [1]"]` | `6d8c4977c1407c86` | - | PEER-EXP-3 |
| E9 | `v.wd(v.rcv(v.give('g1'), 4, { receivingSession: v.G.sessionId }), 5); go()` | `["2:a>r deliver E5 ['break err(\"wrong receiving session\")] - -","2:a>r gc-exports [5] [1]"]` | `4252cb0f5bd09390` | - | PEER-EXP-3 |
| E10 | `v.wd(v.rcv(v.give('g1'), 4, { receivingSide: publicId(v.g.kp.publicKey) }), 6); go()` | `["2:a>r deliver E6 ['break err(\"wrong receiving side\")] - -","2:a>r gc-exports [6] [1]"]` | `3f9172762ead5aef` | - | PEER-EXP-3 |
| E11 | `v.wd(v.rcv(v.give('g1', { session: hex('11'.repeat(32)) }), 4), 7); go()` | `["2:a>r deliver E7 ['break err(\"unknown gifter session\")] - -","2:a>r gc-exports [7] [1]"]` | `15d6e7cd8c63c6d1` | - | PEER-EXP-3 |
| E12 | `v.wd(v.rcv(v.give('g1', { gifterSide: publicId(v.r.kp.publicKey) }), 4), 8); go()` | `["2:a>r deliver E8 ['break err(\"wrong gifter side\")] - -","2:a>r gc-exports [8] [1]"]` | `2d46bf113be818e9` | - | PEER-EXP-3 |
| E13 | `v.wd(v.rcv(v.give('g1', {}, v.k), 4), 9); go()` | `["2:a>r deliver E9 ['break err(\"bad handoff-give signature\")] - -","2:a>r gc-exports [9] [1]"]` | `bc16a073da107b37` | - | PEER-EXP-3 |
| E14 | `v.U = { session: hex('11'.repeat(32)) }; v.wd(v.rcv(v.give('g1'), 0, { receivingSession: v.G.sessionId, receivingSide: publicId(v.g.kp.publicKey) }), 10); v.wd(v.rcv(v.give('g1'), 0, { receivingSide: publicId(v.g.kp.publicKey) }, v.g.kp), 11); v.wd(v.rcv(v.give('g1', v.U), 0, {}, v.g.kp), 20); v.wd(v.rcv(v.give('g1', { ...v.U, gifterSide: publicId(v.r.kp.publicKey) }), 0), 21); v.wd(v.rcv(v.give('g1', { gifterSide: publicId(v.r.kp.publicKey) }, v.k), 0), 22); v.wd(v.rcv(v.give('g1', {}, v.k), 0), 23); v.wd(v.rcv(v.give('g7'), 11), 24); v.wd(v.rcv(v.give('g7'), 0), 25); go()` | `["2:a>r deliver E10 ['break err(\"wrong receiving session\")] - -","2:a>r gc-exports [10] [1]","2:a>r deliver E11 ['break err(\"wrong receiving side\")] - -","2:a>r gc-exports [11] [1]","2:a>r deliver E20 ['break err(\"bad handoff-receive signature\")] - -","2:a>r gc-exports [20] [1]","2:a>r deliver E21 ['break err(\"unknown gifter session\")] - -","2:a>r gc-exports [21] [1]","2:a>r deliver E22 ['break err(\"wrong gifter side\")] - -","2:a>r gc-exports [22] [1]","2:a>r deliver E23 ['break err(\"bad handoff-give signature\")] - -","2:a>r gc-exports [23] [1]","2:a>r deliver E25 ['break err(\"handoff count reused\")] - -","2:a>r gc-exports [25] [1]"]` | `d0a3748aa980f6e7` | - | PEER-EXP-3, PEER-EXP-5 |
| E15 | `v.wd(v.rcv(v.give('g1'), 4), 12); go()` | `["2:a>r deliver E12 ['fulfill IO1] - -","2:a>r gc-exports [12] [1]"]` | `0555cf8b266e5020` | - | PEER-EXP-4, PEER-EXP-5 |
| E16 | `v.wd(v.rcv(v.give('g3'), 5), 13); v.wd(v.rcv(v.give('g3'), 6), 14); v.dep('g3'); go()` | `["2:a>r deliver E14 ['break err(\"gift already claimed\")] - -","2:a>r gc-exports [14] [1]","2:a>r deliver E13 ['fulfill IO1] - -","2:a>r gc-exports [13] [1]"]` | `049df7558ccd751e` | - | PEER-EXP-2, PEER-EXP-3 |
| E17 | `v.g.send(deliver(E(0), [sym('deposit-gift'), 'g4', E(1)], false, IO(3))); v.g.send(deliver(E(0), [sym('deposit-gift'), new Uint8Array(1025), E(1)], false, IO(4))); v.g.send(deliver(E(0), [sym('deposit-gift'), bytes('g4')], false, IO(5))); v.g.send(deliver(E(0), [sym('deposit-gift'), bytes('g4'), 'x'], false, IO(6))); go()` | `["1:a>g deliver E3 ['break err(\"bad deposit-gift arguments\")] - -","1:a>g gc-exports [3] [1]","1:a>g deliver E4 ['break err(\"bad deposit-gift arguments\")] - -","1:a>g gc-exports [4] [1]","1:a>g deliver E5 ['break err(\"bad deposit-gift arguments\")] - -","1:a>g gc-exports [5] [1]","1:a>g deliver E6 ['break err(\"bad deposit-gift arguments\")] - -","1:a>g gc-exports [6] [1]"]` | `c966b7e940523675` | - | PEER-EXP-2 |
| E18 | `v.dep('g4', 7); v.dep('g4', 8); v.g.send(deliver(E(0), [sym('deposit-gift'), new Uint8Array(1024), E(1)], false, IO(9))); go()` | `["1:a>g deliver E7 ['fulfill void] - -","1:a>g gc-exports [7] [1]","1:a>g deliver E8 ['break err(\"gift id in use\")] - -","1:a>g gc-exports [8] [1]","1:a>g deliver E9 ['fulfill void] - -","1:a>g gc-exports [9] [1]"]` | `1e7bd5d467448053` | - | PEER-EXP-2 |
| E19 | `v.g.send(deliver(E(0), [sym('nope')], false, IO(10))); v.r.send(deliver(E(0), [sym('withdraw-gift'), 'x'], false, IO(15))); v.r.send(deliver(E(0), [sym('withdraw-gift'), descToSyrup(v.rcv(v.give('g4'), 9)), 'x'], false, IO(16))); go()` | `["1:a>g deliver E10 ['break err(\"unknown bootstrap method\")] - -","1:a>g gc-exports [10] [1]","2:a>r deliver E15 ['break err(\"bad withdraw-gift arguments\")] - -","2:a>r gc-exports [15] [1]","2:a>r deliver E16 ['break err(\"bad withdraw-gift arguments\")] - -","2:a>r gc-exports [16] [1]"]` | `6c37edccb07e8f69` | - | PEER-EXP-1, PEER-EXP-3 |
| E20 | `v.s = raw('s', SEED_S, 'a'); v.s.start(); v.s.send(deliver(E(0), [sym('withdraw-gift'), descToSyrup(v.rcv(v.give('g6'), 0, { receivingSession: v.s.conn.session.sessionId, receivingSide: publicId(v.s.kp.publicKey) }))], false, IO(1))); go(); v.s.send({ type: 'op:abort', reason: 'bye' }); go()` | `["3:a>s start a3 @a","3:a>s close"]` | `2dfe25c9193bb6bf` | - | PEER-EXP-4, PEER-END-1 |
| E21 | `v.wd(v.rcv(v.give('g6'), 10), 19); v.dep('g6'); go()` | `["2:a>r deliver E19 ['fulfill IO1] - -","2:a>r gc-exports [19] [1]"]` | `a3af84561bd8d912` | - | PEER-END-1, PEER-EXP-2 |
| E22 | `v.wd(v.rcv(v.give('g5'), 7), 17); go(); v.g.send({ type: 'op:abort', reason: 'bye' })` | `["1:a>g close"]` | - | `TURNS.a.length === 1` | PEER-END-1, PEER-CONN-5 |
| E23 | `go(); v.wd(v.rcv(v.give('g4'), 8), 18); go()` | `["2:a>r deliver E24 ['break err(\"gifter session ended\")] - -","2:a>r gc-exports [24] [1]","2:a>r deliver E17 ['break err(\"gifter session ended\")] - -","2:a>r gc-exports [17] [1]","2:a>r deliver E18 ['fulfill IO1] - -","2:a>r gc-exports [18] [1]"]` | `39f4042f5dbe6ff2` | - | PEER-END-1, PEER-END-2, PEER-EXP-3, PEER-EXP-4 |
| E24 | `v.wd(v.rcv(v.give('g9'), 2), 26); go()` | `["2:a>r deliver E26 ['break err(\"gifter session ended\")] - -","2:a>r gc-exports [26] [1]"]` | `3819bf9e4d09984f` | - | PEER-EXP-3, PEER-EXP-5 |
| E25 | `v.wd(v.rcv(v.give('', { giftId: new Uint8Array(1024) }), 2), 27); go()` | `["2:a>r deliver E27 ['fulfill IO1] - -","2:a>r gc-exports [27] [1]"]` | `194275f5f03f75ec` | - | PEER-END-1, PEER-EXP-4 |
| E26 | `v.wd(v.rcv(v.give('', { giftId: new Uint8Array(1024) }), 3), 28); go()` | `["2:a>r deliver E28 ['break err(\"unknown gifter session\")] - -","2:a>r gc-exports [28] [1]"]` | `f00a96180fc246e4` | - | PEER-END-1, PEER-EXP-3 |
| E27 | `v.keep = []; P.a.register(bytes('keep'), P.a.vat.makeObject((args) => { v.keep.push(args[0]); return true; })); v.r.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false)); v.r.send(deliver(A(0), [E(0)], false, false)); go(); v.r.send({ type: 'op:abort', reason: 'bye' }); go(); P.a.vat.send(v.keep[0], [sym('deposit-gift'), bytes('late'), v.o]); go()` | `["2:a>r close"]` | - | `v.keep[0] instanceof Ref && v.R.state === 'ended'` | PEER-EXP-1 |
| E28 | `v.t = raw('t', SEED_S, 'a'); v.t.start(); v.t.send(deliver(E(0), [sym('withdraw-gift'), descToSyrup(signEnvelope(v.k.privateKey, { type: 'desc:handoff-receive', receivingSession: v.t.conn.session.sessionId, receivingSide: publicId(v.t.kp.publicKey), handoffCount: 0, signedGive: gift(v.r.kp, { receiverKey: v.k.publicKey, exporterLocation: loc('a'), session: v.R.sessionId, gifterSide: publicId(v.r.kp.publicKey), giftId: bytes('late') }) }))], false, IO(1))); go()` | `["4:a>t start a4 @a","4:a>t deliver E1 ['break err(\"unknown gifter session\")] - -","4:a>t gc-exports [1] [1]"]` | `ec258a6e0dc309b1` | - | PEER-EXP-1, PEER-EXP-3 |

### G: Gifter: peer a hands an import from x to r, x and r played by hand

| # | step | output | sha | then | IDs |
|---|---|---|---|---|---|
| G1 | `mk('a'); v.x = raw('x', SEED_G, 'a'); v.r = raw('r', SEED_R, 'a'); v.x.start(); v.r.start(); v.X = v.x.conn.session; v.R = v.r.conn.session; P.a.register(bytes('keep'), P.a.vat.makeObject((args) => { v.imp = args[0]; return true; }))` | `["1:a>x start a1 @a","2:a>r start a2 @a"]` | `556b47a2d3039829` | - | PEER-CONN-1 |
| G2 | `v.x.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false)); v.x.send(deliver(A(0), [IO(5)], false, false)); go()` | `[]` | - | `v.imp.type === 'import-object'` | PEER-CONN-4 |
| G3 | `P.a.vat.send(v.R.bootstrap(), [sym('hi'), v.imp])` | `["1:a>x deliver E0 ['deposit-gift #a3 E5] - -","2:a>r deliver E0 ['hi give(r @x sid(a1,x) pid(a1) #a3)] - -"]` | `1641fa29b0cd2e28` | - | PEER-GIVE-1, PEER-GIVE-2, PEER-KEY-2 |
| G4 | `P.a.register(bytes('get'), P.a.vat.makeObject(() => v.imp)); v.r.send(deliver(E(0), [sym('fetch'), bytes('get')], 0, false)); v.r.send(deliver(A(0), [], false, IO(1))); go()` | `["1:a>x deliver E0 ['deposit-gift #a4 E5] - -","2:a>r deliver E1 ['fulfill give(r @x sid(a1,x) pid(a1) #a4)] - -","2:a>r gc-exports [1] [1]"]` | `60fb684e0dbd7f91` | - | PEER-GIVE-1, PEER-GIVE-2 |
| G5 | `v.q = P.a.vat.send(v.X.bootstrap(), [sym('make')], { answer: true }); P.a.vat.send(v.R.bootstrap(), [v.q, v.imp])` | `["1:a>x deliver E0 ['make] 0 IO1","1:a>x deliver E0 ['deposit-gift #a5 A0] - -","1:a>x deliver E0 ['deposit-gift #a6 E5] - -","2:a>r deliver E0 [give(r @x sid(a1,x) pid(a1) #a5) give(r @x sid(a1,x) pid(a1) #a6)] - -"]` | `d99e510f869c1077` | - | PEER-GIVE-1, PEER-GIVE-2 |
| G6 | `v.x.send({ type: 'op:abort', reason: 'bye' }); go(); v.a6 = P.a.vat.send(v.R.bootstrap(), [v.imp], { answer: true })` | `["1:a>x close"]` | - | `st('a', v.a6) === 'broken err("unpassable value")'` | PEER-GIVE-1 |

### RV: Receiver: gives from a gifter g played by hand, exporter x played by hand

| # | step | output | sha | then | IDs |
|---|---|---|---|---|---|
| RV1 | `mk('a'); v.g = raw('g', SEED_G, 'a'); v.g.start(); v.G = v.g.conn.session; v.got = []; v.hello = []; P.a.register(bytes('keep'), P.a.vat.makeObject((args) => { v.got.push(args[0]); if (args[0] instanceof Ref) v.hello.push(P.a.vat.send(args[0], ['hello'], { answer: true })); return true; })); v.g.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false)); v.give = (f = {}) => gift(v.g.kp, { receiverKey: kpOf('a', 1).publicKey, exporterLocation: loc('x'), session: hex('11'.repeat(32)), gifterSide: publicId(v.g.kp.publicKey), giftId: bytes('g1'), ...f }); v.send = (d) => v.g.send(deliver(A(0), [descToSyrup(d)], false, false)); go()` | `["1:a>g start a1 @a"]` | `4ed49cc017abf733` | - | PEER-CONN-1 |
| RV2 | `v.send(v.give({ receiverKey: v.g.kp.publicKey })); v.send(v.give({ exporterLocation: peerLocator('tcp-testing-only', 'a', [['port', '1']]) }))` | `[]` | - | `TURNS.a.length === 4 && v.got.length === 0 && v.hello.length === 0` | PEER-RCV-1, PEER-TURN-1 |
| RV3 | `go()` | `[]` | - | `v.got.length === 2 && st('a', v.got[0]) === 'broken err("not the receiver")' && st('a', v.got[1]) === 'broken err("exporter is this peer")' && DIALS.length === 0` | PEER-RCV-2 |
| RV4 | `v.send(v.give()); go()` | `[]` | - | `DIALS.length === 1 && samePeer(DIALS[0].peer, loc('x')) && st('a', v.got[2]) === 'pending'` | PEER-RCV-2, PEER-DIAL-1 |
| RV5 | `v.send(v.give({ giftId: bytes('g2') })); go(); v.x = raw('x', SEED_R, 'a', 0)` | `["2:a>x start a2 @a"]` | `d9a67128a63f4996` | `DIALS.length === 0` | PEER-DIAL-1, PEER-DIAL-2 |
| RV6 | `v.x.start()` | `["2:a>x deliver E0 ['withdraw-gift receive(sid(a2,x) pid(a2) 0 give(a1 @x 0x11111111...(32) pid(g) b\"g1\"))] 0 IO1","2:a>x deliver A0 [\"hello\"] 1 IO2","2:a>x deliver E0 ['withdraw-gift receive(sid(a2,x) pid(a2) 1 give(a1 @x 0x11111111...(32) pid(g) b\"g2\"))] 2 IO3","2:a>x deliver A2 [\"hello\"] 3 IO4"]` | `7503a7231b706ec8` | `st('a', v.got[2]) === 'pending' && P.a.vat.settlement(v.got[3]).state === 'pending'` | PEER-DIAL-3, PEER-RCV-3, PEER-RCV-4 |
| RV7 | `v.send(v.give({ giftId: bytes('g3') })); go()` | `["2:a>x deliver E0 ['withdraw-gift receive(sid(a2,x) pid(a2) 2 give(a1 @x 0x11111111...(32) pid(g) b\"g3\"))] 4 IO5","2:a>x deliver A4 [\"hello\"] 5 IO6"]` | `eed5140d3c828d16` | - | PEER-RCV-3, PEER-RCV-4 |
| RV8 | `v.x.send(deliver(E(1), [sym('fulfill'), IO(7)], false, false)); go(); v.h = P.a.vat.send(v.got[2], ['again'])` | `["2:a>x deliver E7 [\"again\"] - -"]` | `81efcc624db4f2ed` | `st('a', v.got[2]) === 'fulfilled ref:import-object'` | PEER-RCV-3 |
| RV9 | `v.send(v.give({ exporterLocation: loc('y') })); go(); refuse(0, 'no route'); v.send(v.give().signed); go()` | `[]` | - | `st('a', v.got[5]) === 'broken err("no route")' && v.got[6].type === 'desc:handoff-give' && v.got.length === 7` | PEER-DIAL-4, PEER-RCV-1 |

### H: A handoff among three peers: a gifts c's object to b

| # | step | output | sha | then | IDs |
|---|---|---|---|---|---|
| H1 | `mk('a'); mk('b'); mk('c'); P.c.register(bytes('obj'), P.c.vat.makeObject((args) => ['c got', ...args])); P.b.register(bytes('sink'), P.b.vat.makeObject((args) => { v.got = args[0]; v.r1 = P.b.vat.send(args[0], ['hello'], { answer: true }); return true; }))` | `[]` | - | - | PEER-API-1, PEER-REF-1 |
| H2 | `v.pc = P.a.enliven(sturdyRef(loc('c'), bytes('obj'))); v.pb = P.a.enliven(sturdyRef(loc('b'), bytes('sink'))); go()` | `["1:a>c start a1 @a","3:a>b start a2 @a","2:c>a start c1 @c","1:a>c deliver E0 ['fetch b\"obj\"] 0 IO1","2:c>a deliver E1 ['fulfill IO1] - -","2:c>a gc-exports [1] [1]","4:b>a start b1 @b","3:a>b deliver E0 ['fetch b\"sink\"] 0 IO1","4:b>a deliver E1 ['fulfill IO1] - -","4:b>a gc-exports [1] [1]"]` | `305e1ed3dc195e7e` | - | PEER-REF-2, PEER-DIAL-1, PEER-DIAL-3 |
| H3 | `v.imp = P.a.vat.settlement(v.pc).value; P.a.vat.send(v.pb, [v.imp])` | `["1:a>c deliver E0 ['deposit-gift #a3 E1] - -","3:a>b deliver E1 [give(b1 @c sid(a1,c1) pid(a1) #a3)] - -"]` | `f089a506bab11b11` | `v.imp.type === 'import-object'` | PEER-GIVE-1, PEER-GIVE-2 |
| H4 | `go()` | `["5:b>c start b2 @b","6:c>b start c2 @c","5:b>c deliver E0 ['withdraw-gift receive(sid(b2,c2) pid(b2) 0 give(b1 @c sid(a1,c1) pid(a1) #a3))] 0 IO1","5:b>c deliver A0 [\"hello\"] 1 IO2","6:c>b deliver E1 ['fulfill IO1] - -","6:c>b gc-exports [1] [1]","6:c>b deliver E2 ['fulfill [\"c got\" \"hello\"]] - -","6:c>b gc-exports [2] [1]"]` | `75ea71f0c8f24eaf` | `v.got.type === 'promise' && st('b', v.r1) === 'fulfilled ["c got" "hello"]' && P.b.vat.sessions.length === 2 && P.c.vat.sessions.length === 2` | PEER-RCV-1, PEER-RCV-3, PEER-RCV-4, PEER-EXP-2, PEER-EXP-4 |

### XC: Crossed dials, each side receiving the other's dialled start first

| # | step | output | sha | then | IDs |
|---|---|---|---|---|---|
| XC1 | `mk('a'); mk('b'); P.a.register(bytes('o'), P.a.vat.makeObject(() => 'from a')); P.b.register(bytes('o'), P.b.vat.makeObject(() => 'from b')); v.pa = P.a.enliven(sturdyRef(loc('b'), bytes('o'))); v.pb = P.b.enliven(sturdyRef(loc('a'), bytes('o'))); connect(0); connect(0)` | `["1:a>b start a1 @a","3:b>a start b2 @b"]` | `006314cff20750c0` | - | PEER-DIAL-2, PEER-CONN-1, PEER-CONN-2 |
| XC2 | `dv(1); dv(3)` | `["2:b>a abort CROSSED_HELLOS","2:b>a close","1:a>b abort CROSSED_HELLOS","1:a>b close","4:a>b start a2 @a","4:a>b deliver E0 ['fetch b\"o\"] 0 IO1"]` | `a4d73b6679aa017a` | `P.a.vat.sessions.length === 1 && P.b.vat.sessions.length === 1 && P.a.vat.sessions[0] === WIRES[2].target.session` | PEER-DIAL-3, PEER-CONN-5 |
| XC3 | `go(); v.ra = P.a.vat.send(v.pa, [], { answer: true }); v.rb = P.b.vat.send(v.pb, [], { answer: true }); go()` | `["3:b>a deliver E0 ['fetch b\"o\"] 0 IO1","4:a>b deliver E1 ['fulfill IO2] - -","4:a>b gc-exports [1] [1]","3:b>a deliver E1 ['fulfill IO2] - -","3:b>a gc-exports [1] [1]","4:a>b deliver E2 [] 1 IO3","3:b>a deliver E2 [] 1 IO3","4:a>b deliver E3 ['fulfill \"from a\"] - -","4:a>b gc-exports [3] [1]","3:b>a deliver E3 ['fulfill \"from b\"] - -","3:b>a gc-exports [3] [1]"]` | `0ea07fd3bb61615b` | `st('a', v.ra) === 'fulfilled "from b"' && st('b', v.rb) === 'fulfilled "from a"'` | PEER-DIAL-3, PEER-DIAL-7 |

### Z: Closing a peer

| # | step | output | sha | then | IDs |
|---|---|---|---|---|---|
| Z1 | `mk('a'); mk('b'); P.b.register(bytes('o'), P.b.vat.makeObject(() => 1n)); v.p = P.a.enliven(sturdyRef(loc('b'), bytes('o'))); go(); v.p2 = P.a.enliven(sturdyRef(loc('z'), bytes('o')))` | `["1:a>b start a1 @a","2:b>a start b1 @b","1:a>b deliver E0 ['fetch b\"o\"] 0 IO1","2:b>a deliver E1 ['fulfill IO1] - -","2:b>a gc-exports [1] [1]"]` | `c6dfd5cde6e63cfc` | `DIALS.length === 1` | PEER-DIAL-1 |
| Z2 | `P.a.close('bye'); P.a.close('again')` | `["1:a>b abort bye","1:a>b close"]` | `eb452ae85d1ecfd6` | `P.a.vat.sessions.length === 0 && st('a', v.p2) === 'broken err("bye")'` | PEER-CLOSE-1 |
| Z3 | `go(); v.p3 = P.a.enliven(sturdyRef(loc('b'), bytes('o'))); v.m = raw('m', SEED_M, 'a'); v.z = raw('z', SEED_G, 'a', 0)` | `["2:b>a close","3:a>m close","4:a>z close"]` | - | `st('a', v.p3) === 'broken err("bye")' && v.m.conn.session === undefined && v.z.conn.session === undefined && P.b.vat.sessions.length === 0` | PEER-CLOSE-2 |

### F: Shortening to the sender's own object, flushing on

| # | step | output | sha | then | IDs |
|---|---|---|---|---|---|
| F1 | `mk('a', true); mk('b', true); v.log = []; v.ao = P.a.vat.makeObject((args) => { v.log.push(args[0]); return true; }); P.b.register(bytes('bob'), P.b.vat.makeObject((args) => args[0])); v.pb = P.a.enliven(sturdyRef(loc('b'), bytes('bob'))); go(); v.bob = P.a.vat.settlement(v.pb).value` | `["1:a>b start a1 @a","2:b>a start b1 @b","1:a>b deliver E0 ['fetch b\"bob\"] 0 IO1","2:b>a deliver E1 ['fulfill IO1] - -","2:b>a gc-exports [1] [1]"]` | `59986ecd1de88e38` | `v.bob.type === 'import-object'` | PEER-CONN-6 |
| F2 | `v.q = P.a.vat.send(v.bob, [v.ao], { answer: true }); dv(1); tn('b')` | `["1:a>b deliver E1 [IO2] 1 IO3","2:b>a flush E3 IO2","2:b>a gc-exports [3] [1]"]` | `08d1a4c83d09d19d` | - | PEER-CONN-6 |
| F3 | `P.a.vat.send(v.q, ['z']); dv(2); tn('a')` | `["1:a>b deliver A1 [\"z\"] - -","1:a>b deliver E2 ['fulfill IO4] - -","1:a>b gc-exports [2] [1]"]` | `5fed3bdbd402e301` | - | PEER-CONN-6 |
| F4 | `P.a.vat.send(v.q, ['w']); go()` | `["2:b>a deliver E2 [\"z\"] - -","2:b>a deliver E4 ['fulfill E2] - -","2:b>a gc-exports [4] [1]"]` | `48836dfc4c860401` | `v.log.join() === 'z,w'` | PEER-ORD-1, PEER-ORD-2 |

### N: The same steps, flushing off

| # | step | output | sha | then | IDs |
|---|---|---|---|---|---|
| N1 | `mk('a'); mk('b'); v.log = []; v.ao = P.a.vat.makeObject((args) => { v.log.push(args[0]); return true; }); P.b.register(bytes('bob'), P.b.vat.makeObject((args) => args[0])); v.pb = P.a.enliven(sturdyRef(loc('b'), bytes('bob'))); go(); v.bob = P.a.vat.settlement(v.pb).value` | `["1:a>b start a1 @a","2:b>a start b1 @b","1:a>b deliver E0 ['fetch b\"bob\"] 0 IO1","2:b>a deliver E1 ['fulfill IO1] - -","2:b>a gc-exports [1] [1]"]` | `59986ecd1de88e38` | `v.bob.type === 'import-object'` | PEER-CONN-6 |
| N2 | `v.q = P.a.vat.send(v.bob, [v.ao], { answer: true }); dv(1); tn('b')` | `["1:a>b deliver E1 [IO2] 1 IO3","2:b>a deliver E3 ['fulfill E2] - -","2:b>a gc-exports [3] [1]"]` | `2d7d998c24f8d92e` | - | PEER-CONN-6 |
| N3 | `P.a.vat.send(v.q, ['z']); dv(2); tn('a')` | `["1:a>b deliver A1 [\"z\"] - -"]` | `4f1f4c4f226abaed` | - | PEER-CONN-6 |
| N4 | `P.a.vat.send(v.q, ['w']); go()` | `["2:b>a deliver E2 [\"z\"] - -"]` | `61433ec2df167644` | `v.log.join() === 'w,z'` | PEER-ORD-2 |

How they were checked: every row was run on Node v22 against a
transcription of this node's requirements written for the purpose, built on
a transcription of the `session` node and the syrup, locators, crypto and
messages units, after being extracted back out of this file by a script
(the block above included). PEER-ORD-1 was sampled with the same
transcription, k = 3, 300 or 400 runs of random events for each of (a),
(b1) to (b3) and five cases of (c), m1 to mk sent without and with
`answer: true`, the presences obtained as PEER-ORD-1 says: with `flush:
true` no run lost the order, left a message undelivered or ended a
session; with flushing off every family but (a) and (b1) lost the order
in some runs. PEER-DIAL-7 was sampled with the
same transcription in 26,000 runs of random events, with and without
`flush: true`: none failed it, and without the exception of PEER-DIAL-5
or the `close` of PEER-DIAL-2 some runs did. In 12,000 further runs
`failed` was called twice on each dialled Connection once no event was
left, and changed nothing; calling it during the run on a dialled Connection whose
session had ended failed requests in 330 of 3,000 runs. A transcription of
the requirements other than PEER-CONN-6, built on a transcription of the
`session` node and joined to the
`netlayer-tcp` unit by about 40 lines of glue (an outbound connection's
handlers forward to the Connection the `dial` call gave, found when the
connect promise fulfils, which happens before any operation of it is
read), with the suite's test objects registered under their swiss numbers
and a sturdyref enlivener that calls `enliven`, passed all 24 tests of the
pinned conformance suite (ocapn-test-suite 31f0b80) in each of four runs,
the seven of `tests/third_party_handoffs.py` and the two crossed-hellos
tests of `tests/op_start_session.py` included.

## Decisions

- The peer creates its vat with its own hooks and exposes it (PEER-API-1;
  `peer-owns-vat`).
- The transport is joined through `Link`, `Connection` and `dial`, every
  event being a synchronous call (PEER-CONN-1 to PEER-CONN-5, PEER-DIAL-1,
  PEER-DIAL-2, PEER-DIAL-4; `peer-transport-interface`).
- Every session gets a fresh key pair from the injected random source, and
  gift ids come from the same source (PEER-KEY-1, PEER-KEY-2;
  `peer-session-key-pairs`).
- One dial per peer at a time; requests wait on it and run on the first
  session with that peer to be established, or fail with the dial's reason
  (PEER-DIAL-1, PEER-DIAL-3 to PEER-DIAL-5; `peer-dial-requests`).
- A request runs once, only on an established session; an accepted
  session speaks after the dialler, a late dialled connection is closed,
  and a dial whose own session lost crossed hellos waits for the other
  connection, so crossed dials fail no request (PEER-CONN-2, PEER-DIAL-2,
  PEER-DIAL-5 to PEER-DIAL-7; `peer-crossed-dial-requests`,
  `session-handshake-checks`).
- The embedder may end a dial left pending after its link was closed, by
  `failed`, and chooses when; this unit keeps no timer (PEER-DIAL-4,
  PEER-DIAL-5; `peer-dial-timeout`).
- `enliven` always returns a local promise, resolved with the `fetch`
  question once a session exists, and serves this peer's own sturdyrefs
  locally (PEER-REF-2, PEER-REF-3; `peer-enliven-promise`).
- The Gifter deposits with a delivery that asks no answer, inside the
  export hook, and never declines a handoff (PEER-GIVE-1, PEER-GIVE-2;
  `peer-gifter-handoff`).
- The Receiver hands the application a local promise at once, checks only
  the receiver key and that the Exporter is another peer, withdraws in a
  turn, and breaks the promise on failure without aborting a session
  (PEER-RCV-1 to PEER-RCV-4; `peer-receiver-handoff`).
- The Exporter checks a withdrawal in a fixed order, refuses by a broken
  answer, and uses a handoff count only on success (PEER-EXP-1,
  PEER-EXP-3, PEER-EXP-5; `peer-exporter-checks`).
- Gifts are held per gifter session and gift id, one deposit and one
  waiting withdrawal per key; a held gift outlives its gifter session, and
  the withdrawals waiting under that session are broken when it ends
  (PEER-EXP-2 to PEER-EXP-4, PEER-END-1, PEER-END-2; `peer-gift-table`).
- The vat's greatest Value depth is the embedder's option (PEER-API-1;
  `session-value-depth`).
- This unit's own work that needs the vat after a hook or an `onEnd` is a
  turn passed to the same `enqueue` (PEER-TURN-1, PEER-RCV-1, PEER-END-1;
  `peer-own-turns`).
- `close` aborts every session, fails every pending request and refuses
  later connections (PEER-CLOSE-1, PEER-CLOSE-2; `peer-close`).
- A peer created with `flush: true` opens every session with flushing on,
  and one created without it none (PEER-CONN-6; `peer-flush-option`).
- The embedder runs the peer's turns one at a time in the order queued,
  and message order is promised only for peers run that way (PEER-TURN-1,
  PEER-ORD-1; `peer-turn-order`).
- Messages one vat sends on one reference reach their object in the order
  sent, promised only where every peer flushes (PEER-ORD-1, PEER-ORD-2;
  `e2e-reference-fifo`, `ordering-flush-gating`).

## Open questions

None.
