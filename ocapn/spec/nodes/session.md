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
  - ocapn-test-suite:tests/third_party_handoffs.py
---
# CapTP session engine: one vat and its sessions, from handshake to abort

This unit is the CapTP state machine of one vat, in the dialect the
`messages` unit encodes (the CapTP draft pinned at d05fd19). A vat holds
local objects, promises and resolvers, one turn queue, and any number of
sessions, one per connection to a peer. On each session it performs the
handshake, serves a bootstrap object at position 0, delivers messages to
objects the embedder supplies as plain functions, keeps the import, export
and answer tables, pipelines and forwards messages, answers `op:listen`,
notifies resolvers, shortens promises with `op:flush`, counts references
for the GC operations, and ends the session on `op:abort`. It does no I/O
and has no clock or randomness: the embedder hands each session decoded
operations, receives the operations it emits, and runs the turns the vat
enqueues. Third-party handoffs and the passable-value layer are outside
it; its seams for handoffs are each session's `bootstrapMethods` and the
vat's export and import hooks. A vat corresponds to a vat of the
`ordering` model and a session to its two channels with one peer: one
`receive` call to one `Receive` step, one turn to one `Deliver` step, a
`send` to an `AppSend`, the `op:listen` a `whenSettled` call sends to a
`Listen`, and sessions opened with `flush: true` to `Flush = TRUE`.

## Contract

```ts
import type { PeerLocator } from '../locators/index.ts';
import type { KeyPair } from '../crypto/index.ts';
import type { Op, DescSigEnvelope, DescHandoffGive, DescHandoffReceive } from '../messages/index.ts';

// ---------- Values ----------

/** The handoff descriptors (SES-VAL-2, SES-VAL-3, SES-HOOK-1, SES-HOOK-2). */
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

/** The greatest value, and the default, of `VatOptions.maxValueDepth` (SES-VAL-1). */
export declare const MAX_VALUE_DEPTH: 1000;

// ---------- References ----------

export type RefType = 'object' | 'promise' | 'resolver' | 'import-object' | 'import-promise' | 'question';

/** A reference. Created only by a Vat or its Sessions; belongs to that Vat (SES-API-4). */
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

// ---------- Vat and sessions ----------

/** An object's behaviour: called in a turn with the message's arguments; returns the result. */
export type Handler = (args: ValueList) => Value;

/** A unit of work the vat hands to `enqueue`; the embedder calls it later (SES-TURN-1). */
export type Turn = () => void;

/** Asked what to write on session `to` in place of `ref`, a Ref of session `from` (SES-HOOK-1). */
export type ExportHook = (ref: Ref, from: Session, to: Session) => HandoffDesc | undefined;

/** Asked what to put in place of `desc`, received on `session` (SES-HOOK-2). */
export type ImportHook = (desc: HandoffDesc, session: Session) => Value | undefined;

export interface VatOptions {
  /** Receives every turn the vat creates, in order (SES-TURN-1). */
  readonly enqueue: (turn: Turn) => void;
  readonly exportHook?: ExportHook;
  readonly importHook?: ImportHook;
  /** The greatest nesting depth of a Value, at most MAX_VALUE_DEPTH (SES-VAL-1). */
  readonly maxValueDepth?: number;
}

export interface SessionOptions {
  /** This side's per-session key pair. */
  readonly keyPair: KeyPair;
  /** This side's acceptable-location. */
  readonly location: PeerLocator;
  /** Receives every operation the engine sends on this session, in order (SES-OUT-1). */
  readonly output: (op: Op) => void;
  /** The peer this side dialed, if any (SES-HS-2, SES-HS-6). */
  readonly expectedPeer?: PeerLocator;
  /** true: this side accepted the connection, and sends its op:start-session after the peer's (SES-API-1, SES-HS-3). */
  readonly accepted?: boolean;
  /** Resolves a swiss number for this session's bootstrap object's `fetch` (SES-BOOT-1). */
  readonly fetch?: (swissNum: Uint8Array) => Ref | undefined;
  /** Handles this session's bootstrap messages other than `fetch` (SES-BOOT-2). */
  readonly bootstrapMethods?: Handler;
  /** Called once when the session becomes established (SES-HS-3). */
  readonly onEstablished?: () => void;
  /** Called once when the session ends (SES-END-1). */
  readonly onEnd?: (reason: string) => void;
  /** true: a listener on this session is sent `op:flush` where SES-NOT-1 says (SES-FL-1). */
  readonly flush?: boolean;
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

  /** The peer's bootstrap object, import position 0: one Ref for the session's life (SES-IMP-1). */
  bootstrap(): Ref;
}

export interface Vat {
  /** The sessions that have not ended, in the order they were opened (SES-API-8). */
  readonly sessions: readonly Session[];
  openSession(options: SessionOptions): Session;

  makeObject(handler: Handler): Ref;
  makePromise(): { readonly promise: Ref; readonly resolver: Ref };
  resolve(resolver: Ref, value: Value): void;
  breakPromise(resolver: Ref, reason: Value): void;
  send(target: Ref, args: ValueList, options?: SendOptions): Ref | undefined;
  whenSettled(ref: Ref, callback: (settlement: Settlement) => void): void;
  settlement(ref: Ref): Settlement;
  release(ref: Ref): void;
}

export declare function createVat(options: VatOptions): Vat;
```

Observable behaviour that the types do not show:

- **Closed world.** What this Contract and the Requirements do not state is
  outside the contract: callers must not depend on it and checks must not
  assert it (decision `closed-world-contracts`). The embedder is trusted:
  its arguments and what its functions return are assumed to be genuine
  values of their declared types, acyclic, and, apart from the faults
  SessionError reports, valid for the dependency contracts (a valid
  locator, an `Op` deep-equal to one the messages decoders return, strings
  that syrup `encode` accepts). The peer is not trusted: every operation
  `receive` accepts is inside the contract, whatever its positions and
  contents.
- **Throws.** A method of a Vat or a Session throws only a `SessionError`
  (`instanceof SessionError`, `instanceof Error`) with the code the
  requirements give; `message` is not part of the contract. `openSession`,
  `receive`, `receiveInvalid`, `abort`, `disconnected`, `release` (except
  `FOREIGN_REF`) and the turns never throw on their own account: a peer's
  fault is answered by `op:abort` (SES-ERR-2), and an exception thrown by a
  `Handler`, `fetch` or `bootstrapMethods` breaks the promise for its result
  (SES-OBJ-2, SES-BOOT-1). What a settlement callback throws propagates out
  of the turn that called it, unchanged, after the engine's state for that
  turn is complete. If `output`, `enqueue`, `onEnd`, `onEstablished` or a
  hook throws, or `output`, `enqueue` or `onEnd` calls a method of the vat
  or of one of its sessions, the behaviour is outside the contract.
- **Re-entrancy.** Handlers, `fetch`, `bootstrapMethods` and settlement
  callbacks run only inside turns (SES-TURN-1) and may call every method of
  the vat and its sessions. `onEstablished` is called as the last action
  of a `receive` call (SES-HS-3) and may call every method too. The hooks
  are called inside methods and turns and may call only what SES-HOOK-3
  lists. Inside a method the engine calls no embedder function other than
  `output`, `enqueue`, the hooks, `onEstablished` and `onEnd`.
- **Values.** The engine reads a `Value` by SES-VAL-1. Every Value it hands
  out (handler arguments, settlement values and reasons, the Values passed
  to the hooks) is deeply frozen except its `Uint8Array`s, which are not to
  be mutated. `Ref` and `Session` objects are compared by identity (`===`).
  Whether a container or byte array handed out is a new object, one of the
  received operation or one a hook returned is outside the contract.
- **Determinism.** The sequence of `output`, `enqueue`, `fetch`,
  `bootstrapMethods`, hook, `onEstablished` and `onEnd` calls, their
  arguments, and every value a method returns depend only on the options,
  the sequence of method calls and turns, and what the embedder's functions
  return (DET-1).
- **Resources.** SES-NQ-1 to SES-NQ-3.
- **For a unit that builds on this one.** A dependant sees this Contract
  and not the Requirements, so what it may rely on is repeated here; the
  requirements named are the definition.
  - *Export hook* (SES-HOOK-1). Before the engine writes on session S a
    Value each of whose Refs is local, a live Ref of S or a live Ref of
    another session that has not ended (message arguments, a notification,
    the reference passed once a flush is answered), it calls
    `exportHook(r, T, S)` once for each occurrence of a Ref r of another
    session T, in walk order, before any export position is allocated for
    the Value and before the operation carrying it is emitted on S, and
    writes the descriptor returned in that occurrence's place. With no
    hook, or `undefined` returned, the Value is unpassable on S and the hook
    is called for no later occurrence. A Value holding any other Ref of
    another session (not live, or of an ended session) is unpassable on S
    and calls no hook. Sending `op:flush` calls no hook.
  - *Import hook* (SES-HOOK-2). For each handoff descriptor in `args`
    received on S, in walk order, after the operation has passed its checks,
    the engine calls `importHook(d, S)` and puts the returned Value in the
    descriptor's place; with no hook, or `undefined` returned, the
    descriptor stays.
  - *Inside a hook* (SES-HOOK-3) the embedder may call `makeObject`,
    `makePromise`, `settlement`, `vat.sessions`, the properties and
    `bootstrap()` of every session, and `send` with a target whose End is a
    remote target of a session other than S. Such a `send` takes effect at
    once: an operation it emits on its session (a handoff's deposit) is
    emitted there before every operation emitted after the hook returns, and
    before the operation on S that carries the hook's descriptor.
  - *Bootstrap methods* (SES-BOOT-2). A delivery to the bootstrap object of
    S whose first argument is not `symbol('fetch')` is handled by S's
    `bootstrapMethods` as a `Handler`, in a turn: its result fulfills the
    message's answer, and what it throws breaks it.
  - *One session per peer* (SES-HS-3, SES-HS-6). A session opened with
    `accepted: true` sends its `op:start-session` only once the peer's has
    passed every check below, and only `op:abort` when one fails. A
    session whose peer passes the handshake checks is aborted with
    `DUPLICATE_SESSION` if the vat has an established session with the
    same peer; otherwise, unless it is *dialled* (opened with an
    `expectedPeer` and without `accepted: true`), for each handshaking
    dialled session whose `expectedPeer` is that peer, one of the two is
    aborted with `CROSSED_HELLOS`, chosen by public identifiers. An aborted
    session ends as `abort` ends it.
  - *Sessions and turns* (SES-API-8, SES-HS-3, SES-IMP-1, SES-TURN-1).
    `vat.sessions` lists the sessions that have not ended, in the order
    opened. `onEstablished` is called once, as the last action of the
    `receive` that establishes the session; `bootstrap()` throws
    `NOT_ESTABLISHED` before that, and then returns one Ref, held until the
    application releases it. The embedder runs the turns `enqueue` received
    one at a time, each once, in the order received; the order of messages
    across vats holds only then.
  - *Ended sessions* (SES-END-1, SES-TURN-2, SES-RTE-1). Ending sets
    `state` and `endReason` and takes the session out of `vat.sessions`
    before `onEnd` is called, inside the call that ends it. A delivery turn
    for a message received on a session that has ended when the turn runs
    calls no `Handler`, `fetch` or `bootstrapMethods`; one the application
    sent runs. A message routed to a remote target of an ended session T
    has its answer broken with `err(endReason)` of T.
  - *Promise shortening* (SES-FL-1 to SES-FL-6). On a session opened with
    `flush: true` a peer listener that would be told of a reference on
    another path is sent `op:flush`, and told the end of the engine's chain
    once the peer answers. Every `op:flush` received is answered in a turn,
    after which messages for the flushed promise wait at a new promise of
    this vat and none is sent on that session addressed to it.

## Requirements

### Surface

- **SES-API-1** `createVat(options)` returns a new Vat with no sessions and
  calls no option. `vat.openSession(options)` returns a new Session of that
  vat in state `'handshaking'`. Unless `options.accepted` is `true`, it
  calls `options.output` before it returns, exactly once, with *this side's
  start*, an operation deep-equal to
  `buildStartSession(options.keyPair.privateKey, options.location)`. It
  calls no other embedder function.
- **SES-API-2** `sessionId`, `peerPublicKey` and `peerLocation` are
  `undefined` until the session becomes established and are then set once
  (SES-HS-3), also after it ends. `endReason` is `undefined` until the
  session ends and is then the reason SES-END-1 gives. `state` moves only
  from `'handshaking'` to `'established'`, and from either to `'ended'`.
- **SES-API-3** `bootstrap()` throws `NOT_ESTABLISHED` in state
  `'handshaking'` and `ENDED` in state `'ended'`. Every other method of a
  Session or of the Vat may be called whatever the state of each session,
  with the effects the requirements give for those states.
- **SES-API-4** Every `Ref` belongs to the Vat that created it or whose
  Session created it. A Ref of type `'import-object'`, `'import-promise'`
  or `'question'` also belongs to the Session that created it, *its
  session*; a Ref of type `'object'`, `'promise'` or `'resolver'` is
  *local*. A method given a Ref of another Vat as its `target`, `resolver`
  or `ref` argument, or anywhere inside a Value argument, throws
  `FOREIGN_REF`.
- **SES-API-5** `new SessionError(code, message)` is an `Error` with `name
  === 'SessionError'` and the given `code` and `message`.
- **SES-API-6** `makeObject(handler)` returns a new Ref of type `'object'`
  whose deliveries call `handler` (SES-OBJ-1). `makePromise()` returns a new
  frozen object holding a new unresolved Ref of type `'promise'` and a new
  Ref of type `'resolver'` that resolves it (SES-RSV-1).
- **SES-API-7** Checks of `send`, `resolve` and `breakPromise` are made in
  this order, and the first failure is thrown before any effect: the target
  or resolver Ref (`FOREIGN_REF`, then `RELEASED` for a Ref marked released
  by the application, SES-REL-1, then, for `resolve` and `breakPromise`,
  `NOT_RESOLVER` unless its type is `'resolver'`); then the Value argument
  (`args`, `value`, `reason`) by a walk of the whole Value in walk order
  (SES-VAL-1), the first Ref of another Vat (`FOREIGN_REF`) or marked
  released (`RELEASED`) in walk order, and after the walk `TOO_DEEP` if its
  depth exceeds the vat's depth limit (SES-VAL-1). `whenSettled` and
  `settlement` check their Ref as the target is checked.
- **SES-API-8** `vat.sessions` is a new frozen array of the vat's Sessions
  whose state is not `'ended'`, in the order `openSession` created them.

### Values

- **SES-VAL-1** *Reading a Value.* A value `x` is: a reference if `x
  instanceof Ref`; a byte array if `x instanceof Uint8Array`; a list if
  `Array.isArray(x)`; a struct or record if it is an object whose `kind` is
  `'struct'` or `'record'`; a handoff descriptor if it is an object whose
  `type` is `'desc:sig-envelope'`, `'desc:handoff-give'` or
  `'desc:handoff-receive'`; otherwise a boolean, bigint, number, string or
  symbol leaf. Lists, structs and records are containers; references and
  handoff descriptors are leaves. A container's children, in order, are a
  list's elements, each struct entry's key and then its value in entry
  order, and a record's label and then its fields; *walk order* is
  depth-first pre-order over children. The depth of a Value is the largest
  number of containers on one path from it down to a leaf or an empty
  container: a leaf has depth 0, `[]` depth 1, and 1000 nested lists around
  `1n` depth 1000. The vat's *depth limit* is `options.maxValueDepth`, or
  `MAX_VALUE_DEPTH` (1000) when it is absent; a `maxValueDepth` other than
  a whole number from 1 to 1000 is outside the contract.
- **SES-VAL-2** *Incoming values.* The Value the engine makes from an
  `args` list received on session S is that list with every descriptor
  occurrence replaced, in walk order. An occurrence is a record reached in
  walk order whose label is the symbol of one of the seven descriptor types
  (the records `collectDescriptors` returns); its contents are not walked.
  `desc:import-object k` and `desc:import-promise k` become S's import Ref
  of SES-IMP-1; `desc:export k` the Ref exported on S at k (SES-EXP-1),
  which for k = 0 is S's bootstrap object, a local Ref of type `'object'`
  (always the same Ref for S); `desc:answer n` S's answer promise at
  n (SES-DLV-2); a handoff descriptor what SES-HOOK-2 gives. Everything
  else is kept: lists, structs and records with the same children in the
  same order, and every leaf deep-equal to the received one.
- **SES-VAL-3** *Writing a Value on session S.* The Syrup value the engine
  emits on S for a Value passable on S (SES-EXP-3) is that Value with, in
  walk order, every local Ref and every Ref of S replaced by `descToSyrup`
  of its descriptor (SES-EXP-1, SES-EXP-2), every Ref of another session by
  `descToSyrup` of the descriptor the export hook gave for that occurrence
  (SES-HOOK-1), and every handoff descriptor by `descToSyrup` of it;
  containers are rebuilt with the same children in order, leaves kept.
  Export positions are allocated and counts incremented in that walk order,
  and only once the whole Value is known to be passable on S.
- **SES-VAL-4** A Value a Handler returns, or `fetch` returns, that contains
  a Ref of another Vat or is deeper than the depth limit is not used: the
  message's answer promise, if any, is broken with `err('unpassable
  value')`.

### Imports and exports

- **SES-IMP-1** *Import entries.* For each position k each session keeps at
  most one import entry, of kind `'import-object'` or `'import-promise'`,
  holding one Ref of that type whose session it is. A `desc:import-object k`
  or `desc:import-promise k` received on S uses S's live entry for k, or
  creates one of its kind with a new Ref. When S becomes established it gets
  an entry of kind `'import-object'` for position 0, the peer's bootstrap
  object, whose Ref `bootstrap()` returns for the rest of the session
  (SES-GC-4). An occurrence whose kind differs from the live entry's, or
  from an earlier occurrence of k in the same operation, is the fault
  `IMPORT_KIND` (SES-ERR-2).
- **SES-IMP-2** *Identity.* While an import entry is live, every occurrence
  of its position yields its Ref (`===`). After the entry is removed
  (SES-GC-1), a later occurrence creates a new entry with a new Ref, and the
  old Ref stays removed.
- **SES-IMP-3** *Counts.* An import entry k counts its *wire count*: 1 for
  each occurrence of k received, in `args`, in `resolveMe` or in an
  `op:listen` resolver, including several occurrences in one operation. The
  entry for position 0 made at establishment starts with wire count 1, for
  the peer's bootstrap export, and held by the application. An occurrence in
  `args`, and no other, marks the entry *held by the application* and, if
  its Ref is marked released by the application (SES-REL-1), clears that
  mark. Each occurrence as `resolveMe`, as an `op:listen` resolver, as the
  `confirm` of an `op:flush` or in a flush response (SES-FL-3, SES-FL-5)
  adds one *obligation*, removed when the notification it asks for is sent
  (SES-NOT-1) or the session ends.
- **SES-EXP-1** *Exports.* The engine writes a local Ref of type `'object'`
  or `'resolver'` on session S as `desc:import-object e` and one of type
  `'promise'` as `desc:import-promise e`, where e is the Ref's live export
  position on S or, if it has none there, a new one: each session's export
  counter starts at 1, grows by 1 for each new export of that session, and
  is never reused in it. Each such write adds 1 to the export's count on S.
  S's bootstrap object is written on S as `desc:import-object 0`: export 0
  of S is live from S's establishment with count 1, each write adds 1, and a
  write after it was removed (SES-GC-5) makes it live again with count 1. On
  another session it is written as any local object is.
- **SES-EXP-2** The engine writes on S an import Ref of S whose entry is
  live as `desc:export k`, and a question of S whose answer position n is
  live (SES-SND-2, SES-REL-2) as `desc:answer n`. Neither changes a count.
- **SES-EXP-3** *Live and passable.* A Ref is *live* when it is local, an
  import Ref whose entry has not been removed, or a question whose answer
  position is live. A Value is *passable on session S* when each of its
  Refs is local, is a live Ref of S, or is a live Ref of another session
  that has not ended for which the export hook gives a descriptor
  (SES-HOOK-1). Where the requirements write a Value that is not passable,
  they say what is done instead.

### Receiving `op:deliver`

- **SES-DLV-1** *Checks.* A received `op:deliver` in state `'established'`
  is checked in this order, and the first fault aborts the session
  (SES-ERR-2) with no other effect: `to` (`desc:export k`: a live export,
  else `UNKNOWN_EXPORT`; `desc:answer n`: a live answer, else
  `UNKNOWN_ANSWER`); `args`, by `collectDescriptors(args, { maxDepth: L })`
  with L the depth limit (a `MessageError` is `INVALID_MESSAGE`), then each
  occurrence in walk order (`desc:export` and `desc:answer` as `to` is
  checked, imports by SES-IMP-1); `answerPos` (a live answer position is
  `ANSWER_IN_USE`); `resolveMe` (by SES-IMP-1).
- **SES-DLV-2** *Effects*, in this order: the import occurrences of `args`
  are counted in walk order (SES-IMP-3), then `resolveMe`'s; the arguments
  become a frozen ValueList (SES-VAL-2); if `answerPos` is a number n or
  `resolveMe` is not `false`, a new answer promise is created (a local Ref
  of type `'promise'`), recorded as the session's answer at n when there is
  one, and given the resolver of `resolveMe` as its first listener
  (SES-NOT-1); then the message, with that answer promise if any, is routed
  to the Ref `to` names (SES-RTE-1) as a message *received on* the session.
- **SES-DLV-3** An answer position n stays live from the `op:deliver` that
  creates it until an `op:gc-answers` listing n (SES-GC-7); the answer
  promise itself is unaffected by that removal.

### Routing and turns

- **SES-RTE-1** *Routing* a message (a ValueList and an optional answer
  promise) to a Ref r: let e be End(r) (SES-PRM-4).
  - e is a Ref of type `'object'` or `'resolver'` (a bootstrap object
    included): one delivery turn for (e, message) is enqueued.
  - e is a pending `'promise'`: the message is appended to its queue.
  - e is a `'promise'`, question or import-promise broken with reason x:
    the answer, if any, is broken with x.
  - e is fulfilled with a value that is not a Ref: the answer, if any, is
    broken with `err('not a reference')`.
  - e is an import-object Ref, or a pending question or import-promise
    (a *remote target*, live or not), of session T: if T has ended, the
    answer is broken with `err(endReason)` of T; else if e is not live
    (SES-EXP-3), with `err('released reference')`; else if the arguments
    are not passable on T, with `err('unpassable value')`; otherwise the
    message is sent on T by SES-RTE-2, whatever session it was received on.
- **SES-RTE-2** *Sending to a peer.* Without an answer promise, the engine
  emits on T `op:deliver(desc(e), args, false, false)`, where desc(e) is the
  typed form of e's descriptor (SES-EXP-2) and `args` the arguments written
  on T (SES-VAL-3). With one, it creates a question on T exactly as `send`
  with `answer: true` does (SES-SND-2), and then fulfills the answer promise
  with that question (SES-PRM-1).
- **SES-TURN-1** *Turns.* The vat calls its `enqueue(turn)` once for each
  turn the requirements create, in the order they create them, and never
  runs a turn itself. The embedder runs the turns `enqueue` received one at
  a time, each once, in the order received, by calling each with no argument
  while no method of the vat or of its sessions and no other turn of the vat
  is running; the order in which messages sent on one reference reach their
  object across vats (SES-RTE-3, SES-FL-2 to SES-FL-6) holds only for vats
  run that way. A turn run in another order still performs the delivery or
  callback it was created for, with effects that depend on the state when it
  runs.
- **SES-TURN-2** A delivery turn for a message received on a session that
  has ended when the turn runs does nothing. A delivery turn for a message
  the application sent, and a settlement-callback turn (SES-SET-1), run in
  every state of every session. A message that waits at a promise stays
  received on its session when it is routed later.
- **SES-OBJ-1** A delivery turn to an object calls its handler once with the
  message's frozen ValueList and, if the message has an answer promise,
  fulfills it with the returned Value (SES-PRM-1), subject to SES-VAL-4. A
  message without one discards the result.
- **SES-OBJ-2** If the handler throws a value x, the answer promise, if any,
  is broken with `err(t)`: t is `x.message` when `x instanceof Error` and
  `x.message` is a string with no lone surrogate (which syrup `encode`
  rejects), and `'handler failed'` otherwise. Nothing else of x is sent, and
  x does not leave the turn; a `message` getter that throws is outside the
  contract.
- **SES-RTE-3** *Forwarding order.* SES-RTE-2 passes the operation to T's
  `output` during the routing, so a message received on one session and
  routed to a remote target of T follows on T every operation T emitted
  before it and precedes every operation emitted after it. The messages
  queued on a promise are routed in queue order when it resolves, before
  its listeners are notified (SES-PRM-1).

### Bootstrap object

- **SES-BOOT-1** A delivery turn to the bootstrap object of session S with
  arguments `[symbol('fetch'), s]`, where s is a `Uint8Array`, calls S's
  `options.fetch(s)` once (if `fetch` is absent, the result is
  `undefined`); a returned Ref fulfills the answer promise, if any (subject
  to SES-VAL-4), `undefined` breaks it with `err('unknown swiss number')`,
  and a `fetch` that throws breaks it as SES-OBJ-2 says. Arguments whose
  first element is `symbol('fetch')` but that are not exactly two elements
  with a `Uint8Array` second break it with `err('bad fetch arguments')`,
  without calling `fetch`.
- **SES-BOOT-2** Any other delivery to the bootstrap object of S is handled
  by S's `options.bootstrapMethods` as a handler (SES-OBJ-1, SES-OBJ-2),
  or, when it is absent, breaks the answer promise, if any, with
  `err('unknown bootstrap method')`.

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
  (SES-RSV-1, SES-SND-2, SES-SET-1) or when its session ends (SES-END-3).
- **SES-RSV-1** A resolver's promise is the `'promise'` it was made with by
  `makePromise` or by a flush turn (SES-FL-3), or the question or
  import-promise an internal resolver was made for (SES-SND-2, SES-SET-1);
  a confirmation resolver has none and acts by SES-FL-5 alone. A delivery
  turn to a resolver: arguments `[symbol('fulfill'), x]` resolve its
  promise fulfilled with x, `[symbol('break'), x]` broken with x (SES-PRM-1,
  a no-op if it is already resolved), and then the message's answer
  promise, if any, is fulfilled with `VOID`; any other arguments break the
  answer promise, if any, with `err('bad resolver message')` and leave the
  promise as it is. `resolve(resolver, value)` and `breakPromise(resolver,
  reason)` resolve it at once, in the call, the same way.

### Notifying listeners

- **SES-NOT-1** *Notification.* A listener is a peer resolver: the import
  entry k of a session S given as the `resolveMe` of an `op:deliver`
  (SES-DLV-2) or the resolver of an `op:listen` received on S. To notify it
  about a Ref r while S has not ended, let e be End(r):
  - e is a pending `'promise'`: the listener is registered on e instead;
  - e is a remote target (SES-RTE-1), k ≥ 1 and S was opened with `flush:
    true`: the engine *flushes* the listener (SES-FL-1) and emits no
    notification;
  - e is broken with x: the engine emits on S `op:deliver(desc:export k,
    [symbol('break'), x], false, false)`;
  - e is fulfilled with a non-Ref Value x: it emits `[symbol('fulfill'), x]`
    the same way;
  - otherwise (an object, a resolver, an import Ref, a pending question or
    import-promise, of any session): it emits `[symbol('fulfill'), e]`.
  The list is written on S (SES-VAL-3); if it is not passable on S,
  `[symbol('break'), err('unpassable value')]` is emitted instead. After
  emitting or flushing, one obligation of entry k is removed (SES-GC-2). A
  listener registered on e is notified about e again when e is resolved
  (SES-PRM-1). After S has ended a notification does nothing.
- **SES-LSN-1** A received `op:listen` in state `'established'` is checked:
  `to` as in SES-DLV-1, then `resolver` by SES-IMP-1; a fault aborts the
  session. Otherwise the resolver's occurrence is counted (SES-IMP-3) and
  the listener is notified about the Ref `to` names (SES-NOT-1), within the
  `receive` call; an object, resolver or bootstrap Ref is notified at once
  as fulfilled with itself.
- **SES-LSN-2** `wantsPartial` has no effect.

### Promise shortening

The engine is the *Shortener* of a flush it sends and the *Holder* of one
it receives; one vat may be both for the same chain.

- **SES-FL-1** *Sending `op:flush`.* To flush listener entry k of session S
  for a Ref whose End is e (SES-NOT-1), the engine creates a new
  *confirmation resolver* c, a local Ref of type `'resolver'` holding the
  flush: S, k and the flush's *target* e. It allocates c's export position
  ec on S as SES-EXP-1 does (count 1) and emits on S `op:flush` with `to`
  `desc:export k` and `confirm` `desc:import-object ec`. The flush is then
  *outstanding* until its response is received (SES-FL-5). No hook is called
  and nothing else is emitted for it. Only SES-NOT-1 emits `op:flush`: never
  on a session opened without `flush: true`.
- **SES-FL-2** *While a flush is outstanding*, a message routed to the
  shortened promise, one from the Holder included, follows End as SES-RTE-1
  says: on to e, or into the queue of a promise e has since been fulfilled
  with (SES-FL-3).
- **SES-FL-3** *Answering `op:flush`.* A received `op:flush` in state
  `'established'` is checked in this order: `to` as in SES-DLV-1
  (`UNKNOWN_EXPORT`); a Ref `to` names that is not a resolver with a promise
  (SES-RSV-1), position 0 included, is `FLUSH_NOT_RESOLVER`; then `confirm`
  by SES-IMP-1. A fault aborts the session (SES-ERR-2). Otherwise
  `confirm`'s occurrence is counted with one obligation (SES-IMP-3) and one
  *flush turn* is enqueued, a turn for an operation received on S
  (SES-TURN-2), whatever flushes of this vat are outstanding. The flush turn
  creates a new `'promise'` f and a new resolver r2 of f, resolves the
  resolver's promise fulfilled with f (SES-PRM-1; nothing if it is resolved
  already), and then notifies the `confirm` entry about r2 (SES-NOT-1),
  which emits `[symbol('fulfill'), desc:import-object e2]`, e2 being r2's
  new export position on S.
- **SES-FL-4** *The Holder leaves the flushed path.* After the flush turn
  for a resolver of a question or import-promise q of S, the engine emits on
  S no `op:deliver` addressed to q (SES-RTE-2 with e = q): End(q) passes
  through f, so a message routed to q or to a promise fulfilled with q,
  whether the application sent it, a peer sent it to be forwarded, or S
  itself sent it, waits in f's queue in the order routed, and leaves it in
  that order when r2 is fulfilled (SES-PRM-1).
- **SES-FL-5** *The response.* An `op:deliver` received on S whose `to`
  names a confirmation resolver of a flush sent on S is, after the checks of
  SES-DLV-1, checked again: a flush not outstanding is `FLUSH_ANSWERED`;
  `args` other than exactly `symbol('fulfill')` and one `desc:import-object`
  or `desc:import-promise` are `BAD_FLUSH_RESPONSE`. Otherwise the flush
  stops being outstanding as the operation is received, the import is
  counted with one obligation (SES-IMP-3), and the operation's delivery turn
  notifies that entry, the Holder's new resolver, about End(e) of the
  flush's target e, taken when the turn runs, as SES-NOT-1 does except that
  a pending `'promise'` of this vat is emitted as `[symbol('fulfill'), it]`
  and nothing is flushed; then the message's answer promise, if any, is
  fulfilled with `VOID`. The export hook is called in that turn when End(e)
  is a live Ref of a session other than S that has not ended (SES-HOOK-1),
  and otherwise not. Any other message delivered to a confirmation resolver
  breaks its answer promise, if any, with `err('bad resolver message')`, and
  `resolve` and `breakPromise` with one do nothing.
- **SES-FL-6** *Concurrent shortening.* So a vat whose flush with target e
  is outstanding and that receives an `op:flush` for the resolver of e
  answers it at once (SES-FL-3); from that turn on, messages it routes to e,
  those its own Holder sends included, wait at the new promise f and are not
  sent on toward e (SES-FL-4); and its own response passes f, still pending,
  or what f has been fulfilled with since (SES-FL-5).

### Sending from the application

- **SES-SND-1** `send(target, args)` without `answer: true` routes the
  message `args` (a frozen copy of the list) with no answer promise to
  `target` (SES-RTE-1) and returns `undefined`.
- **SES-SND-2** `send(target, args, { answer: true })`: when End(target) is
  a live remote target (SES-RTE-1) whose session T has not ended and `args`
  is passable on T, the engine creates a question on T: it takes T's next
  answer position n (a counter of each session, starting at 0, growing by 1
  for each question, never reused in the session), creates a new Ref of
  type `'question'` of T and a new internal resolver Ref for it, writes
  `args` on T (SES-VAL-3), allocates the resolver's export position on T
  (SES-EXP-1), and emits on T `op:deliver(desc(End(target)), args, n,
  desc:import-object e)`, where e is the resolver's position; it returns the
  question. When End(target) is such a remote target and `args` is not
  passable on T, it returns a new `'promise'` Ref broken with
  `err('unpassable value')`. Otherwise it creates a new `'promise'` Ref,
  routes the message with it as the answer promise (SES-RTE-1) and returns
  it.
- **SES-SND-3** The internal resolver of a question resolves the question
  (SES-RSV-1) when the peer delivers to it. Answer position n is live from
  the question's creation until the question is released (SES-REL-2).

### Settlement

- **SES-SET-1** `whenSettled(r, callback)`: let e be End(r). If e is a pending
  `'promise'`, question or import-promise, the callback is registered on e,
  and SES-SET-1 is applied again to e with the same callback when e is
  resolved (SES-PRM-1); when e is an import-promise on which the vat has
  not yet listened, whose entry is live and whose session is established,
  the engine first emits on that session `op:listen (desc:export k,
  desc:import-object e2, false)` with a new internal resolver for e at
  export position e2 (one listen per import-promise). Otherwise one
  settlement-callback turn is enqueued that calls `callback` with
  `settlement(r)` taken when the turn is enqueued; releasing r before the
  turn runs does not change it.
- **SES-SET-2** `settlement(r)` returns a new frozen object: with e =
  End(r), `{ state: 'broken', reason }` if e is broken, `{ state:
  'fulfilled', value }` with the fulfilling Value if e is fulfilled with a
  non-Ref, `{ state: 'fulfilled', value: e }` if e is an object, resolver or
  import-object Ref, and `{ state: 'pending' }` otherwise. It has no other
  effect.

### Release and garbage collection

- **SES-REL-1** `release(r)` for an import Ref not marked released by the
  application marks it so: it clears its entry's application hold, if the
  entry is live, then applies SES-GC-2. Releasing a Ref marked released and
  releasing a local Ref do nothing. A Ref received again in `args` is no
  longer marked (SES-IMP-3).
- **SES-REL-2** `release(q)` for a question not yet released marks it
  released and, if its answer position n is live and the session is
  established, emits `op:gc-answers([n])`; n is then no longer live. A
  question already released is not released again.
- **SES-GC-1** The engine removes an import entry k only when it has
  no application hold and no obligation, and it then emits
  `op:gc-exports([k], [c])`, c being the entry's wire count, in the same
  step. No other event removes an entry or emits `op:gc-exports`.
- **SES-GC-2** SES-GC-1 is applied after every change that clears a hold
  (SES-REL-1) or removes an obligation (SES-NOT-1). In state `'ended'` no
  entry is removed and nothing is emitted.
- **SES-GC-3** So an entry that only ever appeared as a `resolveMe` or
  `op:listen` resolver is removed right after its last notification, and
  its `op:gc-exports` immediately follows that notification's `op:deliver`
  (or the `op:flush` that took its place, SES-FL-1).
- **SES-GC-4** *Position 0* is counted, held and removed as every other
  position. `bootstrap()` returns the same Ref after its entry is removed,
  and a later occurrence of position 0 creates a new entry (SES-IMP-2).
  While export 0 of S is not live, a received `desc:export 0` is
  `UNKNOWN_EXPORT` (SES-DLV-1).
- **SES-GC-5** A received `op:gc-exports` subtracts each `wireDeltas[i]`
  from the count of export `exportPositions[i]`, in list order; an export
  whose count reaches 0 is removed, its position no longer live and its Ref
  without an export position (a later emission allocates a new one, or
  makes export 0 live again, SES-EXP-1).
- **SES-GC-6** The entries of a received `op:gc-exports` are checked in list
  order before any count changes: a position that is not a live export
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
  SES-HS-4 to SES-HS-6, SES-DLV-1, SES-LSN-1, SES-GC-6, SES-GC-7,
  SES-ERR-1, SES-ERR-4, SES-FL-3 and SES-FL-5: `BAD_SIGNATURE`, `SAME_KEY`,
  `WRONG_PEER`, `NOT_STARTED`, `UNEXPECTED_START`, `DUPLICATE_SESSION`,
  `CROSSED_HELLOS`, `UNKNOWN_EXPORT`, `UNKNOWN_ANSWER`, `ANSWER_IN_USE`,
  `IMPORT_KIND`, `INVALID_MESSAGE`, `GC_UNKNOWN_EXPORT`, `GC_DELTA`,
  `GC_UNKNOWN_ANSWER`, `FLUSH_NOT_RESOLVER`, `FLUSH_ANSWERED`,
  `BAD_FLUSH_RESPONSE`.
- **SES-ERR-3** A received operation is either applied whole or, when one of
  its checks fails, not applied at all: no count, table, promise or turn
  changes before the abort.
- **SES-ERR-4** In state `'established'`, a received `op:get`, `op:index` or
  `op:untag` is checked (`receiver` as `to` in SES-DLV-1, then
  `newAnswerPos` as `answerPos`) and then creates the answer promise at
  `newAnswerPos`, broken with `err('unsupported operation')`.

### Handshake

- **SES-HS-1** The only operations this side sends on a session before the
  peer's `op:start-session` has passed SES-HS-2 and SES-HS-6 are this side's
  start, on a session opened without `accepted: true` (SES-API-1), and
  `op:abort`.
- **SES-HS-2** In state `'handshaking'`, a received `op:start-session` is
  checked in this order: `verifyStartSession(op)` false is `BAD_SIGNATURE`;
  a `sessionPubkey` byte-equal to `options.keyPair.publicKey` is
  `SAME_KEY`; when `options.expectedPeer` is given,
  `samePeer(op.acceptableLocation, options.expectedPeer)` false is
  `WRONG_PEER`. A fault aborts the session.
- **SES-HS-3** Otherwise, unless SES-HS-6 aborts it, the session emits this
  side's start if it was opened with `accepted: true`, and then becomes
  `'established'`, with `peerPublicKey` the op's `sessionPubkey`,
  `peerLocation` its `acceptableLocation` and `sessionId` equal to the
  crypto contract's `sessionId(publicId(options.keyPair.publicKey),
  publicId(peerPublicKey))`; nothing else is emitted on it, and
  `options.onEstablished()`, if given, is called as the last action of the
  `receive` call.
- **SES-HS-4** In state `'handshaking'`, a received `op:abort` ends the
  session (SES-END-1), and any other operation is `NOT_STARTED`.
- **SES-HS-5** In state `'established'`, a received `op:start-session` is
  `UNEXPECTED_START`.
- **SES-HS-6** *One session per peer.* A session is *dialled* when it was
  opened with an `expectedPeer` and without `accepted: true`. When a
  received `op:start-session` passes SES-HS-2 on session N, with location L
  and key K, the vat's other sessions that have not ended are examined in
  two passes, each in the order they were opened. First, if any of them is
  established and its `peerLocation` is the same peer as L (`samePeer`), N,
  the later connection, is aborted with `DUPLICATE_SESSION` and no session
  is compared. Otherwise, unless N is dialled, in the second pass each
  dialled one O in state `'handshaking'` whose `expectedPeer` is the same
  peer as L (*crossed hellos*) is compared: if
  `comparePublicIds(publicId(O's keyPair.publicKey), publicId(K))` is -1, O
  is ended as `O.abort('CROSSED_HELLOS')` ends it (SES-END-2) and the next
  one is examined; otherwise N is aborted with `CROSSED_HELLOS` and no other
  session is examined. So a session opened with `accepted: true` that loses
  has emitted only its `op:abort`, and one that wins emits its start after
  the `op:abort` of each O it beat.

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
- **SES-END-3** On ending, every pending question of the session not
  released by the application, every pending import-promise of the
  session and every pending promise a flush turn of the session created
  (SES-FL-3) is broken with `err(reason)`, in the order their Refs were
  created (SES-PRM-1). Other local promises, their queues, the answers and
  the vat's other sessions are left as they are.
- **SES-END-4** Settlement callbacks registered on a Ref that ending breaks
  are enqueued by SES-PRM-1 and SES-SET-1 like any other.
- **SES-END-5** After the session has ended, `receive`, `receiveInvalid`,
  `abort` and `disconnected` do nothing, no operation is emitted, and
  `onEnd` is not called again.

### Output

- **SES-OUT-1** Every operation is emitted on one session and passed to its
  `output`, synchronously inside the method call or turn that emits it, as
  a typed `Op` that `opToSyrup` accepts; descriptors in its typed fields
  and in `args` are those SES-EXP-1, SES-EXP-2 and SES-HOOK-1 give. An
  operation about an import entry, export, answer or question is emitted on
  the session it belongs to, a reply to a received operation on the session
  that received it, and a message to a remote target on that target's
  session (SES-RTE-2). Across all sessions of a vat, operations are passed
  to the `output`s in the order the requirements emit them.
- **SES-OUT-2** `err(s)` is `record(symbol('desc:error'), [s])` and `VOID`
  is `record(symbol('void'), [])`. No other break reason is generated by
  the engine than those the requirements name.

### Handoff seams

- **SES-HOOK-1** *A Ref of another session.* When the engine checks whether
  a Value is passable on session S and every Ref in it is local, a live Ref
  of S, or a live Ref of another session that has not ended, it calls the
  vat's `exportHook(r, T, S)` for each occurrence of a Ref r of another
  session T, in walk order, before any export position is allocated for the
  Value and before the operation that carries it is emitted. A returned
  descriptor is written in that occurrence's place (SES-VAL-3). When the
  hook is absent or returns `undefined`, the Value is not passable on S
  and the hook is not called for the later occurrences. The hook is called
  once per occurrence for each Value the requirements write: the check and
  the write use the same descriptors.
- **SES-HOOK-2** *A received handoff descriptor.* When SES-VAL-2 meets a
  handoff descriptor in `args` received on S, the engine calls the vat's
  `importHook(d, S)` with the typed descriptor `collectDescriptors` returns
  for it, in walk order, after the operation's checks and its import counts
  (SES-DLV-2). A returned Value is put in the descriptor's place; when the
  hook is absent or returns `undefined`, the typed descriptor is. A
  returned Value that holds a Ref of another Vat, or that makes the
  arguments deeper than the depth limit, is outside the contract.
- **SES-HOOK-3** *What a hook may call.* Inside a hook, the embedder may
  call `makeObject`, `makePromise`, `settlement`, `vat.sessions`, the
  properties and `bootstrap()` of every session, and `send` with a target
  whose End is a remote target of a session other than the one the hook was
  called for (S above); such a `send` takes effect at once, so an operation
  it emits on its session precedes there every operation emitted after the
  hook returns. Any other call made inside a hook is outside the contract.

### Resources

- **SES-NQ-1** The total time of all method calls and turns of one vat and
  its sessions, not counting time inside the embedder's functions, is
  O(N log N), where N is the total size of the received operations and of
  the Values passed in, plus the number of calls and turns. In particular
  following End through a chain of fulfilled promises does not cost time
  linear in the chain's length on every use.
- **SES-NQ-2** No method or turn overflows the stack for a Value of any
  depth or a promise chain of any length.
- **SES-NQ-3** The NQ-1 scaling tests for this unit cover, at n and 8n: n
  messages pipelined on one pending answer, then resolved; a chain of n
  answers each fulfilled with the previous one (through a handler that
  returns its argument), then n sends on its last link; an `args` list with
  n import occurrences; and an `op:gc-exports` with n entries.

## Vectors

Each table below is a script: its rows run in order, in one scope, against
the vat `V` and its sessions `S` and `T` that `setup()` and `open2()`
create, with `v` an empty object per script for naming values. Every cell
is JavaScript over the names defined in the two blocks below. To run a row:
set `OUT = []`, run the **step**, check that `OUT` deep-equals
(`assert.deepStrictEqual`) the **output** list of operations (those emitted
on `T` wrapped by `t`), then, unless it is `-`, that the **then**
expression is `true`. In scripts HB, X, ZA and CH every row is independent:
an HB or CH row creates its own vat in its step; an X or ZA row is preceded
by `setup(); rx(START_P);` and an emptied `v`, and only what its step emits
is compared. The rows also pin the export positions (SES-EXP-1), answer
positions (SES-SND-2) and emission order (SES-OUT-1) they show.

Notation (`symbol(n)` is `Symbol.for(n)`; operation helpers build typed
operations as the messages decoders return them):

```js
// From the dependency contracts: symbol, record (syrup); peerLocator, samePeer (locators);
// keyPairFromSeed, publicId, sessionId (crypto); buildStartSession, descFromSyrup, descToSyrup (messages).
// From this unit: createVat, Ref, SessionError. From node:util: isDeepStrictEqual.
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
const t = (op) => ({ T: op });
const deliver = (to, args, answerPos, resolveMe) =>
  ({ type: 'op:deliver', to: td(to), args, answerPos, resolveMe: resolveMe === false ? false : td(resolveMe) });
const listen = (to, resolver, wantsPartial = false) => ({ type: 'op:listen', to: td(to), resolver: td(resolver), wantsPartial });
const gcE = (exportPositions, wireDeltas) => ({ type: 'op:gc-exports', exportPositions, wireDeltas });
const gcA = (answerPositions) => ({ type: 'op:gc-answers', answerPositions });
const abort = (reason) => ({ type: 'op:abort', reason });
const get = (receiver, fieldName, newAnswerPos) => ({ type: 'op:get', receiver: td(receiver), fieldName, newAnswerPos });
const flush = (to, confirm) => ({ type: 'op:flush', to: td(to), confirm: td(confirm) });
const nest = (n, x) => { for (let i = 0; i < n; i++) x = [x]; return x; };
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
const START_C = buildStartSession(kp(SEED_X).privateKey, LOC_X);
const GIVE = descToSyrup({ type: 'desc:handoff-give', receiverKey: kp(SEED_P).publicKey, exporterLocation: LOC_X,
  session: hex('11'.repeat(32)), gifterSide: hex('22'.repeat(32)), giftId: bytes('gift') });
const throwsCode = (f, code) => { try { f(); return false; } catch (e) { return e instanceof SessionError && e.code === code; } };
```

The public identifiers of the three keys order as `kp(SEED_X)` <
`kp(SEED_P)` < `kp(SEED_S)` by `comparePublicIds` (the crossed-hellos rows
of script CH rest on it).

Harness: `run()` runs queued turns first in, first out, by index, including
the turns they enqueue (SES-TURN-1); `rec(label)` is a settlement callback that
records what it is called with; the fixtures are the objects `fetch` finds
by the ASCII text of the swiss number (`builder`, `pair`, `greeter`,
`echo-gc` and the car factory are the conformance suite's objects). `T` is
a second session of the same vat, with the same key pair and location as
`S`.

```js
let OUT = [];      // operations passed to an `output` since the step began; T's wrapped by t()
let TURNS = [];    // turns passed to `enqueue`, not yet run
let ENDS = [];     // reasons passed to `onEnd`, T's prefixed with 'T:'
let SETTLED = [];  // [label, settlement] pairs recorded by `rec(label)` callbacks
let HOOKS = [];    // [hook name, ...its arguments] for each call of a hook a row installs
let V, S, T;       // the vat under test and two of its sessions
const FIX = new Map();
const run = () => { for (let i = 0; i < TURNS.length; i++) TURNS[i](); TURNS = []; };
const rx = (op) => S.receive(op);
const rxT = (op) => T.receive(op);
const rec = (label) => (s) => { SETTLED.push([label, s]); };
const fetch = (swiss) => FIX.get(new TextDecoder().decode(swiss));
function setup(extra = {}, vatExtra = {}) {
  TURNS = []; ENDS = []; SETTLED = []; HOOKS = []; FIX.clear();
  V = createVat({ enqueue: (turn) => { TURNS.push(turn); }, ...vatExtra });
  S = V.openSession({
    keyPair: kp(SEED_S), location: LOC_S, fetch,
    output: (op) => { OUT.push(op); },
    onEnd: (reason) => { ENDS.push(reason); },
    ...extra,
  });
  const factory = V.makeObject((args) => {
    const s = args[0];
    if (Array.isArray(s) && s.length === 2 && typeof s[0] === 'symbol' && typeof s[1] === 'symbol') {
      const text = `Vroom! I am a ${Symbol.keyFor(s[0])} ${Symbol.keyFor(s[1])} car!`;
      return V.makeObject(() => text);
    }
    throw new Error('bad car');
  });
  FIX.set('echo', V.makeObject((args) => args));
  FIX.set('echo-gc', V.makeObject((args) => { for (const a of args) if (a instanceof Ref) V.release(a); return args; }));
  FIX.set('greeter', V.makeObject((args) => {
    const q = V.send(args[0], ['Hello'], { answer: true });
    V.release(q); V.release(args[0]);
    return true;
  }));
  FIX.set('builder', V.makeObject(() => factory));
  FIX.set('pair', V.makeObject(() => { const p = V.makePromise(); return [p.promise, p.resolver]; }));
  FIX.set('first', V.makeObject((args) => args[0]));
  FIX.set('boom', V.makeObject(() => { throw new Error('boom'); }));
}
function open2(extra = {}) {
  T = V.openSession({
    keyPair: kp(SEED_S), location: LOC_S, fetch,
    output: (op) => { OUT.push(t(op)); },
    onEnd: (reason) => { ENDS.push('T:' + reason); },
    ...extra,
  });
}
```

How they were checked: every row was run on Node v22.23.5 against a
transcription of this node's requirements over the dependency units, after
being extracted back out of this file by a script (the two blocks above
included). The Session ID in H2 was recomputed in Python from RFC 8032 and
the conformance suite's `CapTPPublicKey` encoding, and the order of the
three public identifiers with the crypto unit. Served over TCP with a
handoff layer written against this Contract alone, opening accepted
sessions with `accepted: true`, the transcription passed every test of the
pinned conformance suite.

### H: Handshake

| # | step | output | then | IDs |
|---|---|---|---|---|
| H1 | `setup()` | `[START_S]` | `S.state === 'handshaking' && S.sessionId === undefined` | SES-API-1, SES-API-2, SES-HS-1 |
| H2 | `rx(START_P)` | `[]` | `S.state === 'established' && toHex(S.sessionId) === '6b4945ae97aafaf9b819bb8332aef3c33095d804e4e0909146af376728df14ab' && samePeer(S.peerLocation, LOC_P)` | SES-HS-3 |
| H3 | `rx(START_P)` | `[abort('UNEXPECTED_START')]` | `S.state === 'ended' && ENDS.join() === 'UNEXPECTED_START'` | SES-HS-5, SES-ERR-2 |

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
| HB9 | `setup()` | `[START_S]` | `throwsCode(() => S.bootstrap(), 'NOT_ESTABLISHED') && new SessionError('ENDED', 'm').name === 'SessionError' && V.sessions.length === 1 && V.sessions[0] === S` | SES-API-3, SES-API-5, SES-API-8 |
| HB10 | `setup({ onEstablished: () => { ENDS.push('up:' + S.state); } }); rx(START_P)` | `[START_S]` | `ENDS.join() === 'up:established'` | SES-HS-3 |
| HB11 | `setup({ fetch: () => { throw new Error('f'); } }); rx(START_P); rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(1))); run()` | `[START_S, deliver(E(1), [sym('break'), err('f')], false, false), gcE([1], [1])]` | - | SES-BOOT-1, SES-OBJ-2 |
| HB12 | `setup({ fetch: () => { throw 'f'; } }); rx(START_P); rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(1))); run()` | `[START_S, deliver(E(1), [sym('break'), err('handler failed')], false, false), gcE([1], [1])]` | - | SES-BOOT-1, SES-OBJ-2 |
| HB13 | `setup({ fetch: () => { throw new Error('a\uD800'); } }); rx(START_P); rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(1))); run()` | `[START_S, deliver(E(1), [sym('break'), err('handler failed')], false, false), gcE([1], [1])]` | - | SES-OBJ-2 |

### B: Bootstrap, delivery, the bootstrap seam and handoff descriptors

| # | step | output | then | IDs |
|---|---|---|---|---|
| B1 | `setup(); rx(START_P)` | `[START_S]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| B3 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(0)))` | `[]` | `TURNS.length === 1` | SES-DLV-1, SES-BOOT-1, SES-TURN-1 |
| B4 | `run()` | `[deliver(E(0), [sym('fulfill'), IO(1)], false, false)]` | - | SES-BOOT-1, SES-NOT-1, SES-EXP-1, SES-GC-4, SES-TURN-1, SES-OUT-1 |
| B5 | `rx(deliver(E(1), ['foo', 1n, false, bytes('bar'), ['baz']], false, IO(1))); run()` | `[deliver(E(1), [sym('fulfill'), ['foo', 1n, false, bytes('bar'), ['baz']]], false, false), gcE([1], [1])]` | - | SES-OBJ-1, SES-NOT-1, SES-GC-2, SES-GC-3 |
| B6 | `rx(deliver(E(0), [sym('fetch'), bytes('nope')], 5, false)); run(); rx(listen(A(5), IO(2)))` | `[deliver(E(2), [sym('break'), err('unknown swiss number')], false, false), gcE([2], [1])]` | - | SES-BOOT-1, SES-LSN-1, SES-OUT-2 |
| B7 | `rx(deliver(E(0), [sym('fetch')], false, IO(3))); run()` | `[deliver(E(3), [sym('break'), err('bad fetch arguments')], false, false), gcE([3], [1])]` | - | SES-BOOT-1 |
| B8 | `rx(deliver(E(0), [sym('withdraw-gift')], false, IO(4))); run()` | `[deliver(E(4), [sym('break'), err('unknown bootstrap method')], false, false), gcE([4], [1])]` | - | SES-BOOT-2 |
| B9 | `rx(deliver(E(0), [sym('fetch'), bytes('boom')], 6, false)); rx(deliver(A(6), [], false, IO(5))); run()` | `[deliver(E(5), [sym('break'), err('boom')], false, false), gcE([5], [1])]` | - | SES-OBJ-2, SES-PRM-2 |
| B10 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(6))); run()` | `[deliver(E(6), [sym('fulfill'), IO(1)], false, false), gcE([6], [1])]` | - | SES-EXP-1 |
| B11 | `rx(deliver(E(1), ['x'], false, IO(7))); rx(deliver(E(1), ['y'], false, IO(8))); TURNS.reverse(); run()` | `[deliver(E(8), [sym('fulfill'), ['y']], false, false), gcE([8], [1]), deliver(E(7), [sym('fulfill'), ['x']], false, false), gcE([7], [1])]` | - | SES-TURN-1 |
| BS1 | `setup({ bootstrapMethods: (args) => { v.seen = args; return BigInt(args.length); } }); rx(START_P)` | `[START_S]` | - | SES-HS-1 |
| BS2 | `rx(deliver(E(0), [sym('withdraw-gift'), GIVE], false, IO(1))); run()` | `[deliver(E(1), [sym('fulfill'), 2n], false, false), gcE([1], [1])]` | `v.seen[1].type === 'desc:handoff-give' && Object.isFrozen(v.seen)` | SES-BOOT-2, SES-VAL-2, SES-DLV-2 |
| BS3 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, false)); rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(2))); run()` | `[deliver(E(2), [sym('fulfill'), IO(1)], false, false), gcE([2], [1])]` | - | SES-BOOT-1 |
| BS4 | `rx(deliver(E(1), [GIVE, 'x'], false, IO(3))); run()` | `[deliver(E(3), [sym('fulfill'), [GIVE, 'x']], false, false), gcE([3], [1])]` | - | SES-VAL-2, SES-VAL-3 |

### P: Promise pipelining (the conformance suite's car factory), also through a broken answer

| # | step | output | then | IDs |
|---|---|---|---|---|
| P1 | `setup(); rx(START_P)` | `[START_S]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| P3 | `rx(deliver(E(0), [sym('fetch'), bytes('builder')], 0, IO(0)))` | `[]` | - | SES-DLV-1 |
| P4 | `rx(deliver(A(0), [], 1, IO(1)))` | `[]` | - | SES-DLV-1, SES-RTE-1 |
| P5 | `rx(deliver(A(1), [[sym('red'), sym('zoomracer')]], 2, IO(2)))` | `[]` | - | SES-RTE-1 |
| P6 | `rx(deliver(A(2), [], false, IO(3)))` | `[]` | `TURNS.length === 1` | SES-RTE-1 |
| P7 | `run()` | `[deliver(E(0), [sym('fulfill'), IO(1)], false, false), deliver(E(1), [sym('fulfill'), IO(2)], false, false), gcE([1], [1]), deliver(E(2), [sym('fulfill'), IO(3)], false, false), gcE([2], [1]), deliver(E(3), [sym('fulfill'), 'Vroom! I am a red zoomracer car!'], false, false), gcE([3], [1])]` | - | SES-PRM-1, SES-RTE-1, SES-NOT-1, SES-GC-3, SES-DLV-2, SES-OUT-1 |
| PB1 | `setup(); rx(START_P)` | `[START_S]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| PB3 | `rx(deliver(E(0), [sym('fetch'), bytes('builder')], 0, IO(0))); rx(deliver(A(0), [], 1, IO(1))); rx(deliver(A(1), [[1n, 2n, 3n, 4n, 5n]], 2, IO(2))); rx(deliver(A(2), [], false, IO(3)))` | `[]` | - | SES-DLV-1 |
| PB4 | `run()` | `[deliver(E(0), [sym('fulfill'), IO(1)], false, false), deliver(E(1), [sym('fulfill'), IO(2)], false, false), gcE([1], [1]), deliver(E(3), [sym('break'), err('bad car')], false, false), gcE([3], [1]), deliver(E(2), [sym('break'), err('bad car')], false, false), gcE([2], [1])]` | - | SES-OBJ-2, SES-PRM-1, SES-PRM-2 |

### G: Greeter, wire deltas (echo-gc releases every reference it receives), export counts, position 0, answer positions, a depth limit of 2

| # | step | output | then | IDs |
|---|---|---|---|---|
| G1 | `setup(); rx(START_P)` | `[START_S]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| G3 | `rx(deliver(E(0), [sym('fetch'), bytes('greeter')], false, IO(0))); run()` | `[deliver(E(0), [sym('fulfill'), IO(1)], false, false)]` | - | SES-BOOT-1 |
| G4 | `rx(deliver(E(1), [IO(5)], false, false)); run()` | `[deliver(E(5), ['Hello'], 0, IO(2)), gcA([0]), gcE([5], [1])]` | - | SES-SND-2, SES-REL-1, SES-REL-2, SES-GC-1 |
| G5 | `rx(deliver(E(2), [sym('fulfill'), 'Hello'], false, false)); run()` | `[]` | - | SES-RSV-1, SES-SND-3 |
| G6 | `rx(gcE([2], [1]))` | `[]` | - | SES-GC-5 |
| G7 | `rx(deliver(E(2), [], false, false))` | `[abort('UNKNOWN_EXPORT')]` | - | SES-GC-5, SES-ERR-2 |
| GE1 | `setup(); rx(START_P)` | `[START_S]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| GE3 | `rx(deliver(E(0), [sym('fetch'), bytes('echo-gc')], false, IO(0))); run()` | `[deliver(E(0), [sym('fulfill'), IO(1)], false, false)]` | - | SES-BOOT-1 |
| GE4 | `rx(deliver(E(1), [IO(7), IO(7), IO(7), IO(7)], false, false)); run()` | `[gcE([7], [4])]` | - | SES-GC-1, SES-IMP-1, SES-IMP-3 |
| GE5 | `rx(deliver(E(1), [IO(7)], false, false)); rx(deliver(E(1), [IO(7)], false, false)); run()` | `[gcE([7], [2])]` | - | SES-GC-1 |
| GE6 | `rx(deliver(E(1), [IO(7)], false, false)); run(); rx(deliver(E(1), [IO(7)], false, false)); run()` | `[gcE([7], [1]), gcE([7], [1])]` | - | SES-GC-1, SES-GC-2, SES-IMP-2 |
| GE7 | `rx(deliver(E(1), [IO(0), IO(0)], false, false)); run()` | `[gcE([0], [4])]` | - | SES-GC-4, SES-IMP-3, SES-REL-1 |
| GE8 | `rx(deliver(E(1), [IO(7)], false, IO(8))); run()` | `[gcE([7], [1]), deliver(E(8), [sym('break'), err('unpassable value')], false, false), gcE([8], [1])]` | - | SES-EXP-3, SES-NOT-1, SES-GC-3 |
| GX1 | `setup(); rx(START_P)` | `[START_S]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| GX3 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(0))); rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(0))); run()` | `[deliver(E(0), [sym('fulfill'), IO(1)], false, false), deliver(E(0), [sym('fulfill'), IO(1)], false, false)]` | - | SES-EXP-1 |
| GX4 | `rx(gcE([1], [1]))` | `[]` | - | SES-GC-5 |
| GX5 | `rx(deliver(E(1), ['a'], false, IO(2))); run()` | `[deliver(E(2), [sym('fulfill'), ['a']], false, false), gcE([2], [1])]` | - | SES-GC-5 |
| GX6 | `rx(gcE([1], [2]))` | `[abort('GC_DELTA')]` | - | SES-GC-6 |
| BX1 | `setup(); rx(START_P); FIX.set('keep', V.makeObject((args) => { v.b = args[0]; return true; })); rx(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false)); rx(deliver(A(0), [E(0)], false, false)); run()` | `[START_S]` | `v.b.type === 'object' && S.bootstrap().type === 'import-object'` | SES-VAL-2, SES-IMP-1 |
| BX2 | `rx(gcE([0], [1])); V.send(S.bootstrap(), [v.b])` | `[deliver(E(0), [IO(0)], false, false)]` | - | SES-GC-5, SES-EXP-1 |
| BX3 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(1))); run()` | `[deliver(E(1), [sym('fulfill'), IO(1)], false, false), gcE([1], [1])]` | - | SES-EXP-1, SES-DLV-1 |
| BX4 | `v.r = S.bootstrap(); V.release(v.r)` | `[gcE([0], [1])]` | `throwsCode(() => V.send(S.bootstrap(), []), 'RELEASED') && S.bootstrap() === v.r` | SES-REL-1, SES-GC-1, SES-GC-4 |
| BX5 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(0))); run()` | `[deliver(E(0), [sym('fulfill'), IO(1)], false, false), gcE([0], [1])]` | `S.bootstrap() === v.r` | SES-GC-3, SES-GC-4, SES-IMP-2 |
| BX6 | `rx(gcE([0], [1])); rx(deliver(E(0), [], false, false))` | `[abort('UNKNOWN_EXPORT')]` | - | SES-GC-4, SES-GC-5 |
| GA1 | `setup(); rx(START_P)` | `[START_S]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| GA3 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], 3, false)); run(); rx(gcA([3]))` | `[]` | - | SES-GC-7, SES-DLV-3 |
| GA4 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], 3, false)); rx(deliver(E(0), [sym('fetch'), bytes('echo')], 4, false))` | `[]` | - | SES-GC-7, SES-DLV-1 |
| GA5 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], 4, false))` | `[abort('ANSWER_IN_USE')]` | - | SES-ERR-2 |
| DL1 | `setup({}, { maxValueDepth: 2 }); rx(START_P); rx(deliver(E(0), [[1n]], false, false)); run()` | `[START_S]` | `S.state === 'established'` | SES-VAL-1, SES-DLV-1 |
| DL2 | `v.o = V.makeObject((args) => [args]); v.p0 = V.send(v.o, [1n], { answer: true }); v.p = V.send(v.o, [[1n]], { answer: true }); run()` | `[]` | `V.settlement(v.p0).state === 'fulfilled' && isDeepStrictEqual(V.settlement(v.p), { state: 'broken', reason: err('unpassable value') }) && throwsCode(() => V.send(v.o, [[[1n]]]), 'TOO_DEEP') && throwsCode(() => V.resolve(V.makePromise().resolver, [[[]]]), 'TOO_DEEP')` | SES-VAL-4, SES-API-7 |
| DL3 | `rx(deliver(E(0), [[[1n]]], false, false))` | `[abort('INVALID_MESSAGE')]` | - | SES-DLV-1, SES-VAL-1 |

### X: Peer faults (each row a fresh established session: setup(); rx(START_P) first)

| # | step | output | then | IDs |
|---|---|---|---|---|
| X1 | `rx(deliver(E(9), [], false, false))` | `[abort('UNKNOWN_EXPORT')]` | - | SES-ERR-2 |
| X2 | `rx(deliver(A(9), [], false, false))` | `[abort('UNKNOWN_ANSWER')]` | - | SES-ERR-2 |
| X3 | `rx(deliver(E(0), [IO(3), E(9)], false, IO(4)))` | `[abort('UNKNOWN_EXPORT')]` | `throwsCode(() => S.bootstrap(), 'ENDED') && V.sessions.length === 0` | SES-ERR-2, SES-ERR-3, SES-API-3 |
| X4 | `rx(deliver(E(0), [IO(3), IP(3)], false, false))` | `[abort('IMPORT_KIND')]` | - | SES-ERR-2, SES-IMP-1 |
| X5 | `rx(deliver(E(0), [IP(0)], false, false))` | `[abort('IMPORT_KIND')]` | - | SES-ERR-2, SES-IMP-1 |
| X6 | `rx(deliver(E(0), [IO(3)], false, IP(3)))` | `[abort('IMPORT_KIND')]` | - | SES-ERR-2 |
| X7 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(3))); rx(deliver(E(0), [IP(3)], false, false))` | `[abort('IMPORT_KIND')]` | - | SES-ERR-2, SES-IMP-1 |
| X8 | `rx(deliver(E(0), [record(sym('desc:export'), [-1n])], false, false))` | `[abort('INVALID_MESSAGE')]` | - | SES-ERR-2 |
| X9 | `rx(flush(E(0), IO(1)))` | `[abort('FLUSH_NOT_RESOLVER')]` | - | SES-FL-3 |
| X10 | `rx(gcE([9], [1]))` | `[abort('GC_UNKNOWN_EXPORT')]` | - | SES-GC-6 |
| X11 | `rx(gcA([4]))` | `[abort('GC_UNKNOWN_ANSWER')]` | - | SES-GC-7 |
| X12 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], 3, false)); rx(gcA([3, 3]))` | `[abort('GC_UNKNOWN_ANSWER')]` | - | SES-GC-7 |
| X13 | `rx(get(E(0), 'x', 1)); rx(listen(A(1), IO(2)))` | `[deliver(E(2), [sym('break'), err('unsupported operation')], false, false), gcE([2], [1])]` | - | SES-ERR-4 |
| X14 | `rx(listen(E(0), IP(0)))` | `[abort('IMPORT_KIND')]` | - | SES-ERR-2 |
| X15 | `rx(deliver(E(0), [nest(999, 1n)], false, false)); run()` | `[]` | `S.state === 'established'` | SES-DLV-1, SES-VAL-1 |
| X16 | `rx(deliver(E(0), [nest(100000, 1n)], false, false))` | `[abort('INVALID_MESSAGE')]` | - | SES-DLV-1, SES-NQ-2 |
| X17 | `rx(deliver(E(0), [nest(1000, 1n)], false, false))` | `[abort('INVALID_MESSAGE')]` | - | SES-DLV-1, SES-VAL-1 |
| X18 | `rx(flush(E(9), IO(1)))` | `[abort('UNKNOWN_EXPORT')]` | - | SES-FL-3 |
| X19 | `rx(deliver(E(0), [sym('fetch'), bytes('pair')], false, IO(0))); run(); rx(flush(E(1), IO(3)))` | `[deliver(E(0), [sym('fulfill'), IO(1)], false, false), abort('FLUSH_NOT_RESOLVER')]` | - | SES-FL-3 |
| X20 | `rx(deliver(E(0), [sym('fetch'), bytes('pair')], 0, false)); rx(deliver(A(0), [], false, IO(0))); run(); rx(flush(E(2), IP(0)))` | `[deliver(E(0), [sym('fulfill'), [IP(1), IO(2)]], false, false), abort('IMPORT_KIND')]` | - | SES-FL-3, SES-IMP-1 |
| X21 | `setup({ flush: true }); rx(START_P); rx(deliver(E(0), [sym('fetch'), bytes('first')], 0, false)); rx(deliver(A(0), [IO(5)], 1, IO(6))); run(); rx(deliver(E(1), [sym('fulfill'), 'x'], false, false))` | `[START_S, flush(E(6), IO(1)), gcE([6], [1]), abort('BAD_FLUSH_RESPONSE')]` | - | SES-FL-5 |
| X22 | `rx(gcE([0], [2]))` | `[abort('GC_DELTA')]` | - | SES-GC-4, SES-GC-6 |

### L: op:listen, resolver objects, a listener deferred through a local promise, a promise cycle

| # | step | output | then | IDs |
|---|---|---|---|---|
| L1 | `setup(); rx(START_P)` | `[START_S]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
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
| L13 | `rx(deliver(E(1), [], false, IO(11))); run()` | `[deliver(E(11), [sym('fulfill'), [IP(6), IO(7)]], false, false), gcE([11], [1])]` | - | SES-EXP-1 |
| L14 | `rx(listen(E(6), IO(12))); rx(deliver(E(7), [sym('fulfill'), 'v'], false, IO(13))); run()` | `[deliver(E(12), [sym('fulfill'), 'v'], false, false), gcE([12], [1]), deliver(E(13), [sym('fulfill'), VOID], false, false), gcE([13], [1])]` | - | SES-RSV-1 |
| LD1 | `setup(); rx(START_P)` | `[START_S]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| LD3 | `rx(deliver(E(0), [sym('fetch'), bytes('pair')], 0, false)); rx(deliver(A(0), [], false, IO(1))); rx(deliver(A(0), [], false, IO(2))); run()` | `[deliver(E(1), [sym('fulfill'), [IP(1), IO(2)]], false, false), gcE([1], [1]), deliver(E(2), [sym('fulfill'), [IP(3), IO(4)]], false, false), gcE([2], [1])]` | - | SES-EXP-1 |
| LD4 | `rx(listen(E(1), IO(5))); rx(deliver(E(2), [sym('fulfill'), E(3)], false, false)); run()` | `[]` | - | SES-NOT-1 |
| LD5 | `rx(deliver(E(4), [sym('fulfill'), 'x'], false, false)); run()` | `[deliver(E(5), [sym('fulfill'), 'x'], false, false), gcE([5], [1])]` | - | SES-NOT-1 |
| LD6 | `rx(deliver(E(2), [sym('fulfill'), E(1)], false, IO(6))); run(); rx(listen(E(1), IO(7)))` | `[deliver(E(6), [sym('fulfill'), VOID], false, false), gcE([6], [1]), deliver(E(7), [sym('fulfill'), 'x'], false, false), gcE([7], [1])]` | - | SES-RSV-1 |
| C1 | `setup(); rx(START_P)` | `[START_S]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| C3 | `rx(deliver(E(0), [sym('fetch'), bytes('pair')], 0, false)); rx(deliver(A(0), [], false, IO(1))); run()` | `[deliver(E(1), [sym('fulfill'), [IP(1), IO(2)]], false, false), gcE([1], [1])]` | - | SES-EXP-1 |
| C4 | `rx(deliver(E(2), [sym('fulfill'), E(1)], false, false)); run(); rx(listen(E(1), IO(3)))` | `[deliver(E(3), [sym('break'), err('promise cycle')], false, false), gcE([3], [1])]` | - | SES-PRM-3 |

### F: Messages forwarded to the peer when an answer resolves to its object

| # | step | output | then | IDs |
|---|---|---|---|---|
| F1 | `setup(); rx(START_P)` | `[START_S]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| F3 | `rx(deliver(E(0), [sym('fetch'), bytes('first')], 0, false)); rx(deliver(A(0), [IO(8)], 1, IO(9))); rx(deliver(A(1), [sym('m1')], false, false)); rx(deliver(A(1), [sym('m2')], 2, false)); rx(listen(A(1), IO(10)))` | `[]` | - | SES-RTE-1 |
| F4 | `run()` | `[deliver(E(8), [sym('m1')], false, false), deliver(E(8), [sym('m2')], 0, IO(1)), deliver(E(9), [sym('fulfill'), E(8)], false, false), gcE([9], [1]), deliver(E(10), [sym('fulfill'), E(8)], false, false), gcE([10], [1])]` | - | SES-PRM-1, SES-RTE-1, SES-RTE-2, SES-NOT-1 |
| F5 | `rx(listen(A(2), IO(11)))` | `[deliver(E(11), [sym('fulfill'), A(0)], false, false), gcE([11], [1])]` | - | SES-NOT-1, SES-RTE-2 |

### S: Sending from the application, listening on a remote promise

| # | step | output | then | IDs |
|---|---|---|---|---|
| S1 | `setup(); rx(START_P)` | `[START_S]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| S3 | `v.q = V.send(S.bootstrap(), [sym('fetch'), bytes('car')], { answer: true })` | `[deliver(E(0), [sym('fetch'), bytes('car')], 0, IO(1))]` | `v.q.type === 'question'` | SES-SND-1, SES-SND-2 |
| S4 | `V.whenSettled(v.q, rec('q')); V.whenSettled(v.q, rec('q2'))` | `[]` | `TURNS.length === 0` | SES-SET-1 |
| S5 | `rx(deliver(E(1), [sym('fulfill'), IO(4)], false, false)); run()` | `[]` | `SETTLED.length === 2 && SETTLED[0][0] === 'q' && SETTLED[0][1].state === 'fulfilled' && SETTLED[0][1].value.type === 'import-object' && SETTLED[1][1].value === SETTLED[0][1].value` | SES-RSV-1, SES-SET-1, SES-IMP-2, SES-SND-3 |
| S6 | `V.send(v.q, [sym('hi')])` | `[deliver(E(4), [sym('hi')], false, false)]` | - | SES-SND-1, SES-RTE-1, SES-PRM-4 |
| S7 | `v.q2 = V.send(v.q, [v.q, S.bootstrap()], { answer: true })` | `[deliver(E(4), [A(0), E(0)], 1, IO(2))]` | `V.settlement(v.q2).state === 'pending'` | SES-SND-2, SES-EXP-2, SES-VAL-1 |
| S8 | `V.release(v.q); V.release(v.q)` | `[gcA([0])]` | `throwsCode(() => V.send(v.q, []), 'RELEASED')` | SES-REL-2, SES-API-7 |
| S9 | `V.release(SETTLED[0][1].value); V.release(S.bootstrap())` | `[gcE([4], [1]), gcE([0], [1])]` | - | SES-REL-1, SES-GC-4 |
| S10 | `v.o = V.makeObject((args) => args[0]); v.p = V.send(v.o, [7n], { answer: true })` | `[]` | `TURNS.length === 1 && v.p.type === 'promise' && v.o.type === 'object' && Object.isFrozen(V.makePromise())` | SES-SND-1, SES-API-6 |
| S11 | `run()` | `[]` | `V.settlement(v.p).state === 'fulfilled' && V.settlement(v.p).value === 7n` | SES-OBJ-1, SES-SET-2 |
| S12 | `v.p3 = V.send(v.p, [], { answer: true })` | `[]` | `V.settlement(v.p3).state === 'broken' && isDeepStrictEqual(V.settlement(v.p3).reason, err('not a reference'))` | SES-RTE-1 |
| S13 | `v.W = createVat({ enqueue: () => {} })` | `[]` | `throwsCode(() => V.send(v.W.makeObject(() => 1n), []), 'FOREIGN_REF') && throwsCode(() => V.send(v.o, [v.W.makeObject(() => 1n)]), 'FOREIGN_REF') && throwsCode(() => V.release(v.W.makeObject(() => 1n)), 'FOREIGN_REF')` | SES-API-4, SES-API-7 |
| S14 | `v.o2 = V.makeObject(() => v.W.makeObject(() => 1n)); v.p4 = V.send(v.o2, [], { answer: true }); run()` | `[]` | `isDeepStrictEqual(V.settlement(v.p4), { state: 'broken', reason: err('unpassable value') })` | SES-VAL-4, SES-OBJ-1 |
| S15 | `V.send(v.o, [nest(999, 1n)]); run()` | `[]` | `throwsCode(() => V.send(v.o, [nest(1000, 1n)]), 'TOO_DEEP') && throwsCode(() => V.send(v.o, [nest(100000, 1n)]), 'TOO_DEEP')` | SES-VAL-1, SES-API-7, SES-NQ-2 |
| SL1 | `setup(); rx(START_P)` | `[START_S]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| SL3 | `v.q = V.send(S.bootstrap(), [sym('fetch'), bytes('p')], { answer: true }); rx(deliver(E(1), [sym('fulfill'), IP(6)], false, false)); run()` | `[deliver(E(0), [sym('fetch'), bytes('p')], 0, IO(1))]` | `V.settlement(v.q).state === 'pending'` | SES-SND-2 |
| SL4 | `V.whenSettled(v.q, rec('q')); V.whenSettled(v.q, rec('q2'))` | `[listen(E(6), IO(2))]` | - | SES-SET-1 |
| SL5 | `rx(deliver(E(2), [sym('fulfill'), 'done'], false, false)); run()` | `[]` | `SETTLED.map((x) => x[0] + ':' + x[1].value).join() === 'q:done,q2:done'` | SES-RSV-1, SES-SET-1 |

### Z: Ending

| # | step | output | then | IDs |
|---|---|---|---|---|
| Z1 | `setup(); rx(START_P)` | `[START_S]` | `S.state === 'established'` | SES-HS-1, SES-HS-3 |
| Z3 | `v.q = V.send(S.bootstrap(), [sym('x')], { answer: true }); V.whenSettled(v.q, rec('q'))` | `[deliver(E(0), [sym('x')], 0, IO(1))]` | - | SES-SND-2 |
| Z4 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(3))); rx(abort('bye'))` | `[]` | `S.state === 'ended' && ENDS.join() === 'bye' && TURNS.length === 2` | SES-END-1, SES-END-3 |
| Z5 | `run()` | `[]` | `SETTLED.length === 1 && isDeepStrictEqual(SETTLED[0][1], { state: 'broken', reason: err('bye') })` | SES-END-3, SES-END-4, SES-TURN-2 |
| Z6 | `rx(START_P); S.abort('again'); S.disconnected(); V.release(v.q)` | `[]` | `throwsCode(() => S.bootstrap(), 'ENDED') && ENDS.length === 1` | SES-END-5 |

### ZA: Ending from this side (each row a fresh established session)

| # | step | output | then | IDs |
|---|---|---|---|---|
| ZA1 | `S.abort('done')` | `[abort('done')]` | `S.state === 'ended' && S.endReason === 'done'` | SES-END-2 |
| ZA2 | `v.q = V.send(S.bootstrap(), [], { answer: true }); S.disconnected()` | `[deliver(E(0), [], 0, IO(1))]` | `S.endReason === 'disconnected' && isDeepStrictEqual(V.settlement(v.q), { state: 'broken', reason: err('disconnected') })` | SES-END-1, SES-END-3 |
| ZA3 | `v.b = S.bootstrap(); S.abort('x'); v.a = V.send(v.b, [], { answer: true })` | `[abort('x')]` | `isDeepStrictEqual(V.settlement(v.a), { state: 'broken', reason: err('x') }) && V.send(v.b, []) === undefined` | SES-API-3, SES-RTE-1 |
| ZA4 | `S.abort('x'); v.o = V.makeObject(() => 5n); v.p = V.send(v.o, [], { answer: true }); run()` | `[abort('x')]` | `V.settlement(v.p).value === 5n` | SES-TURN-2 |
| ZA5 | `FIX.set('mark', V.makeObject(() => { v.m = 1; return 1n; })); rx(deliver(E(0), [sym('fetch'), bytes('mark')], false, IO(1))); run(); rx(deliver(E(1), [], false, false)); S.abort('x'); run()` | `[deliver(E(1), [sym('fulfill'), IO(1)], false, false), gcE([1], [1]), abort('x')]` | `v.m === undefined && TURNS.length === 0` | SES-TURN-2 |
| ZA6 | `setup({ onEnd: () => { ENDS.push(S.endReason + ':' + V.sessions.length); } }); rx(START_P); open2({ onEnd: () => { ENDS.push(T.endReason + ':' + V.sessions.length); } }); rxT(START_C); S.abort('x'); T.disconnected()` | `[START_S, t(START_S), abort('x')]` | `ENDS.join() === 'x:1,disconnected:0'` | SES-END-1, SES-API-8 |
| ZA7 | `setup({ bootstrapMethods: () => { v.m = 1; return 1n; } }); rx(START_P); rx(deliver(E(0), [sym('x')], false, false)); S.abort('x'); run()` | `[START_S, abort('x')]` | `v.m === undefined && TURNS.length === 0` | SES-TURN-2, SES-BOOT-2 |

### M: One local object exported on two sessions; a promise exported to one peer, fulfilled with an import from another; the hooks, declining and answering

| # | step | output | then | IDs |
|---|---|---|---|---|
| M1 | `setup(); rx(START_P); open2(); rxT(START_C)` | `[START_S, t(START_S)]` | `T.state === 'established' && V.sessions.length === 2 && V.sessions[1] === T && samePeer(T.peerLocation, LOC_X)` | SES-API-1, SES-API-8 |
| M2 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(0))); rxT(deliver(E(0), [sym('fetch'), bytes('echo')], false, IO(0))); run()` | `[deliver(E(0), [sym('fulfill'), IO(1)], false, false), t(deliver(E(0), [sym('fulfill'), IO(1)], false, false))]` | - | SES-EXP-1, SES-OUT-1 |
| M3 | `rxT(gcE([1], [1])); rx(deliver(E(1), ['a'], false, IO(2))); run()` | `[deliver(E(2), [sym('fulfill'), ['a']], false, false), gcE([2], [1])]` | - | SES-EXP-1, SES-GC-5 |
| M4 | `rxT(deliver(E(1), [], false, false))` | `[t(abort('UNKNOWN_EXPORT'))]` | `T.state === 'ended' && S.state === 'established' && V.sessions.length === 1 && ENDS.join() === 'T:UNKNOWN_EXPORT'` | SES-GC-5, SES-END-3, SES-API-8 |
| M5 | `rx(deliver(E(1), ['b'], false, IO(3))); run()` | `[deliver(E(3), [sym('fulfill'), ['b']], false, false), gcE([3], [1])]` | - | SES-END-3 |
| M6 | `open2(); rxT(START_C); FIX.set('keep', V.makeObject((args) => { v.b = args[0]; return true; })); rx(deliver(E(0), [sym('fetch'), bytes('keep')], 5, false)); rx(deliver(A(5), [E(0)], false, false)); run(); V.send(T.bootstrap(), [v.b])` | `[t(START_S), t(deliver(E(0), [IO(1)], false, false))]` | `v.b.type === 'object' && V.sessions.length === 2` | SES-VAL-2, SES-EXP-1, SES-HS-6 |
| FW1 | `setup(); rx(START_P); open2(); rxT(START_C); v.p = V.makePromise(); FIX.set('p', v.p.promise); FIX.set('res', V.makeObject((args) => { V.resolve(v.p.resolver, args[0]); return VOID; }))` | `[START_S, t(START_S)]` | - | SES-API-1 |
| FW2 | `rx(deliver(E(0), [sym('fetch'), bytes('p')], 0, false)); rx(deliver(A(0), [sym('m1')], false, false)); rx(deliver(A(0), [sym('m2')], 1, false)); rx(listen(A(0), IO(1))); run()` | `[]` | `V.settlement(v.p.promise).state === 'pending'` | SES-RTE-1, SES-PRM-1 |
| FW3 | `rxT(deliver(E(0), [sym('fetch'), bytes('res')], 0, false)); rxT(deliver(A(0), [IO(5)], false, false)); run()` | `[t(deliver(E(5), [sym('m1')], false, false)), t(deliver(E(5), [sym('m2')], 0, IO(1))), deliver(E(1), [sym('break'), err('unpassable value')], false, false), gcE([1], [1])]` | - | SES-RTE-1, SES-RTE-2, SES-RTE-3, SES-PRM-1, SES-NOT-1, SES-EXP-3, SES-HOOK-1 |
| FW4 | `rx(deliver(A(0), [sym('m3')], false, false)); rx(deliver(A(1), [sym('m4')], false, false))` | `[t(deliver(E(5), [sym('m3')], false, false)), t(deliver(A(0), [sym('m4')], false, false))]` | - | SES-RTE-1, SES-RTE-3, SES-EXP-2 |
| FW5 | `rx(listen(A(1), IO(2)))` | `[deliver(E(2), [sym('break'), err('unpassable value')], false, false), gcE([2], [1])]` | - | SES-NOT-1, SES-EXP-3 |
| FW6 | `rxT(abort('bye')); rx(deliver(A(0), [sym('m5')], false, IO(3))); run()` | `[deliver(E(3), [sym('break'), err('bye')], false, false), gcE([3], [1])]` | `S.state === 'established' && T.state === 'ended' && ENDS.join() === 'T:bye'` | SES-RTE-1, SES-END-3 |
| HK1 | `setup({}, { exportHook: (ref, from, to) => { HOOKS.push(['export', ref, from, to]); return v.out ? v.out(ref, from) : undefined; }, importHook: (desc, session) => { HOOKS.push(['import', desc, session]); return v.in; } }); rx(START_P); open2(); rxT(START_C)` | `[START_S, t(START_S)]` | - | SES-API-1 |
| HK2 | `rx(deliver(E(0), [sym('fetch'), bytes('echo')], 0, false)); rx(deliver(A(0), [GIVE, 'x'], false, IO(1))); run()` | `[deliver(E(1), [sym('fulfill'), [GIVE, 'x']], false, false), gcE([1], [1])]` | `HOOKS.length === 1 && HOOKS[0][0] === 'import' && HOOKS[0][1].type === 'desc:handoff-give' && HOOKS[0][2] === S` | SES-HOOK-2, SES-VAL-2 |
| HK3 | `v.pp = V.makePromise(); v.in = v.pp.promise; rx(deliver(A(0), [GIVE], false, IO(2))); run()` | `[deliver(E(2), [sym('fulfill'), [IP(1)]], false, false), gcE([2], [1])]` | `HOOKS.length === 2` | SES-HOOK-2, SES-EXP-1 |
| HK4 | `FIX.set('keep', V.makeObject((args) => { v.r = args[0]; return true; })); rxT(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false)); rxT(deliver(A(0), [IO(5)], false, false)); run()` | `[]` | `v.r.type === 'import-object' && HOOKS.length === 2` | SES-API-4 |
| HK5 | `v.a = V.send(S.bootstrap(), [sym('hi'), v.r], { answer: true })` | `[]` | `isDeepStrictEqual(V.settlement(v.a), { state: 'broken', reason: err('unpassable value') }) && HOOKS.length === 3 && HOOKS[2][1] === v.r && HOOKS[2][2] === T && HOOKS[2][3] === S` | SES-SND-2, SES-HOOK-1 |
| HK6 | `v.out = (ref, from) => { V.send(from.bootstrap(), [sym('deposit-gift'), bytes('gift'), ref]); return td(GIVE); }; v.a = V.send(S.bootstrap(), [sym('hi'), v.r], { answer: true })` | `[t(deliver(E(0), [sym('deposit-gift'), bytes('gift'), E(5)], false, false)), deliver(E(0), [sym('hi'), GIVE], 0, IO(2))]` | `v.a.type === 'question' && HOOKS.length === 4` | SES-HOOK-1, SES-HOOK-3, SES-SND-2, SES-VAL-3 |
| HK7 | `rx(listen(E(1), IO(3))); V.resolve(v.pp.resolver, v.r)` | `[t(deliver(E(0), [sym('deposit-gift'), bytes('gift'), E(5)], false, false)), deliver(E(3), [sym('fulfill'), GIVE], false, false), gcE([3], [1])]` | `HOOKS.length === 5` | SES-HOOK-1, SES-NOT-1 |
| HK8 | `rxT(abort('bye')); rx(listen(E(1), IO(4)))` | `[deliver(E(4), [sym('break'), err('unpassable value')], false, false), gcE([4], [1])]` | `HOOKS.length === 5` | SES-HOOK-1, SES-EXP-3 |

### FS: Shortening toward the Holder's own object (flush on S)

| # | step | output | then | IDs |
|---|---|---|---|---|
| FS1 | `setup({ flush: true }); rx(START_P)` | `[START_S]` | - | SES-HS-3 |
| FS2 | `rx(deliver(E(0), [sym('fetch'), bytes('first')], 0, false)); rx(deliver(A(0), [IO(5)], 1, IO(6))); run()` | `[flush(E(6), IO(1)), gcE([6], [1])]` | - | SES-NOT-1, SES-FL-1, SES-GC-3 |
| FS3 | `rx(deliver(A(1), [sym('m1')], false, false))` | `[deliver(E(5), [sym('m1')], false, false)]` | - | SES-FL-2 |
| FS4 | `rx(listen(A(1), IO(7)))` | `[flush(E(7), IO(2)), gcE([7], [1])]` | - | SES-LSN-1, SES-FL-1 |
| FS5 | `rx(deliver(E(1), [sym('fulfill'), IO(8)], false, IO(9))); run()` | `[deliver(E(8), [sym('fulfill'), E(5)], false, false), gcE([8], [1]), deliver(E(9), [sym('fulfill'), VOID], false, false), gcE([9], [1])]` | - | SES-FL-5, SES-IMP-3 |
| FS6 | `rx(deliver(A(1), [sym('m2')], false, false))` | `[deliver(E(5), [sym('m2')], false, false)]` | - | SES-FL-2 |
| FS7 | `rx(deliver(E(1), [sym('fulfill'), IO(10)], false, false))` | `[abort('FLUSH_ANSWERED')]` | - | SES-FL-5, SES-ERR-2 |

### FO: Shortening toward an object of another session (flush on S, a hook that hands off)

| # | step | output | then | IDs |
|---|---|---|---|---|
| FO1 | `setup({ flush: true }, { exportHook: (ref, from, to) => { HOOKS.push(['export', ref, from, to]); V.send(from.bootstrap(), [sym('deposit-gift'), bytes('gift'), ref]); return td(GIVE); } }); rx(START_P); open2(); rxT(START_C); v.p = V.makePromise(); FIX.set('p', v.p.promise); FIX.set('res', V.makeObject((args) => { V.resolve(v.p.resolver, args[0]); return VOID; }))` | `[START_S, t(START_S)]` | - | SES-API-1 |
| FO2 | `rx(deliver(E(0), [sym('fetch'), bytes('p')], 0, false)); rx(listen(A(0), IO(1))); rxT(deliver(E(0), [sym('fetch'), bytes('res')], 0, false)); rxT(deliver(A(0), [IO(5)], false, false)); run()` | `[flush(E(1), IO(1)), gcE([1], [1])]` | `HOOKS.length === 0` | SES-FL-1, SES-NOT-1 |
| FO3 | `rx(deliver(A(0), [sym('m1')], false, false))` | `[t(deliver(E(5), [sym('m1')], false, false))]` | - | SES-FL-2, SES-RTE-2 |
| FO4 | `rx(deliver(E(1), [sym('fulfill'), IO(2)], false, false)); run()` | `[t(deliver(E(0), [sym('deposit-gift'), bytes('gift'), E(5)], false, false)), deliver(E(2), [sym('fulfill'), GIVE], false, false), gcE([2], [1])]` | `HOOKS.length === 1 && HOOKS[0][1].type === 'import-object' && HOOKS[0][2] === T && HOOKS[0][3] === S` | SES-FL-5, SES-HOOK-1, SES-HOOK-3 |

### FH: Answering a flush (the Holder)

| # | step | output | then | IDs |
|---|---|---|---|---|
| FH1 | `setup(); rx(START_P); v.q = V.send(S.bootstrap(), [sym('a')], { answer: true }); V.send(v.q, [sym('m1')])` | `[START_S, deliver(E(0), [sym('a')], 0, IO(1)), deliver(A(0), [sym('m1')], false, false)]` | - | SES-SND-2 |
| FH2 | `rx(flush(E(1), IO(3))); V.send(v.q, [sym('m2')])` | `[deliver(A(0), [sym('m2')], false, false)]` | `TURNS.length === 1` | SES-FL-3 |
| FH3 | `run()` | `[deliver(E(3), [sym('fulfill'), IO(2)], false, false), gcE([3], [1])]` | `V.settlement(v.q).state === 'pending'` | SES-FL-3, SES-GC-3 |
| FH4 | `V.send(v.q, [sym('m3')]); v.a = V.send(v.q, [sym('m4')], { answer: true }); V.whenSettled(v.q, rec('q'))` | `[]` | `v.a.type === 'promise'` | SES-FL-4 |
| FH5 | `rx(deliver(E(2), [sym('fulfill'), IO(9)], false, false)); run()` | `[deliver(E(9), [sym('m3')], false, false), deliver(E(9), [sym('m4')], 1, IO(3))]` | `SETTLED.length === 1 && SETTLED[0][1].value.type === 'import-object' && V.settlement(v.q).value === SETTLED[0][1].value` | SES-FL-4, SES-RSV-1, SES-PRM-1 |
| FH6 | `v.q2 = V.send(S.bootstrap(), [sym('b')], { answer: true }); rx(flush(E(4), IO(10))); run(); V.send(v.q2, [sym('m5')]); rx(abort('bye'))` | `[deliver(E(0), [sym('b')], 2, IO(4)), deliver(E(10), [sym('fulfill'), IO(5)], false, false), gcE([10], [1])]` | `isDeepStrictEqual(V.settlement(v.q2), { state: 'broken', reason: err('bye') })` | SES-END-3, SES-FL-3 |

### FC: Concurrent shortening on one vat (S the Holder's session, T the second Shortener's)

| # | step | output | then | IDs |
|---|---|---|---|---|
| FC1 | `setup({ flush: true }); rx(START_P); open2(); rxT(START_C); FIX.set('fwd', V.makeObject(() => V.send(T.bootstrap(), [sym('y1')], { answer: true })))` | `[START_S, t(START_S)]` | - | SES-API-1 |
| FC2 | `rx(deliver(E(0), [sym('fetch'), bytes('fwd')], 0, false)); rx(deliver(A(0), [], 1, IO(1))); run()` | `[t(deliver(E(0), [sym('y1')], 0, IO(1))), flush(E(1), IO(1)), gcE([1], [1])]` | - | SES-FL-1 |
| FC3 | `rx(deliver(A(1), [sym('m1')], false, false))` | `[t(deliver(A(0), [sym('m1')], false, false))]` | - | SES-FL-2 |
| FC4 | `rxT(flush(E(1), IO(7))); run()` | `[t(deliver(E(7), [sym('fulfill'), IO(2)], false, false)), t(gcE([7], [1]))]` | - | SES-FL-3, SES-FL-6 |
| FC5 | `rx(deliver(A(1), [sym('m2')], false, false))` | `[]` | - | SES-FL-4, SES-FL-6 |
| FC6 | `rx(deliver(E(1), [sym('fulfill'), IO(3)], false, false)); run()` | `[deliver(E(3), [sym('fulfill'), IP(2)], false, false), gcE([3], [1])]` | - | SES-FL-5, SES-FL-6 |
| FC7 | `rxT(deliver(E(2), [sym('fulfill'), IO(8)], false, false)); run(); rx(deliver(E(2), [sym('m3')], false, false))` | `[t(deliver(E(8), [sym('m2')], false, false)), t(deliver(E(8), [sym('m3')], false, false))]` | - | SES-FL-4, SES-FL-6 |

### CH: One session per peer (each row a fresh vat)

| # | step | output | then | IDs |
|---|---|---|---|---|
| CH1 | `setup({ expectedPeer: LOC_P }); open2(); rxT(START_X)` | `[START_S, t(START_S), t(abort('CROSSED_HELLOS'))]` | `S.state === 'handshaking' && T.endReason === 'CROSSED_HELLOS' && ENDS.join() === 'T:CROSSED_HELLOS'` | SES-HS-6 |
| CH2 | `setup({ keyPair: kp(SEED_X), expectedPeer: LOC_P }); open2(); rxT(START_P)` | `[buildStartSession(kp(SEED_X).privateKey, LOC_S), t(START_S), abort('CROSSED_HELLOS')]` | `S.endReason === 'CROSSED_HELLOS' && T.state === 'established' && V.sessions.length === 1 && V.sessions[0] === T` | SES-HS-6, SES-HS-3 |
| CH3 | `setup(); rx(START_P); open2(); rxT(START_X)` | `[START_S, t(START_S), t(abort('DUPLICATE_SESSION'))]` | `S.state === 'established' && T.endReason === 'DUPLICATE_SESSION'` | SES-HS-6, SES-ERR-2 |
| CH4 | `setup({ expectedPeer: LOC_P }); open2(); S.abort('x'); rxT(START_X)` | `[START_S, t(START_S), abort('x')]` | `T.state === 'established'` | SES-HS-6 |
| CH5 | `setup(); open2(); rxT(START_X)` | `[START_S, t(START_S)]` | `T.state === 'established' && S.state === 'handshaking'` | SES-HS-6 |
| CH6 | `setup(); rx(START_P); open2({ keyPair: kp(SEED_X), expectedPeer: LOC_P }); v.N = V.openSession({ keyPair: kp(SEED_S), location: LOC_S, output: (op) => { OUT.push({ N: op }); } }); v.N.receive(START_P)` | `[START_S, t(buildStartSession(kp(SEED_X).privateKey, LOC_S)), { N: START_S }, { N: abort('DUPLICATE_SESSION') }]` | `T.state === 'handshaking' && v.N.endReason === 'DUPLICATE_SESSION' && V.sessions.length === 2` | SES-HS-6 |
| CH7 | `setup(); open2({ accepted: true })` | `[START_S]` | `T.state === 'handshaking'` | SES-API-1, SES-HS-1 |
| CH8 | `setup(); open2({ accepted: true, onEstablished: () => { ENDS.push('up:' + T.state); } }); rxT(START_X)` | `[START_S, t(START_S)]` | `T.state === 'established' && ENDS.join() === 'up:established'` | SES-HS-3 |
| CH9 | `setup(); open2({ accepted: true }); rxT(START_S)` | `[START_S, t(abort('SAME_KEY'))]` | `T.endReason === 'SAME_KEY'` | SES-HS-1, SES-HS-2 |
| CH10 | `setup({ expectedPeer: LOC_P }); open2({ accepted: true }); rxT(START_X)` | `[START_S, t(abort('CROSSED_HELLOS'))]` | `S.state === 'handshaking' && T.endReason === 'CROSSED_HELLOS'` | SES-HS-6 |
| CH11 | `setup({ keyPair: kp(SEED_X), expectedPeer: LOC_P }); open2({ accepted: true }); rxT(START_P)` | `[buildStartSession(kp(SEED_X).privateKey, LOC_S), abort('CROSSED_HELLOS'), t(START_S)]` | `S.endReason === 'CROSSED_HELLOS' && T.state === 'established'` | SES-HS-6, SES-HS-3 |
| CH12 | `setup(); rx(START_P); open2({ accepted: true }); rxT(START_X)` | `[START_S, t(abort('DUPLICATE_SESSION'))]` | - | SES-HS-6 |
| CH13 | `setup({ expectedPeer: LOC_P }); open2({ expectedPeer: LOC_P }); rxT(START_X)` | `[START_S, t(START_S)]` | `T.state === 'established' && S.state === 'handshaking'` | SES-HS-6 |

### GR: A released import received again; settlement callbacks and released Refs

| # | step | output | then | IDs |
|---|---|---|---|---|
| GR1 | `setup(); rx(START_P); FIX.set('drop', V.makeObject((args) => { v.d = args[0]; V.release(args[0]); return true; })); FIX.set('keep', V.makeObject((args) => { v.r = args[0]; return true; }))` | `[START_S]` | - | SES-HS-3 |
| GR2 | `rx(deliver(E(0), [sym('fetch'), bytes('pair')], 0, false)); rx(deliver(A(0), [], false, IO(1))); run()` | `[deliver(E(1), [sym('fulfill'), [IP(1), IO(2)]], false, false), gcE([1], [1])]` | - | SES-EXP-1 |
| GR3 | `rx(listen(E(1), IO(7))); rx(deliver(E(0), [sym('fetch'), bytes('drop')], 1, false)); rx(deliver(A(1), [IO(7)], false, false)); run()` | `[]` | `throwsCode(() => V.settlement(v.d), 'RELEASED')` | SES-REL-1, SES-GC-1 |
| GR4 | `rx(deliver(E(0), [sym('fetch'), bytes('keep')], 2, false)); rx(deliver(A(2), [IO(7)], false, false)); run()` | `[]` | `v.r === v.d && V.settlement(v.r).state === 'fulfilled'` | SES-IMP-2, SES-IMP-3, SES-REL-1 |
| GR5 | `V.release(v.r)` | `[]` | `throwsCode(() => V.send(v.r, []), 'RELEASED')` | SES-REL-1, SES-GC-1 |
| GR6 | `rx(deliver(E(2), [sym('fulfill'), 1n], false, false)); run()` | `[deliver(E(7), [sym('fulfill'), 1n], false, false), gcE([7], [3])]` | - | SES-GC-2, SES-IMP-3 |
| SR1 | `setup(); rx(START_P); FIX.set('keep', V.makeObject((args) => { v.r = args[0]; return true; }))` | `[START_S]` | - | SES-HS-3 |
| SR2 | `rx(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false)); rx(deliver(A(0), [IO(4)], false, false)); run(); V.whenSettled(v.r, rec('r')); V.release(v.r)` | `[gcE([4], [1])]` | `TURNS.length === 1` | SES-SET-1, SES-REL-1 |
| SR3 | `run()` | `[]` | `SETTLED.length === 1 && SETTLED[0][1].state === 'fulfilled' && SETTLED[0][1].value === v.r` | SES-SET-1 |
| SR4 | `v.p = V.makePromise(); rx(deliver(A(0), [IP(6)], false, false)); run(); V.resolve(v.p.resolver, v.r); V.release(v.r); V.whenSettled(v.p.promise, rec('p'))` | `[gcE([6], [1])]` | `TURNS.length === 0 && V.settlement(v.p.promise).state === 'pending'` | SES-SET-1 |
| SR5 | `rx(abort('bye')); run()` | `[]` | `SETTLED.length === 2 && SETTLED[1][0] === 'p' && isDeepStrictEqual(SETTLED[1][1], { state: 'broken', reason: err('bye') })` | SES-END-3, SES-END-4 |

## Decisions

- Values are Syrup values with `Ref` objects for references, objects are
  plain handler functions, and the unit uses no npm package (SES-VAL-1 to
  SES-VAL-3, SES-OBJ-1, SES-API-6; `session-value-layering`).
- Every Ref belongs to one vat, imports and questions also to their
  session; a Ref of another session is written through the export hook and
  a received handoff descriptor is replaced through the import hook, as the
  seams for third-party handoffs (SES-API-4, SES-API-7, SES-VAL-2,
  SES-VAL-3, SES-EXP-3, SES-HOOK-1 to SES-HOOK-3;
  `session-refs-per-session`).
- References are released by an explicit `release`, resolver-only imports
  by the engine after their notification, and a released import received
  again is held again (SES-REL-1, SES-REL-2, SES-IMP-3, SES-GC-1 to
  SES-GC-3; `session-explicit-release`).
- Every received import descriptor, resolvers and position 0 included,
  counts toward the wire-delta, and the bootstrap export and import are
  counted and collected like any other (SES-IMP-1, SES-IMP-3, SES-GC-1,
  SES-GC-4, SES-GC-5, SES-EXP-1; `session-wire-delta-counting`).
- Export positions start at 1 in each session, are allocated at first
  emission and never reused (SES-EXP-1, SES-GC-5; `session-positions`).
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
- Deliveries and settlement callbacks are turns handed to the vat's
  `enqueue` and run by the embedder in that order, and a delivery turn for
  a message received on a session that has ended does nothing
  (SES-TURN-1, SES-TURN-2; `session-turns`).
- Engine-made break reasons are `desc:error` records with fixed texts or
  a thrown Error's message (SES-OUT-2, SES-OBJ-2, SES-BOOT-1, SES-BOOT-2,
  SES-RSV-1, SES-VAL-4, SES-END-3; `session-break-reasons`).
- A message malformed for the session's state aborts it with its code as
  the reason and no other effect (SES-ERR-1 to SES-ERR-3, SES-DLV-1,
  SES-LSN-1, SES-GC-6, SES-GC-7; `session-peer-faults`).
- A session sends its `op:start-session` when opened, or, opened with
  `accepted: true`, once the peer's has passed every check; the peer's is
  refused for a bad signature, this side's own key, a peer other than the
  one dialed, a peer with an established session, and on the losing side
  of crossed hellos (SES-API-1, SES-HS-1 to SES-HS-4, SES-HS-6;
  `session-handshake-checks`, `peer-crossed-dial-requests`).
- A Value nests at most as many containers as the vat's depth limit, an
  option (SES-VAL-1, SES-VAL-4, SES-DLV-1, SES-API-7, SES-NQ-2;
  `session-value-depth`).
- On a session opened with `flush: true` a listener that would be given a
  reference on another path is flushed at once; every `op:flush` received
  is answered in a turn, whose new promise passes its queue on when
  fulfilled; the response passes the end of the Shortener's chain
  (SES-NOT-1, SES-FL-1 to SES-FL-6, SES-END-3; `session-received-flush`,
  `ordering-flush-gating`, `ordering-flush-trigger`,
  `ordering-flush-mechanics`, `ordering-flush-concurrent-shortening`).
- A received `op:get`, `op:index` or `op:untag` creates its answer broken
  (SES-ERR-4; `session-pipelining-ops`).
- The engine follows the pinned draft's shapes through the messages unit
  (`target-pre-september-drafts`) and, on sessions without `flush: true`,
  its promise shortening (`ordering-pinned-draft-no-flush`); positions may
  be 0 (`positions-allow-zero`), and the GC operations are the plural ones
  (`gc-ops-plural-equal-lists`).

## Open questions

None.
