---
id: session
kind: behaviour
prefix: SES
target: ts
depends: [messages, crypto, locators, syrup]
upstream:
  - ocapn:draft-specifications/CapTP Specification.md
  - ocapn-test-suite:utils/captp.py
  - ocapn-test-suite:tests/op_start_session.py
  - ocapn-test-suite:tests/op_deliver.py
  - ocapn-test-suite:tests/op_listen.py
  - ocapn-test-suite:tests/op_gc.py
  - ocapn-test-suite:tests/op_abort.py
---
# CapTP session engine: one connection between two peers, from handshake to abort

This unit is the CapTP state machine for one connection, in the dialect the
`messages` unit encodes (the CapTP draft pinned at d05fd19). It performs the
handshake, serves the bootstrap object at position 0 and its `fetch` method,
delivers `op:deliver` messages to objects the embedder supplies as plain
functions, keeps the import, export and answer tables, pipelines messages on
answers and on remote promises, answers `op:listen`, notifies resolvers,
counts references for `op:gc-exports` and `op:gc-answers`, and ends the
session on `op:abort`. It does no I/O and has no clock or randomness: the
embedder hands it decoded operations one at a time, receives the operations
it emits through a sink, and runs the turns it enqueues. Values are Syrup
values in which references appear as this unit's `Ref` objects. Third-party
handoffs, `op:flush`, crossed or duplicate connections and the passable-value
layer are outside it; the seams it leaves for them are the `bootstrapMethods`
option, handoff descriptors carried through values unchanged, and `Ref`
objects owned by one session. One `receive` call corresponds to one `Receive`
step of the `ordering` model, one turn to one `Deliver` step, a `send` to an
`AppSend`, and the `op:listen` a `whenSettled` call sends to a `Listen`.

## Contract

```ts
import type { PeerLocator } from '../locators/index.ts';
import type { KeyPair } from '../crypto/index.ts';
import type { Op, DescSigEnvelope, DescHandoffGive, DescHandoffReceive } from '../messages/index.ts';

// ---------- Values ----------

/** The handoff descriptors, carried through values unchanged (SES-VAL-2, SES-VAL-3). */
export type HandoffDesc = DescSigEnvelope | DescHandoffGive | DescHandoffReceive;

export type Value =
  | boolean
  | bigint
  | number
  | string
  | symbol
  | Uint8Array
  | ValueList
  | ValueStruct
  | ValueRecord
  | Ref
  | HandoffDesc;

export type ValueList = readonly Value[];

export interface ValueStruct {
  readonly kind: 'struct';
  readonly entries: readonly (readonly [key: Value, value: Value])[];
}

export interface ValueRecord {
  readonly kind: 'record';
  readonly label: Value;
  readonly fields: readonly Value[];
}

/** Maximum container depth of a Value (SES-VAL-1). */
export declare const MAX_VALUE_DEPTH: 1000;

// ---------- References ----------

export type RefType = 'object' | 'promise' | 'resolver' | 'import-object' | 'import-promise' | 'question';

/** A reference. Created only by a Session; belongs to that Session (SES-API-4). */
export declare class Ref {
  private constructor();
  readonly type: RefType;
}

export type Settlement =
  | { readonly state: 'pending' }
  | { readonly state: 'fulfilled'; readonly value: Value }
  | { readonly state: 'broken'; readonly reason: Value };

// ---------- Errors ----------

export type SessionErrorCode =
  | 'NOT_ESTABLISHED' | 'ENDED' | 'FOREIGN_REF' | 'RELEASED' | 'NOT_RESOLVER' | 'TOO_DEEP';

export declare class SessionError extends Error {
  readonly name: 'SessionError';
  readonly code: SessionErrorCode;
  constructor(code: SessionErrorCode, message: string);
}

// ---------- Session ----------

/** An object's behaviour: called in a turn with the message's arguments; returns the result. */
export type Handler = (args: ValueList) => Value;

/** A unit of work the engine hands to `enqueue`; the embedder calls it later (SES-TURN-1). */
export type Turn = () => void;

export interface SessionOptions {
  /** This side's per-session key pair. */
  readonly keyPair: KeyPair;
  /** This side's acceptable-location. */
  readonly location: PeerLocator;
  /** Receives every operation the engine sends, in order (SES-OUT-1). */
  readonly output: (op: Op) => void;
  /** Receives every turn the engine creates, in order (SES-TURN-1). */
  readonly enqueue: (turn: Turn) => void;
  /** The peer this side dialed, if any (SES-HS-2). */
  readonly expectedPeer?: PeerLocator;
  /** Resolves a swiss number for the bootstrap object's `fetch` (SES-BOOT-1). */
  readonly fetch?: (swissNum: Uint8Array) => Ref | undefined;
  /** Handles bootstrap messages other than `fetch` (SES-BOOT-2). */
  readonly bootstrapMethods?: Handler;
  /** Called once when the session ends (SES-END-1). */
  readonly onEnd?: (reason: string) => void;
}

export interface SendOptions {
  /** true: the send asks for a result and returns a promise Ref (SES-SND-2). */
  readonly answer?: boolean;
}

export type SessionState = 'handshaking' | 'established' | 'ended';

export interface Session {
  readonly state: SessionState;
  /** The Session ID, once established (SES-HS-3). */
  readonly sessionId: Uint8Array | undefined;
  readonly peerPublicKey: Uint8Array | undefined;
  readonly peerLocation: PeerLocator | undefined;
  /** Why the session ended, once ended (SES-END-1). */
  readonly endReason: string | undefined;

  /** One operation received from the peer, as the messages decoders return it. */
  receive(op: Op): void;
  /** The transport could not decode the peer's next operation (SES-ERR-1). */
  receiveInvalid(error: unknown): void;
  /** Ends the session from this side, sending `op:abort` (SES-END-2). */
  abort(reason: string): void;
  /** The transport closed without an `op:abort` (SES-END-1). */
  disconnected(): void;

  /** The peer's bootstrap object, `import-object` position 0. */
  bootstrap(): Ref;
  makeObject(handler: Handler): Ref;
  makePromise(): { readonly promise: Ref; readonly resolver: Ref };
  resolve(resolver: Ref, value: Value): void;
  breakPromise(resolver: Ref, reason: Value): void;
  send(target: Ref, args: ValueList, options?: SendOptions): Ref | undefined;
  whenSettled(ref: Ref, callback: (settlement: Settlement) => void): void;
  settlement(ref: Ref): Settlement;
  release(ref: Ref): void;
}

export declare function createSession(options: SessionOptions): Session;
```

Observable behaviour that the types do not show:

- **Closed world.** What this Contract and the Requirements do not state is
  outside the contract: callers must not depend on it and checks must not
  assert it (decision `closed-world-contracts`). The embedder is trusted:
  its arguments are assumed to be genuine values of their declared types,
  acyclic, and, apart from the faults SessionError reports, valid for the
  dependency contracts (a valid locator, an `Op` deep-equal to one the
  messages decoders return, strings that syrup `encode` accepts). The peer is
  not trusted: every operation `receive` accepts is inside the contract,
  whatever its positions and contents.
- **Throws.** A Session method throws only a `SessionError` (`instanceof
  SessionError`, `instanceof Error`) with the code the requirements give;
  `message` is not part of the contract. `receive`, `receiveInvalid`,
  `abort`, `disconnected`, `release` (except `FOREIGN_REF`) and the turns
  never throw on their own account: a peer's fault is answered by
  `op:abort` (SES-ERR-2), and an exception thrown by a `Handler`, `fetch` or
  `bootstrapMethods` breaks the promise for its result (SES-OBJ-2). What a
  settlement callback throws propagates out of the turn that called it,
  unchanged, after the engine's state for that turn is complete. If
  `output`, `enqueue` or `onEnd` throws, or calls a method of the session,
  the behaviour is outside the contract.
- **Re-entrancy.** Handlers, `fetch`, `bootstrapMethods` and settlement
  callbacks run only inside turns (SES-TURN-1) and may call every Session
  method. The engine never calls them from inside a Session method.
- **Values.** The engine reads a `Value` by SES-VAL-1. Every Value it hands
  out (handler arguments, settlement values and reasons) is deeply frozen
  except its `Uint8Array`s, which are not to be mutated. `Ref` objects are
  compared by identity (`===`). Whether a container or byte array handed out
  is a new object or one of the received operation is outside the contract.
- **Determinism.** The sequence of `output`, `enqueue`, `fetch`,
  `bootstrapMethods` and `onEnd` calls, their arguments, and every value a
  method returns depend only on the options, the sequence of method calls
  and turns, and what the embedder's functions return (DET-1).
- **Resources.** SES-NQ-1 to SES-NQ-3.

## Requirements

### Surface

- **SES-API-1** `createSession(options)` returns a new Session in state
  `'handshaking'`. Before it returns, it calls `options.output` exactly once,
  with an operation deep-equal to `buildStartSession(options.keyPair.privateKey,
  options.location)`, and calls no other option.
- **SES-API-2** `sessionId`, `peerPublicKey` and `peerLocation` are
  `undefined` until the session becomes established and are then set once
  (SES-HS-3), also after it ends. `endReason` is `undefined` until the
  session ends and is then the reason SES-END-1 gives. `state` moves only
  from `'handshaking'` to `'established'`, and from either to `'ended'`.
- **SES-API-3** `send` and `bootstrap` throw `NOT_ESTABLISHED` in state
  `'handshaking'` and `ENDED` in state `'ended'`, before any other check.
  Every other method may be called in every state, with the effects the
  requirements give for that state.
- **SES-API-4** Every `Ref` belongs to the Session that created it. A method
  given a Ref of another Session as its `target`, `resolver` or `ref`
  argument, or anywhere inside a Value argument, throws `FOREIGN_REF`.
- **SES-API-5** `new SessionError(code, message)` is an `Error` with `name
  === 'SessionError'` and the given `code` and `message`.
- **SES-API-6** `makeObject(handler)` returns a new Ref of type `'object'`
  whose deliveries call `handler` (SES-OBJ-1). `makePromise()` returns a new
  frozen object holding a new unresolved Ref of type `'promise'` and a new
  Ref of type `'resolver'` that resolves it (SES-RSV-1).
- **SES-API-7** Checks of `send`, `resolve` and `breakPromise` are made in
  this order, and the first failure is thrown before any effect: the state
  (SES-API-3, `send` only); the target or resolver Ref (`FOREIGN_REF`, then
  `RELEASED` for a Ref the application released, SES-REL-1, then, for
  `resolve` and `breakPromise`, `NOT_RESOLVER` unless its type is
  `'resolver'`); then the Value argument (`args`, `value`, `reason`) by a
  depth-first pre-order walk (SES-VAL-1), the first Ref of another session
  (`FOREIGN_REF`) or released by the application (`RELEASED`) in walk order,
  and after the walk `TOO_DEEP` if its depth exceeds `MAX_VALUE_DEPTH`.
  `whenSettled` and `settlement` check their Ref as the target is checked.

### Values

- **SES-VAL-1** *Reading a Value.* A value `x` is: a reference if `x
  instanceof Ref`; a byte array if `x instanceof Uint8Array`; a list if
  `Array.isArray(x)`; a struct or record if it is an object whose `kind` is
  `'struct'` or `'record'`; a handoff descriptor if it is an object whose
  `type` is `'desc:sig-envelope'`, `'desc:handoff-give'` or
  `'desc:handoff-receive'`; otherwise a boolean, bigint, number, string or
  symbol leaf. Lists, structs and records are containers, with the children
  of MSG-WALK-1; references and handoff descriptors are leaves. A Value has
  depth 1 and a child its parent's depth plus 1; `MAX_VALUE_DEPTH` is 1000.
- **SES-VAL-2** *Incoming values.* The Value the engine makes from a
  received `args` list is that list with every descriptor occurrence
  (MSG-WALK-2) replaced, in walk order: `desc:import-object k` and
  `desc:import-promise k` by the import Ref of SES-IMP-1; `desc:export 0` by
  this session's bootstrap object, a Ref of type `'object'` (always the same
  Ref); `desc:export k`
  (k ≥ 1) by the Ref exported at k (SES-EXP-1); `desc:answer n` by the
  answer promise at n (SES-DLV-2); a handoff descriptor by the typed
  descriptor `collectDescriptors` returns for it. Everything else is kept:
  lists, structs and records with the same children in the same order, and
  every leaf deep-equal to the received one.
- **SES-VAL-3** *Outgoing values.* The Syrup value the engine emits for a
  Value is that Value with every Ref replaced by `descToSyrup` of its
  descriptor (SES-EXP-1, SES-EXP-2) and every handoff descriptor replaced by
  `descToSyrup` of it, in walk order, containers rebuilt with the same
  children in order, leaves kept. Export positions are allocated and counts
  incremented in that walk order, and only once the whole Value is known to
  be passable (SES-EXP-3).
- **SES-VAL-4** A Value a Handler returns, or `fetch` returns, that contains
  a Ref of another session or is deeper than `MAX_VALUE_DEPTH` is not used:
  the message's answer promise, if any, is broken with `err('unpassable
  value')`.

### Imports and exports

- **SES-IMP-1** *Import entries.* For each position k the engine keeps at
  most one import entry, of kind `'import-object'` or `'import-promise'`,
  holding one Ref of that type. A received `desc:import-object k` or
  `desc:import-promise k` uses the live entry for k, or creates one of its
  kind with a new Ref. Position 0 always has an entry of kind
  `'import-object'` (the peer's bootstrap object, the Ref `bootstrap()`
  returns), which is never removed. An occurrence whose kind differs from
  the live entry's, or from an earlier occurrence of k in the same
  operation, is the fault `IMPORT_KIND` (SES-ERR-2).
- **SES-IMP-2** *Identity.* While an import entry is live, every occurrence
  of its position yields its Ref (`===`). After the entry is removed
  (SES-GC-1), a later occurrence creates a new entry with a new Ref, and the
  old Ref stays removed.
- **SES-IMP-3** *Counts.* An import entry k ≥ 1 counts its *wire count*:
  1 for each occurrence of k received, in `args`, in `resolveMe` or in an
  `op:listen` resolver, including several occurrences in one operation. An
  occurrence in `args` marks the entry *held by the application*; each
  occurrence as `resolveMe` or as an `op:listen` resolver adds one
  *obligation*, removed when the notification it asks for is sent
  (SES-NOT-1) or the session ends. Position 0 has no count, hold or
  obligations.
- **SES-EXP-1** *Exports.* The engine emits a Ref of type `'object'` or
  `'resolver'` of this session as `desc:import-object e` and one of type
  `'promise'` as `desc:import-promise e`, where e is the Ref's live export
  position or, if it has none, a new one: the export counter, which starts
  at 1 and grows by 1 for each new export, is never reused in the session.
  Each such emission adds 1 to the export's count. This session's bootstrap
  object is emitted as `desc:import-object 0`, uncounted.
- **SES-EXP-2** The engine emits an import Ref whose entry is live as
  `desc:export k`, and a question Ref whose answer position n is live
  (SES-SND-2, SES-REL-2) as `desc:answer n`. Neither changes a count.
- **SES-EXP-3** *Passable.* A Value is passable when none of its Refs is an
  import Ref whose entry has been removed or a question whose answer
  position is no longer live. Where the requirements emit a Value that is
  not passable, they say what is done instead.

### Receiving `op:deliver`

- **SES-DLV-1** *Checks.* A received `op:deliver` in state `'established'`
  is checked in this order, and the first fault aborts the session
  (SES-ERR-2) with no other effect: `to` (`desc:export k`: k = 0 or a live
  export, else `UNKNOWN_EXPORT`; `desc:answer n`: a live answer, else
  `UNKNOWN_ANSWER`); `args`, by `collectDescriptors(args, { maxDepth: 1000
  })` (a `MessageError` is `INVALID_MESSAGE`), then each occurrence in walk
  order (`desc:export` and `desc:answer` as `to` is checked, imports by
  SES-IMP-1); `answerPos` (a live answer position is `ANSWER_IN_USE`);
  `resolveMe` (by SES-IMP-1).
- **SES-DLV-2** *Effects*, in this order: the import occurrences of `args`
  are counted in walk order (SES-IMP-3), then `resolveMe`'s; the arguments
  become a frozen ValueList (SES-VAL-2); if `answerPos` is a number n or
  `resolveMe` is not `false`, a new answer promise is created (a Ref of type
  `'promise'`), recorded as the answer at n when there is one, and given the
  resolver of `resolveMe` as its first listener (SES-NOT-1); then the
  message, with that answer promise if any, is routed to the Ref `to` names
  (SES-RTE-1).
- **SES-DLV-3** An answer position n stays live from the `op:deliver` that
  creates it until an `op:gc-answers` listing n (SES-GC-7); the answer
  promise itself is unaffected by that removal.

### Routing and turns

- **SES-RTE-1** *Routing* a message (a ValueList and an optional answer
  promise) to a Ref r: let e be End(r) (SES-PRM-4).
  - e is a Ref of type `'object'` or `'resolver'` (the bootstrap object
    included): one delivery turn for (e, message) is enqueued.
  - e is a pending `'promise'`: the message is appended to its queue.
  - e is a `'promise'`, question or import-promise broken with reason x:
    the answer, if any, is broken with x.
  - e is fulfilled with a value that is not a Ref: the answer, if any, is
    broken with `err('not a reference')`.
  - e is an import-object Ref, or a pending question or import-promise
    (a *remote target*): if the session has ended, the
    answer is broken with `err(endReason)`; else if e is not passable, with
    `err('released reference')`; else if the arguments are not passable,
    with `err('unpassable value')`; otherwise the message is sent to the
    peer by SES-RTE-2.
- **SES-RTE-2** *Sending to the peer.* Without an answer promise, the engine
  emits `op:deliver(desc(e), args, false, false)`, where desc(e) is the typed
  form of e's descriptor (SES-EXP-2) and `args` the converted arguments
  (SES-VAL-3). With one, it creates a
  question exactly as `send` with `answer: true` does (SES-SND-2), and then
  fulfills the answer promise with that question (SES-PRM-1).
- **SES-TURN-1** *Turns.* The engine calls `enqueue(turn)` once for each
  turn the requirements create, in the order they create them, and never
  runs a turn itself. The embedder runs each turn at most once, by calling
  it with no argument, while no other Session method or turn of this
  session is running. A turn's effects depend on the session's state when
  it runs.
- **SES-TURN-2** A delivery turn that runs after the session has ended does
  nothing. A settlement-callback turn (SES-SET-1) runs its callback in every
  state.
- **SES-OBJ-1** A delivery turn to an object calls its handler once with the
  message's frozen ValueList and, if the message has an answer promise,
  fulfills it with the returned Value (SES-PRM-1), subject to SES-VAL-4. A
  message without one discards the result.
- **SES-OBJ-2** If the handler throws, whatever it throws, the answer
  promise, if any, is broken with `err('handler failed')`; the exception
  does not leave the turn.

### Bootstrap object

- **SES-BOOT-1** A delivery turn to the bootstrap object with arguments
  `[symbol('fetch'), s]`, where s is a `Uint8Array`, calls `options.fetch(s)`
  once (if `fetch` is absent, the result is `undefined`); a returned Ref
  fulfills the answer promise, if any (subject to SES-VAL-4), and
  `undefined` breaks it with `err('unknown swiss number')`. Arguments whose
  first element is `symbol('fetch')` but that are not exactly two elements
  with a `Uint8Array` second break it with `err('bad fetch arguments')`,
  without calling `fetch`.
- **SES-BOOT-2** Any other delivery to the bootstrap object is handled by
  `options.bootstrapMethods` as a handler (SES-OBJ-1, SES-OBJ-2), or, when
  it is absent, breaks the answer promise, if any, with `err('unknown
  bootstrap method')`.

### Promises and resolvers

- **SES-PRM-1** *Resolving* a pending promise-kind Ref p (a `'promise'`, a
  question or an import-promise) with an outcome (fulfilled with a Value, or
  broken with a reason) happens once; a later resolution of p does nothing.
  When the outcome is fulfilled with a Ref whose End is p itself, p is
  broken with `err('promise cycle')` instead. Then, in this order: if p is a
  `'promise'`, the messages queued on it are taken off in queue order and
  each is routed (SES-RTE-1) to the fulfilling Ref, or has its answer broken
  as SES-RTE-1 says for a broken or non-Ref outcome; then each listener and
  callback registered on p is notified in registration order (SES-NOT-1,
  SES-SET-1).
- **SES-PRM-2** A message routed to a broken promise breaks its answer
  promise with the same reason (`===`), and so does each message queued on
  a promise when it breaks.
- **SES-PRM-3** A promise is never fulfilled with itself or with a chain
  that leads back to it; such a resolution breaks it (SES-PRM-1).
- **SES-PRM-4** *End.* End(r) starts at r and, while the current Ref is a
  promise-kind Ref fulfilled with a Ref, moves to that Ref. A question or
  import-promise is fulfilled or broken only through its resolver
  (SES-RSV-1, SES-SND-2, SES-SET-1) or when the session ends (SES-END-3).
- **SES-RSV-1** A resolver's promise is the `'promise'` it was made with by
  `makePromise`, or the question or import-promise an internal resolver was
  made for (SES-SND-2, SES-SET-1). A delivery turn to a resolver: arguments
  `[symbol('fulfill'), x]` resolve its promise fulfilled with x, `[symbol('break'), x]` broken
  with x (SES-PRM-1, a no-op if it is already resolved), and the message's
  answer promise, if any, is fulfilled with `VOID`; any other arguments
  break the answer promise, if any, with `err('bad resolver message')` and
  leave the promise as it is. `resolve(resolver, value)` and
  `breakPromise(resolver, reason)` resolve it at once, in the call, the
  same way.

### Notifying listeners

- **SES-NOT-1** *Notification.* A listener is a peer resolver: the import
  entry k of a `resolveMe` (SES-DLV-2) or of an `op:listen` resolver. To
  notify it about a Ref r in state `'established'`, let e be End(r):
  - e is a pending `'promise'`: the listener is registered on e instead;
  - e is broken with x: the engine emits `op:deliver(desc:export k,
    [symbol('break'), x], false, false)`;
  - e is fulfilled with a non-Ref Value x: it emits `[symbol('fulfill'), x]`
    the same way;
  - otherwise (an object, a resolver, an import Ref, a pending question or
    import-promise): it emits `[symbol('fulfill'), e]`.
  If the Value to emit is not passable, `[symbol('break'), err('unpassable
  value')]` is emitted instead. After emitting, one obligation of entry k is
  removed (SES-GC-2). A listener registered on e is notified about e again
  when e is resolved (SES-PRM-1). In state `'ended'` a notification does
  nothing.
- **SES-LSN-1** A received `op:listen` in state `'established'` is checked:
  `to` as in SES-DLV-1, then `resolver` by SES-IMP-1; a fault aborts the
  session. Otherwise the resolver's occurrence is counted (SES-IMP-3) and
  the listener is notified about the Ref `to` names (SES-NOT-1), within the
  `receive` call; an object, resolver or bootstrap Ref is notified at once
  as fulfilled with itself.
- **SES-LSN-2** `wantsPartial` has no effect.

### Sending from the application

- **SES-SND-1** `send(target, args)` without `answer: true` routes the
  message `args` (a frozen copy of the list) with no answer promise to
  `target` (SES-RTE-1) and returns `undefined`.
- **SES-SND-2** `send(target, args, { answer: true })`: when End(target) is
  a remote target (SES-RTE-1) and is passable, the engine creates
  a question: it takes the next answer position n (a counter starting at 0,
  growing by 1 for each question, never reused in the session), creates a
  new Ref of type `'question'` and a new internal resolver Ref for it,
  converts `args` (SES-VAL-3), allocates the resolver's export position
  (SES-EXP-1), and emits `op:deliver(desc(End(target)), args, n, desc:import-object e)`,
  where e is the resolver's position; it returns the question. Otherwise it
  creates a new `'promise'` Ref, routes the message with it as the answer
  promise (SES-RTE-1) and returns it.
- **SES-SND-3** The internal resolver of a question resolves the question
  (SES-RSV-1) when the peer delivers to it. Answer position n is live from
  the question's creation until the question is released (SES-REL-2).

### Settlement

- **SES-SET-1** `whenSettled(r, callback)`: let e be End(r). If e is a pending
  `'promise'`, question or import-promise, the callback is registered on e,
  and SES-SET-1 is applied again to e with the same callback when e is
  resolved (SES-PRM-1); when e is an import-promise on which
  this session has not yet listened, the engine first emits `op:listen
  (desc:export k, desc:import-object e2, false)` with a new internal resolver
  for e at export position e2 (one listen per import-promise in the
  session). Otherwise one settlement-callback turn is enqueued that calls
  `callback(settlement(r))`.
- **SES-SET-2** `settlement(r)` returns a new frozen object: with e =
  End(r), `{ state: 'broken', reason }` if e is broken, `{ state:
  'fulfilled', value }` with the fulfilling Value if e is fulfilled with a
  non-Ref, `{ state: 'fulfilled', value: e }` if e is an object, resolver or
  import-object Ref, and `{ state: 'pending' }` otherwise. It has no other
  effect.

### Release and garbage collection

- **SES-REL-1** `release(r)` for an import Ref k ≥ 1 of this session not yet
  released marks it released by the application: it clears the entry's
  application hold, then applies SES-GC-2. Releasing it again, releasing
  the Ref of position 0, and releasing a Ref of type `'object'`,
  `'promise'` or `'resolver'` do nothing.
- **SES-REL-2** `release(q)` for a question not yet released marks it
  released and, if its answer position n is live and the session is
  established, emits `op:gc-answers([n])`; n is then no longer live. A
  question already released is not released again.
- **SES-GC-1** The engine removes an import entry k ≥ 1 only when it has
  no application hold and no obligation, and it then emits
  `op:gc-exports([k], [c])`, c being the entry's wire count, in the same
  step. No other event removes an entry or emits `op:gc-exports`.
- **SES-GC-2** SES-GC-1 is applied after every change that clears a hold
  (SES-REL-1) or removes an obligation (SES-NOT-1). In state `'ended'` no
  entry is removed and nothing is emitted.
- **SES-GC-3** So an entry that only ever appeared as a `resolveMe` or
  `op:listen` resolver is removed right after its last notification, and
  its `op:gc-exports` immediately follows that notification's `op:deliver`.
- **SES-GC-4** Position 0 is never counted, held or removed: occurrences of
  `desc:import-object 0` change nothing, and releasing its Ref emits nothing.
- **SES-GC-5** A received `op:gc-exports` subtracts each `wireDeltas[i]`
  from the count of export `exportPositions[i]`, in list order; an export
  whose count reaches 0 is removed, its position no longer live and its Ref
  without an export position (a later emission allocates a new one,
  SES-EXP-1). Entries for position 0 are ignored.
- **SES-GC-6** The entries of a received `op:gc-exports` are checked in list
  order before any count changes: a position k ≥ 1 that is not a live export
  is `GC_UNKNOWN_EXPORT`; a delta larger than the count that remains after
  the earlier entries of the same operation is `GC_DELTA`.
- **SES-GC-7** A received `op:gc-answers` checks its positions in list order
  before any change (one that is not a live answer, or that occurs earlier
  in the same list, is `GC_UNKNOWN_ANSWER`) and then makes each one no
  longer live; the position may be used again by a later `op:deliver`.

### Peer faults

- **SES-ERR-1** `receiveInvalid(error)` in a state other than `'ended'` aborts
  the session with the reason `'INVALID_MESSAGE'`; `error` is not examined.
- **SES-ERR-2** *Aborting for a peer fault* with code c: the engine emits
  `op:abort(c)` and ends the session with reason c (SES-END-1), with no
  other effect of the faulty operation. The codes are those of SES-HS-2,
  SES-HS-4, SES-HS-5, SES-DLV-1, SES-LSN-1, SES-GC-6, SES-GC-7, SES-ERR-1 and
  SES-ERR-4: `BAD_SIGNATURE`, `SAME_KEY`, `WRONG_PEER`, `NOT_STARTED`,
  `UNEXPECTED_START`, `UNKNOWN_EXPORT`, `UNKNOWN_ANSWER`, `ANSWER_IN_USE`,
  `IMPORT_KIND`, `INVALID_MESSAGE`, `GC_UNKNOWN_EXPORT`, `GC_DELTA`,
  `GC_UNKNOWN_ANSWER`, `UNSUPPORTED_FLUSH`.
- **SES-ERR-3** A received operation is either applied whole or, when one of
  its checks fails, not applied at all: no count, table, promise or turn
  changes before the abort.
- **SES-ERR-4** In state `'established'`, a received `op:flush` aborts the
  session with `UNSUPPORTED_FLUSH`. A received `op:get`, `op:index` or
  `op:untag` is checked (`receiver` as `to` in SES-DLV-1, then
  `newAnswerPos` as `answerPos`) and then creates the answer promise at
  `newAnswerPos`, broken with `err('unsupported operation')`.

### Handshake

- **SES-HS-1** The only operation this side sends before the peer's
  `op:start-session` is accepted is its own (SES-API-1) and `op:abort`.
- **SES-HS-2** In state `'handshaking'`, a received `op:start-session` is
  checked in this order: `verifyStartSession(op)` false is `BAD_SIGNATURE`;
  a `sessionPubkey` byte-equal to `options.keyPair.publicKey` is
  `SAME_KEY`; when `options.expectedPeer` is given,
  `samePeer(op.acceptableLocation, options.expectedPeer)` false is
  `WRONG_PEER`. A fault aborts the session.
- **SES-HS-3** Otherwise the session becomes `'established'`, with
  `peerPublicKey` the op's `sessionPubkey`, `peerLocation` its
  `acceptableLocation` and `sessionId` equal to the crypto contract's
  `sessionId(publicId(options.keyPair.publicKey), publicId(peerPublicKey))`;
  nothing is emitted.
- **SES-HS-4** In state `'handshaking'`, a received `op:abort` ends the
  session (SES-END-1), and any other operation is `NOT_STARTED`.
- **SES-HS-5** In state `'established'`, a received `op:start-session` is
  `UNEXPECTED_START`.

### Ending

- **SES-END-1** The session ends, at most once, with a reason: the `reason`
  of a received `op:abort`; the code or `reason` of an abort this side sends
  (SES-ERR-2, SES-END-2); `'disconnected'` for `disconnected()`. Ending
  sets `state` to `'ended'` and `endReason` to the reason, applies
  SES-END-3, and then calls `options.onEnd(reason)`, if given, as its last
  action.
- **SES-END-2** `abort(reason)` in a state other than `'ended'` emits
  `op:abort(reason)` and ends the session with that reason. A received
  `op:abort` and `disconnected()` emit nothing.
- **SES-END-3** On ending, every pending question not released by the
  application and every pending import-promise is broken with
  `err(reason)`, in the order their Refs were created (SES-PRM-1). Local
  promises, their queues and the answers are left as they are.
- **SES-END-4** Settlement callbacks registered on a Ref that ending breaks
  are enqueued by SES-PRM-1 and SES-SET-1 like any other.
- **SES-END-5** After the session has ended, `receive`, `receiveInvalid`,
  `abort` and `disconnected` do nothing, no operation is emitted, and
  `onEnd` is not called again.

### Output

- **SES-OUT-1** Every operation is passed to `output` in the order the
  requirements emit it, synchronously inside the method call or turn that
  emits it, as a typed `Op` that `opToSyrup` accepts; descriptors in its
  typed fields and in `args` are those SES-EXP-1 and SES-EXP-2 give.
- **SES-OUT-2** `err(s)` is `record(symbol('desc:error'), [s])` and `VOID`
  is `record(symbol('void'), [])`. No other break reason is generated by
  the engine than those the requirements name.

### Resources

- **SES-NQ-1** The total time of all method calls and turns of one session,
  not counting time inside the embedder's functions, is O(N log N), where N
  is the total size of the received operations and of the Values passed in,
  plus the number of calls and turns. In particular following End through a
  chain of fulfilled promises does not cost time linear in the chain's
  length on every use.
- **SES-NQ-2** No method or turn overflows the stack for a Value up to
  `MAX_VALUE_DEPTH` deep or a promise chain of any length.
- **SES-NQ-3** The NQ-1 scaling tests for this unit cover, at n and 8n: n
  messages pipelined on one pending answer, then resolved; a chain of n
  answers each fulfilled with the previous one (through a handler that
  returns its argument), then n sends on its last link; an `args` list with
  n import occurrences; and an `op:gc-exports` with n entries.

## Vectors

Each table below is a script: its rows run in order, in one scope, against
the session `S` that `setup()` creates, with `v` an empty object per script
for naming values. Every cell is JavaScript over the names defined in the
two blocks below. To run a row: set `OUT = []`, run the **step**, check that
`OUT` deep-equals (`assert.deepStrictEqual`) the **output** list of
operations, then, unless it is `-`, that the **then** expression is `true`.
In scripts HB, X and ZA every row is independent: an HB row creates its own
session in its step; an X or ZA row is preceded by `setup(); rx(START_P);`
and an emptied `v`, and only what its step emits is compared. The rows also
pin the export positions (SES-EXP-1), answer positions (SES-SND-2) and
emission order (SES-OUT-1) they show.

Notation (`symbol(n)` is `Symbol.for(n)`; operation helpers build typed
operations as the messages decoders return them):

```js
// From the dependency contracts: symbol, record (syrup); peerLocator, samePeer (locators);
// keyPairFromSeed, publicId, sessionId (crypto); buildStartSession, descFromSyrup, descToSyrup (messages).
// From this unit: createSession, Ref, SessionError. From node:util: isDeepStrictEqual.
const hex = (h) => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));
const toHex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const bytes = (s) => new TextEncoder().encode(s);
const sym = (s) => symbol(s);
const err = (s) => record(symbol('desc:error'), [s]);
const VOID = record(symbol('void'), []);
const E = (k) => record(symbol('desc:export'), [BigInt(k)]);
const A = (n) => record(symbol('desc:answer'), [BigInt(n)]);
const IO = (k) => record(symbol('desc:import-object'), [BigInt(k)]);
const IP = (k) => record(symbol('desc:import-promise'), [BigInt(k)]);
const td = (d) => descFromSyrup(d);
const deliver = (to, args, answerPos, resolveMe) =>
  ({ type: 'op:deliver', to: td(to), args, answerPos, resolveMe: resolveMe === false ? false : td(resolveMe) });
const listen = (to, resolver, wantsPartial = false) => ({ type: 'op:listen', to: td(to), resolver: td(resolver), wantsPartial });
const gcE = (exportPositions, wireDeltas) => ({ type: 'op:gc-exports', exportPositions, wireDeltas });
const gcA = (answerPositions) => ({ type: 'op:gc-answers', answerPositions });
const abort = (reason) => ({ type: 'op:abort', reason });
const get = (receiver, fieldName, newAnswerPos) => ({ type: 'op:get', receiver: td(receiver), fieldName, newAnswerPos });
const flush = (to, confirm) => ({ type: 'op:flush', to: td(to), confirm: td(confirm) });
const SEED_S = '0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20';
const SEED_P = '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60';
const SEED_X = '4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb';
const kp = (seed) => keyPairFromSeed(hex(seed));
const LOC_S = peerLocator('tcp-testing-only', 'session-s', [['host', '127.0.0.1'], ['port', '4001']]);
const LOC_P = peerLocator('tcp-testing-only', 'peer-p', [['host', '127.0.0.1'], ['port', '4002']]);
const LOC_X = peerLocator('tcp-testing-only', 'peer-x');
const START_S = buildStartSession(kp(SEED_S).privateKey, LOC_S);
const START_P = buildStartSession(kp(SEED_P).privateKey, LOC_P);
const START_X = buildStartSession(kp(SEED_X).privateKey, LOC_P);
const GIVE = descToSyrup({ type: 'desc:handoff-give', receiverKey: kp(SEED_P).publicKey, exporterLocation: LOC_X,
  session: hex('11'.repeat(32)), gifterSide: hex('22'.repeat(32)), giftId: bytes('gift') });
const throwsCode = (f, code) => { try { f(); return false; } catch (e) { return e instanceof SessionError && e.code === code; } };
```

Harness: `run()` runs queued turns first in, first out, including the turns
they enqueue (SES-TURN-1); `rec(label)` is a settlement callback that
records what it is called with; the fixtures are the objects `fetch` finds
by the ASCII text of the swiss number (`builder`, `pair`, `greeter`,
`echo-gc` and the car factory are the conformance suite's objects).

```js
let OUT = [];      // operations passed to `output` since the step began
let TURNS = [];    // turns passed to `enqueue`, not yet run
let ENDS = [];     // reasons passed to `onEnd`
let SETTLED = [];  // [label, settlement] pairs recorded by `rec(label)` callbacks
let S;             // the session under test
const run = () => { while (TURNS.length > 0) TURNS.shift()(); };
const rx = (op) => S.receive(op);
const rec = (label) => (s) => { SETTLED.push([label, s]); };
function setup(extra = {}) {
  TURNS = []; ENDS = []; SETTLED = [];
  const fixtures = new Map();
  S = createSession({
    keyPair: kp(SEED_S), location: LOC_S,
    output: (op) => { OUT.push(op); },
    enqueue: (turn) => { TURNS.push(turn); },
    fetch: (swiss) => fixtures.get(new TextDecoder().decode(swiss)),
    onEnd: (reason) => { ENDS.push(reason); },
    ...extra,
  });
  const factory = S.makeObject((args) => {
    const s = args[0];
    if (Array.isArray(s) && s.length === 2 && typeof s[0] === 'symbol' && typeof s[1] === 'symbol') {
      const text = `Vroom! I am a ${Symbol.keyFor(s[0])} ${Symbol.keyFor(s[1])} car!`;
      return S.makeObject(() => text);
    }
    throw new Error('bad car');
  });
  fixtures.set('echo', S.makeObject((args) => args));
  fixtures.set('echo-gc', S.makeObject((args) => { for (const a of args) if (a instanceof Ref) S.release(a); return args; }));
  fixtures.set('greeter', S.makeObject((args) => {
    const q = S.send(args[0], ['Hello'], { answer: true });
    S.release(q); S.release(args[0]);
    return true;
  }));
  fixtures.set('builder', S.makeObject(() => factory));
  fixtures.set('pair', S.makeObject(() => { const p = S.makePromise(); return [p.promise, p.resolver]; }));
  fixtures.set('first', S.makeObject((args) => args[0]));
  fixtures.set('boom', S.makeObject(() => { throw new Error('boom'); }));
}
```

How they were checked: every row was run on Node v22.23.5 against a
transcription of this node's requirements written for the purpose over the
syrup, locators, crypto and messages units, after being extracted back out
of this file by a script (the two blocks above included). The Session ID in
H2 was recomputed independently in Python from the RFC 8032 key derivation
of `cryptography` and the conformance suite's `CapTPPublicKey` encoding. The
same transcription, served over TCP by a 50-line program with the messages
frame decoder and the harness's fixtures under the suite's swiss numbers,
passed every test of the pinned conformance suite's `tests/op_deliver.py`,
`op_listen.py`, `op_gc.py` and `op_abort.py`, and the three tests of
`op_start_session.py` that do not need a second session (its two
crossed-hellos tests need the multi-session layer).

### H: Handshake

| # | step | output | then | IDs |
|---|---|---|---|---|
| H1 | `setup()` | `[START_S]` | `S.state === 'handshaking' && S.sessionId === undefined` | SES-API-1, SES-API-2, SES-HS-1 |
| H2 | `rx(START_P)` | `[]` | `S.state === 'established' && toHex(S.sessionId) === '6b4945ae97aafaf9b819bb8332aef3c33095d804e4e0909146af376728df14ab' && samePeer(S.peerLocation, LOC_P)` | SES-HS-3 |
| H3 | `rx(START_P)` | `[abort('UNEXPECTED_START')]` | `S.state === 'ended' && ENDS.join() === 'UNEXPECTED_START'` | SES-HS-5, SES-END-2 |

### HB: Handshake failures (each row a fresh session)

| # | step | output | then | IDs |
|---|---|---|---|---|
| HB1 | `setup(); rx({ ...START_P, acceptableLocationSig: START_X.acceptableLocationSig })` | `[START_S, abort('BAD_SIGNATURE')]` | `S.state === 'ended' && S.endReason === 'BAD_SIGNATURE'` | SES-HS-2 |
| HB2 | `setup(); rx(START_X)` | `[START_S]` | `S.state === 'established'` | SES-HS-2 |
| HB3 | `setup(); rx(START_S)` | `[START_S, abort('SAME_KEY')]` | - | SES-HS-2 |
| HB4 | `setup({ expectedPeer: LOC_X }); rx(START_P)` | `[START_S, abort('WRONG_PEER')]` | - | SES-HS-2 |
| HB5 | `setup({ expectedPeer: peerLocator('tcp-testing-only', 'peer-p') }); rx(START_P)` | `[START_S]` | `S.state === 'established'` | SES-HS-2 |
| HB6 | `setup(); rx(deliver(E(0), [], false, false))` | `[START_S, abort('NOT_STARTED')]` | - | SES-HS-4 |
| HB7 | `setup(); rx(abort('bye')); rx(START_P)` | `[START_S]` | `S.state === 'ended' && S.endReason === 'bye' && ENDS.join() === 'bye'` | SES-HS-4, SES-END-1 |
| HB8 | `setup(); S.receiveInvalid(new Error('frame'))` | `[START_S, abort('INVALID_MESSAGE')]` | - | SES-ERR-1 |
| HB9 | `setup()` | `[START_S]` | `throwsCode(() => S.bootstrap(), 'NOT_ESTABLISHED') && throwsCode(() => S.send(S.makeObject(() => 1n), []), 'NOT_ESTABLISHED') && new SessionError('ENDED', 'm').name === 'SessionError'` | SES-API-3, SES-API-5 |

### B: Bootstrap and delivery

| # | step | output | then | IDs |
|---|---|---|---|---|
| B1 | `setup()` | `[START_S]` | `S.state === 'handshaking'` | SES-HS-1, SES-HS-3 |
| B2 | `rx(START_P)` | `[]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| B3 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(0)))` | `[]` | `TURNS.length === 1` | SES-DLV-1, SES-BOOT-1, SES-TURN-1 |
| B4 | `run()` | `[deliver(E(0), [sym('fulfill'), IO(1)], false, false)]` | - | SES-BOOT-1, SES-NOT-1, SES-EXP-1, SES-GC-4, SES-TURN-1, SES-OUT-1 |
| B5 | `rx(deliver(E(1), ['foo', 1n, false, bytes('bar'), ['baz']], false, IO(1))); run()` | `[deliver(E(1), [sym('fulfill'), ['foo', 1n, false, bytes('bar'), ['baz']]], false, false), gcE([1], [1])]` | - | SES-OBJ-1, SES-NOT-1, SES-GC-2, SES-GC-3 |
| B6 | `rx(deliver(E(0), [sym('fetch'), bytes('nope')], 5, false)); run(); rx(listen(A(5), IO(2)))` | `[deliver(E(2), [sym('break'), err('unknown swiss number')], false, false), gcE([2], [1])]` | - | SES-BOOT-1, SES-LSN-1, SES-OUT-2 |
| B7 | `rx(deliver(E(0), [sym('fetch')], false, IO(3))); run()` | `[deliver(E(3), [sym('break'), err('bad fetch arguments')], false, false), gcE([3], [1])]` | - | SES-BOOT-1 |
| B8 | `rx(deliver(E(0), [sym('withdraw-gift')], false, IO(4))); run()` | `[deliver(E(4), [sym('break'), err('unknown bootstrap method')], false, false), gcE([4], [1])]` | - | SES-BOOT-2 |
| B9 | `rx(deliver(E(0), [sym('fetch'), bytes('boom')], 6, false)); rx(deliver(A(6), [], false, IO(5))); run()` | `[deliver(E(5), [sym('break'), err('handler failed')], false, false), gcE([5], [1])]` | - | SES-OBJ-2, SES-PRM-2 |
| B10 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(6))); run()` | `[deliver(E(6), [sym('fulfill'), IO(1)], false, false), gcE([6], [1])]` | - | SES-EXP-1 |

### BS: Bootstrap seam and handoff descriptors

| # | step | output | then | IDs |
|---|---|---|---|---|
| BS1 | `setup({ bootstrapMethods: (args) => { v.seen = args; return BigInt(args.length); } }); rx(START_P)` | `[START_S]` | - | SES-HS-1 |
| BS2 | `rx(deliver(E(0), [sym('withdraw-gift'), GIVE], false, IO(1))); run()` | `[deliver(E(1), [sym('fulfill'), 2n], false, false), gcE([1], [1])]` | `v.seen[1].type === 'desc:handoff-give' && Object.isFrozen(v.seen)` | SES-BOOT-2, SES-VAL-2, SES-DLV-2 |
| BS3 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, false)); rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(2))); run()` | `[deliver(E(2), [sym('fulfill'), IO(1)], false, false), gcE([2], [1])]` | - | SES-BOOT-1 |
| BS4 | `rx(deliver(E(1), [GIVE, 'x'], false, IO(3))); run()` | `[deliver(E(3), [sym('fulfill'), [GIVE, 'x']], false, false), gcE([3], [1])]` | - | SES-VAL-2, SES-VAL-3 |

### P: Promise pipelining (the conformance suite's car factory)

| # | step | output | then | IDs |
|---|---|---|---|---|
| P1 | `setup()` | `[START_S]` | `S.state === 'handshaking'` | SES-HS-1, SES-HS-3 |
| P2 | `rx(START_P)` | `[]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| P3 | `rx(deliver(E(0), [sym('fetch'), bytes('builder')], 0, IO(0)))` | `[]` | - | SES-DLV-1 |
| P4 | `rx(deliver(A(0), [], 1, IO(1)))` | `[]` | - | SES-DLV-1, SES-RTE-1 |
| P5 | `rx(deliver(A(1), [[sym('red'), sym('zoomracer')]], 2, IO(2)))` | `[]` | - | SES-RTE-1 |
| P6 | `rx(deliver(A(2), [], false, IO(3)))` | `[]` | `TURNS.length === 1` | SES-RTE-1 |
| P7 | `run()` | `[deliver(E(0), [sym('fulfill'), IO(1)], false, false), deliver(E(1), [sym('fulfill'), IO(2)], false, false), gcE([1], [1]), deliver(E(2), [sym('fulfill'), IO(3)], false, false), gcE([2], [1]), deliver(E(3), [sym('fulfill'), 'Vroom! I am a red zoomracer car!'], false, false), gcE([3], [1])]` | - | SES-PRM-1, SES-RTE-1, SES-NOT-1, SES-GC-3, SES-DLV-2, SES-OUT-1 |

### PB: Pipelining through a broken answer

| # | step | output | then | IDs |
|---|---|---|---|---|
| PB1 | `setup()` | `[START_S]` | `S.state === 'handshaking'` | SES-HS-1, SES-HS-3 |
| PB2 | `rx(START_P)` | `[]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| PB3 | `rx(deliver(E(0), [sym('fetch'), bytes('builder')], 0, IO(0))); rx(deliver(A(0), [], 1, IO(1))); rx(deliver(A(1), [[1n, 2n, 3n, 4n, 5n]], 2, IO(2))); rx(deliver(A(2), [], false, IO(3)))` | `[]` | - | SES-DLV-1 |
| PB4 | `run()` | `[deliver(E(0), [sym('fulfill'), IO(1)], false, false), deliver(E(1), [sym('fulfill'), IO(2)], false, false), gcE([1], [1]), deliver(E(3), [sym('break'), err('handler failed')], false, false), gcE([3], [1]), deliver(E(2), [sym('break'), err('handler failed')], false, false), gcE([2], [1])]` | - | SES-OBJ-2, SES-PRM-1, SES-PRM-2 |

### G: Greeter: deliver-only in, question out, release

| # | step | output | then | IDs |
|---|---|---|---|---|
| G1 | `setup()` | `[START_S]` | `S.state === 'handshaking'` | SES-HS-1, SES-HS-3 |
| G2 | `rx(START_P)` | `[]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| G3 | `rx(deliver(E(0), [sym('fetch'), bytes('greeter')], false, IO(0))); run()` | `[deliver(E(0), [sym('fulfill'), IO(1)], false, false)]` | - | SES-BOOT-1 |
| G4 | `rx(deliver(E(1), [IO(5)], false, false)); run()` | `[deliver(E(5), ['Hello'], 0, IO(2)), gcA([0]), gcE([5], [1])]` | - | SES-SND-2, SES-REL-1, SES-REL-2, SES-GC-1 |
| G5 | `rx(deliver(E(2), [sym('fulfill'), 'Hello'], false, false)); run()` | `[]` | - | SES-RSV-1, SES-SND-3 |
| G6 | `rx(gcE([2], [1]))` | `[]` | - | SES-GC-5 |
| G7 | `rx(deliver(E(2), [], false, false))` | `[abort('UNKNOWN_EXPORT')]` | - | SES-GC-5, SES-ERR-2 |

### GE: Wire deltas (echo-gc releases every reference it receives)

| # | step | output | then | IDs |
|---|---|---|---|---|
| GE1 | `setup()` | `[START_S]` | `S.state === 'handshaking'` | SES-HS-1, SES-HS-3 |
| GE2 | `rx(START_P)` | `[]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| GE3 | `rx(deliver(E(0), [sym('fetch'), bytes('echo-gc')], false, IO(0))); run()` | `[deliver(E(0), [sym('fulfill'), IO(1)], false, false)]` | - | SES-BOOT-1 |
| GE4 | `rx(deliver(E(1), [IO(7), IO(7), IO(7), IO(7)], false, false)); run()` | `[gcE([7], [4])]` | - | SES-GC-1, SES-IMP-1, SES-IMP-3 |
| GE5 | `rx(deliver(E(1), [IO(7)], false, false)); rx(deliver(E(1), [IO(7)], false, false)); run()` | `[gcE([7], [2])]` | - | SES-GC-1 |
| GE6 | `rx(deliver(E(1), [IO(7)], false, false)); run(); rx(deliver(E(1), [IO(7)], false, false)); run()` | `[gcE([7], [1]), gcE([7], [1])]` | - | SES-GC-1, SES-GC-2, SES-IMP-2 |
| GE7 | `rx(deliver(E(1), [IO(0), IO(0)], false, false)); run()` | `[]` | - | SES-GC-4 |
| GE8 | `rx(deliver(E(1), [IO(7)], false, IO(8))); run()` | `[gcE([7], [1]), deliver(E(8), [sym('break'), err('unpassable value')], false, false), gcE([8], [1])]` | - | SES-EXP-3, SES-NOT-1, SES-GC-3 |

### GX: Export counts and GC faults

| # | step | output | then | IDs |
|---|---|---|---|---|
| GX1 | `setup()` | `[START_S]` | `S.state === 'handshaking'` | SES-HS-1, SES-HS-3 |
| GX2 | `rx(START_P)` | `[]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| GX3 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(0))); rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(0))); run()` | `[deliver(E(0), [sym('fulfill'), IO(1)], false, false), deliver(E(0), [sym('fulfill'), IO(1)], false, false)]` | - | SES-EXP-1 |
| GX4 | `rx(gcE([1, 0], [1, 5]))` | `[]` | - | SES-GC-4, SES-GC-5 |
| GX5 | `rx(deliver(E(1), ['a'], false, IO(2))); run()` | `[deliver(E(2), [sym('fulfill'), ['a']], false, false), gcE([2], [1])]` | - | SES-GC-5 |
| GX6 | `rx(gcE([1], [2]))` | `[abort('GC_DELTA')]` | - | SES-GC-6 |

### GA: Answer positions

| # | step | output | then | IDs |
|---|---|---|---|---|
| GA1 | `setup()` | `[START_S]` | `S.state === 'handshaking'` | SES-HS-1, SES-HS-3 |
| GA2 | `rx(START_P)` | `[]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| GA3 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], 3, false)); run(); rx(gcA([3]))` | `[]` | - | SES-GC-7, SES-DLV-3 |
| GA4 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], 3, false)); rx(deliver(E(0), [sym('fetch'), bytes('echo')], 4, false))` | `[]` | - | SES-GC-7, SES-DLV-1 |
| GA5 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], 4, false))` | `[abort('ANSWER_IN_USE')]` | - | SES-ERR-2 |

### X: Peer faults (each row a fresh established session: setup(); rx(START_P) first)

| # | step | output | then | IDs |
|---|---|---|---|---|
| X1 | `rx(deliver(E(9), [], false, false))` | `[abort('UNKNOWN_EXPORT')]` | - | SES-ERR-2 |
| X2 | `rx(deliver(A(9), [], false, false))` | `[abort('UNKNOWN_ANSWER')]` | - | SES-ERR-2 |
| X3 | `rx(deliver(E(0), [IO(3), E(9)], false, IO(4)))` | `[abort('UNKNOWN_EXPORT')]` | `throwsCode(() => S.send(S.makeObject(() => 1n), []), 'ENDED')` | SES-ERR-2, SES-ERR-3 |
| X4 | `rx(deliver(E(0), [IO(3), IP(3)], false, false))` | `[abort('IMPORT_KIND')]` | - | SES-ERR-2, SES-IMP-1 |
| X5 | `rx(deliver(E(0), [IP(0)], false, false))` | `[abort('IMPORT_KIND')]` | - | SES-ERR-2, SES-IMP-1 |
| X6 | `rx(deliver(E(0), [IO(3)], false, IP(3)))` | `[abort('IMPORT_KIND')]` | - | SES-ERR-2 |
| X7 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(3))); rx(deliver(E(0), [IP(3)], false, false))` | `[abort('IMPORT_KIND')]` | - | SES-ERR-2, SES-IMP-1 |
| X8 | `rx(deliver(E(0), [record(sym('desc:export'), [-1n])], false, false))` | `[abort('INVALID_MESSAGE')]` | - | SES-ERR-2 |
| X9 | `rx(flush(E(0), IO(1)))` | `[abort('UNSUPPORTED_FLUSH')]` | - | SES-ERR-4 |
| X10 | `rx(gcE([9], [1]))` | `[abort('GC_UNKNOWN_EXPORT')]` | - | SES-GC-6 |
| X11 | `rx(gcA([4]))` | `[abort('GC_UNKNOWN_ANSWER')]` | - | SES-GC-7 |
| X12 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], 3, false)); rx(gcA([3, 3]))` | `[abort('GC_UNKNOWN_ANSWER')]` | - | SES-GC-7 |
| X13 | `rx(get(E(0), 'x', 1)); rx(listen(A(1), IO(2)))` | `[deliver(E(2), [sym('break'), err('unsupported operation')], false, false), gcE([2], [1])]` | - | SES-ERR-4 |
| X14 | `rx(listen(E(0), IP(0)))` | `[abort('IMPORT_KIND')]` | - | SES-ERR-2 |

### L: op:listen and resolver objects

| # | step | output | then | IDs |
|---|---|---|---|---|
| L1 | `setup()` | `[START_S]` | `S.state === 'handshaking'` | SES-HS-1, SES-HS-3 |
| L2 | `rx(START_P)` | `[]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| L3 | `rx(deliver(E(0), [sym('fetch'), bytes('pair')], false, IO(0))); run()` | `[deliver(E(0), [sym('fulfill'), IO(1)], false, false)]` | - | SES-BOOT-1 |
| L4 | `rx(deliver(E(1), [], false, IO(1))); run()` | `[deliver(E(1), [sym('fulfill'), [IP(2), IO(3)]], false, false), gcE([1], [1])]` | - | SES-EXP-1, SES-NOT-1 |
| L5 | `rx(listen(E(2), IO(4)))` | `[]` | - | SES-LSN-1 |
| L6 | `rx(deliver(E(3), [sym('fulfill'), sym('ok')], false, false)); run()` | `[deliver(E(4), [sym('fulfill'), sym('ok')], false, false), gcE([4], [1])]` | - | SES-RSV-1, SES-NOT-1 |
| L7 | `rx(listen(E(2), IO(5), true))` | `[deliver(E(5), [sym('fulfill'), sym('ok')], false, false), gcE([5], [1])]` | - | SES-LSN-1, SES-LSN-2 |
| L8 | `rx(deliver(E(3), [sym('fulfill'), 1n], false, IO(6))); run()` | `[deliver(E(6), [sym('fulfill'), VOID], false, false), gcE([6], [1])]` | - | SES-RSV-1 |
| L9 | `rx(deliver(E(3), [sym('fulfill')], false, IO(7))); run()` | `[deliver(E(7), [sym('break'), err('bad resolver message')], false, false), gcE([7], [1])]` | - | SES-RSV-1 |
| L10 | `rx(deliver(E(1), [], false, IO(8))); run()` | `[deliver(E(8), [sym('fulfill'), [IP(4), IO(5)]], false, false), gcE([8], [1])]` | - | SES-EXP-1 |
| L11 | `rx(listen(E(4), IO(9))); rx(deliver(E(5), [sym('break'), sym('oh-no')], false, false)); run()` | `[deliver(E(9), [sym('break'), sym('oh-no')], false, false), gcE([9], [1])]` | - | SES-RSV-1, SES-NOT-1 |
| L12 | `rx(listen(E(1), IO(10)))` | `[deliver(E(10), [sym('fulfill'), IO(1)], false, false), gcE([10], [1])]` | - | SES-LSN-1, SES-EXP-1 |

### LD: A listener deferred through a local promise

| # | step | output | then | IDs |
|---|---|---|---|---|
| LD1 | `setup()` | `[START_S]` | `S.state === 'handshaking'` | SES-HS-1, SES-HS-3 |
| LD2 | `rx(START_P)` | `[]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| LD3 | `rx(deliver(E(0), [sym('fetch'), bytes('pair')], 0, false)); rx(deliver(A(0), [], false, IO(1))); rx(deliver(A(0), [], false, IO(2))); run()` | `[deliver(E(1), [sym('fulfill'), [IP(1), IO(2)]], false, false), gcE([1], [1]), deliver(E(2), [sym('fulfill'), [IP(3), IO(4)]], false, false), gcE([2], [1])]` | - | SES-EXP-1 |
| LD4 | `rx(listen(E(1), IO(5))); rx(deliver(E(2), [sym('fulfill'), E(3)], false, false)); run()` | `[]` | - | SES-NOT-1 |
| LD5 | `rx(deliver(E(4), [sym('fulfill'), 'x'], false, false)); run()` | `[deliver(E(5), [sym('fulfill'), 'x'], false, false), gcE([5], [1])]` | - | SES-NOT-1 |
| LD6 | `rx(deliver(E(2), [sym('fulfill'), E(1)], false, IO(6))); run(); rx(listen(E(1), IO(7)))` | `[deliver(E(6), [sym('fulfill'), VOID], false, false), gcE([6], [1]), deliver(E(7), [sym('fulfill'), 'x'], false, false), gcE([7], [1])]` | - | SES-RSV-1 |

### C: A promise cycle

| # | step | output | then | IDs |
|---|---|---|---|---|
| C1 | `setup()` | `[START_S]` | `S.state === 'handshaking'` | SES-HS-1, SES-HS-3 |
| C2 | `rx(START_P)` | `[]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| C3 | `rx(deliver(E(0), [sym('fetch'), bytes('pair')], 0, false)); rx(deliver(A(0), [], false, IO(1))); run()` | `[deliver(E(1), [sym('fulfill'), [IP(1), IO(2)]], false, false), gcE([1], [1])]` | - | SES-EXP-1 |
| C4 | `rx(deliver(E(2), [sym('fulfill'), E(1)], false, false)); run(); rx(listen(E(1), IO(3)))` | `[deliver(E(3), [sym('break'), err('promise cycle')], false, false), gcE([3], [1])]` | - | SES-PRM-3 |

### F: Messages forwarded to the peer when an answer resolves to its object

| # | step | output | then | IDs |
|---|---|---|---|---|
| F1 | `setup()` | `[START_S]` | `S.state === 'handshaking'` | SES-HS-1, SES-HS-3 |
| F2 | `rx(START_P)` | `[]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| F3 | `rx(deliver(E(0), [sym('fetch'), bytes('first')], 0, false)); rx(deliver(A(0), [IO(8)], 1, IO(9))); rx(deliver(A(1), [sym('m1')], false, false)); rx(deliver(A(1), [sym('m2')], 2, false)); rx(listen(A(1), IO(10)))` | `[]` | - | SES-RTE-1 |
| F4 | `run()` | `[deliver(E(8), [sym('m1')], false, false), deliver(E(8), [sym('m2')], 0, IO(1)), deliver(E(9), [sym('fulfill'), E(8)], false, false), gcE([9], [1]), deliver(E(10), [sym('fulfill'), E(8)], false, false), gcE([10], [1])]` | - | SES-PRM-1, SES-RTE-1, SES-RTE-2, SES-NOT-1 |
| F5 | `rx(listen(A(2), IO(11)))` | `[deliver(E(11), [sym('fulfill'), A(0)], false, false), gcE([11], [1])]` | - | SES-NOT-1, SES-RTE-2 |

### S: Sending from the application

| # | step | output | then | IDs |
|---|---|---|---|---|
| S1 | `setup()` | `[START_S]` | `S.state === 'handshaking'` | SES-HS-1, SES-HS-3 |
| S2 | `rx(START_P)` | `[]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| S3 | `v.q = S.send(S.bootstrap(), [sym('fetch'), bytes('car')], { answer: true })` | `[deliver(E(0), [sym('fetch'), bytes('car')], 0, IO(1))]` | `v.q.type === 'question'` | SES-SND-1, SES-SND-2 |
| S4 | `S.whenSettled(v.q, rec('q')); S.whenSettled(v.q, rec('q2'))` | `[]` | `TURNS.length === 0` | SES-SET-1 |
| S5 | `rx(deliver(E(1), [sym('fulfill'), IO(4)], false, false)); run()` | `[]` | `SETTLED.length === 2 && SETTLED[0][0] === 'q' && SETTLED[0][1].state === 'fulfilled' && SETTLED[0][1].value.type === 'import-object' && SETTLED[1][1].value === SETTLED[0][1].value` | SES-RSV-1, SES-SET-1, SES-IMP-2, SES-SND-3 |
| S6 | `S.send(v.q, [sym('hi')])` | `[deliver(E(4), [sym('hi')], false, false)]` | - | SES-SND-1, SES-RTE-1, SES-PRM-4 |
| S7 | `v.q2 = S.send(v.q, [v.q, S.bootstrap()], { answer: true })` | `[deliver(E(4), [A(0), E(0)], 1, IO(2))]` | `S.settlement(v.q2).state === 'pending'` | SES-SND-2, SES-EXP-2, SES-VAL-1 |
| S8 | `S.release(v.q); S.release(v.q)` | `[gcA([0])]` | `throwsCode(() => S.send(v.q, []), 'RELEASED')` | SES-REL-2, SES-API-7 |
| S9 | `S.release(SETTLED[0][1].value); S.release(S.bootstrap())` | `[gcE([4], [1])]` | - | SES-REL-1, SES-GC-4 |
| S10 | `v.o = S.makeObject((args) => args[0]); v.p = S.send(v.o, [7n], { answer: true })` | `[]` | `TURNS.length === 1 && v.p.type === 'promise' && v.o.type === 'object' && Object.isFrozen(S.makePromise())` | SES-SND-1, SES-API-6 |
| S11 | `run()` | `[]` | `S.settlement(v.p).state === 'fulfilled' && S.settlement(v.p).value === 7n` | SES-OBJ-1, SES-SET-2 |
| S12 | `v.p3 = S.send(v.p, [], { answer: true })` | `[]` | `S.settlement(v.p3).state === 'broken' && isDeepStrictEqual(S.settlement(v.p3).reason, err('not a reference'))` | SES-RTE-1 |
| S13 | `v.T = createSession({ keyPair: kp(SEED_X), location: LOC_X, output: () => {}, enqueue: () => {} })` | `[]` | `throwsCode(() => S.send(v.T.makeObject(() => 1n), []), 'FOREIGN_REF') && throwsCode(() => S.send(v.o, [v.T.makeObject(() => 1n)]), 'FOREIGN_REF')` | SES-API-4, SES-API-7 |
| S14 | `v.o2 = S.makeObject(() => v.T.makeObject(() => 1n)); v.p4 = S.send(v.o2, [], { answer: true }); run()` | `[]` | `isDeepStrictEqual(S.settlement(v.p4), { state: 'broken', reason: err('unpassable value') })` | SES-VAL-4, SES-OBJ-1 |

### SL: Listening on a remote promise

| # | step | output | then | IDs |
|---|---|---|---|---|
| SL1 | `setup()` | `[START_S]` | `S.state === 'handshaking'` | SES-HS-1, SES-HS-3 |
| SL2 | `rx(START_P)` | `[]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| SL3 | `v.q = S.send(S.bootstrap(), [sym('fetch'), bytes('p')], { answer: true }); rx(deliver(E(1), [sym('fulfill'), IP(6)], false, false)); run()` | `[deliver(E(0), [sym('fetch'), bytes('p')], 0, IO(1))]` | `S.settlement(v.q).state === 'pending'` | SES-SND-2 |
| SL4 | `S.whenSettled(v.q, rec('q')); S.whenSettled(v.q, rec('q2'))` | `[listen(E(6), IO(2))]` | - | SES-SET-1 |
| SL5 | `rx(deliver(E(2), [sym('fulfill'), 'done'], false, false)); run()` | `[]` | `SETTLED.map((x) => x[0] + ':' + x[1].value).join() === 'q:done,q2:done'` | SES-RSV-1, SES-SET-1 |

### Z: Ending

| # | step | output | then | IDs |
|---|---|---|---|---|
| Z1 | `setup()` | `[START_S]` | `S.state === 'handshaking'` | SES-HS-1, SES-HS-3 |
| Z2 | `rx(START_P)` | `[]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| Z3 | `v.q = S.send(S.bootstrap(), [sym('x')], { answer: true }); S.whenSettled(v.q, rec('q'))` | `[deliver(E(0), [sym('x')], 0, IO(1))]` | - | SES-SND-2 |
| Z4 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(3))); rx(abort('bye'))` | `[]` | `S.state === 'ended' && ENDS.join() === 'bye' && TURNS.length === 2` | SES-END-1, SES-END-3 |
| Z5 | `run()` | `[]` | `SETTLED.length === 1 && isDeepStrictEqual(SETTLED[0][1], { state: 'broken', reason: err('bye') })` | SES-END-3, SES-END-4, SES-TURN-2 |
| Z6 | `rx(START_P); S.abort('again'); S.disconnected(); S.release(v.q)` | `[]` | `throwsCode(() => S.send(v.q, []), 'ENDED') && ENDS.length === 1` | SES-END-5 |

### ZA: Ending from this side (each row a fresh established session)

| # | step | output | then | IDs |
|---|---|---|---|---|
| ZA1 | `S.abort('done')` | `[abort('done')]` | `S.state === 'ended' && S.endReason === 'done'` | SES-END-2 |
| ZA2 | `v.q = S.send(S.bootstrap(), [], { answer: true }); S.disconnected()` | `[deliver(E(0), [], 0, IO(1))]` | `S.endReason === 'disconnected' && isDeepStrictEqual(S.settlement(v.q), { state: 'broken', reason: err('disconnected') })` | SES-END-1, SES-END-3 |

## Decisions

- Values are Syrup values with `Ref` objects for references, objects are
  plain handler functions, and the unit uses no npm package (SES-VAL-1 to
  SES-VAL-3, SES-OBJ-1, SES-API-6; `session-value-layering`).
- Every Ref belongs to one session, and handoff descriptors pass through
  values unchanged, as the seam for third-party handoffs (SES-API-4,
  SES-API-7, SES-VAL-2, SES-VAL-3; `session-refs-per-session`).
- References are released by an explicit `release`, and resolver-only
  imports by the engine after their notification (SES-REL-1, SES-REL-2,
  SES-GC-1 to SES-GC-3; `session-explicit-release`).
- Every received import descriptor, resolvers included, counts toward the
  wire-delta, and position 0 is never counted or collected (SES-IMP-3,
  SES-GC-1, SES-GC-4, SES-GC-5, SES-EXP-1; `session-wire-delta-counting`).
- Export positions start at 1, are allocated at first emission and never
  reused (SES-EXP-1, SES-GC-5; `session-positions`).
- Each question carries an answer position, counted from 0 and never
  reused, and a resolver (SES-SND-2, SES-SND-3, SES-RTE-2, SES-SET-1;
  `session-questions-carry-resolver`).
- A resolved promise routes its queue at once, before notifying listeners;
  a listener is told at settlement or given a promise of its own side
  (SES-PRM-1, SES-RTE-1, SES-RTE-2, SES-NOT-1, SES-LSN-1, SES-SET-1;
  `session-promise-propagation`).
- A resolver accepts exactly `fulfill` or `break` with one argument,
  resolves once and answers `VOID`; `wantsPartial` has no effect (SES-RSV-1,
  SES-LSN-2; `session-resolver-messages`).
- Deliveries and settlement callbacks are turns handed to `enqueue`, and a
  delivery turn after the end does nothing (SES-TURN-1, SES-TURN-2;
  `session-turns`).
- Engine-made break reasons are `desc:error` records with fixed texts
  (SES-OUT-2, SES-OBJ-2, SES-BOOT-1, SES-BOOT-2, SES-RSV-1, SES-VAL-4,
  SES-END-3; `session-break-reasons`).
- A message malformed for the session's state aborts it with its code as
  the reason and no other effect (SES-ERR-1 to SES-ERR-3, SES-DLV-1,
  SES-LSN-1, SES-GC-6, SES-GC-7; `session-peer-faults`).
- This side's `op:start-session` is sent at creation; the peer's is refused
  for a bad signature, this side's own key, or a peer other than the one
  dialed (SES-API-1, SES-HS-1 to SES-HS-4; `session-handshake-checks`).
- A Value nests at most 1000 containers (SES-VAL-1, SES-VAL-4, SES-DLV-1,
  SES-API-7, SES-NQ-2; `session-value-depth`).
- A received `op:flush` aborts the session (SES-ERR-4;
  `session-received-flush`).
- A received `op:get`, `op:index` or `op:untag` creates its answer broken
  (SES-ERR-4; `session-pipelining-ops`).
- The engine follows the pinned draft's shapes through the messages unit
  (`target-pre-september-drafts`) and, without `op:flush`, its promise
  shortening (`ordering-pinned-draft-no-flush`); positions may be 0
  (`positions-allow-zero`), and the GC operations are the plural ones
  (`gc-ops-plural-equal-lists`).

## Open questions

- **Q1 (owner): the value layer.** Whether the runtime's values stay Syrup
  values with `Ref`s or become `@endo/pass-style` passables changes the
  Contract's `Value`, `Ref` and `Handler` and the SES-VAL and SES-OBJ
  requirements (`session-value-layering`, and `endo-pass-style-runtime`
  against NODEPS-1).
- **Q2 (owner): `op:flush` received.** Aborting departs from
  `ordering-flush-gating`'s rule that a vat handles every `op:flush` it
  receives; handling it replaces SES-ERR-4 and X9
  (`session-received-flush`).
- **Q3 (owner):** the wire-facing choices recorded as `needs-owner`:
  `session-wire-delta-counting` (SES-IMP-3, SES-GC-4),
  `session-peer-faults` (SES-ERR-2), `session-handshake-checks`
  (SES-HS-2), `session-promise-propagation` (SES-PRM-1, SES-NOT-1),
  `session-questions-carry-resolver` (SES-SND-2),
  `session-resolver-messages` (SES-RSV-1), `session-break-reasons`
  (SES-OUT-2), `session-pipelining-ops` (SES-ERR-4) and
  `session-value-depth` (SES-VAL-1).
