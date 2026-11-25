---
id: messages
kind: behaviour
prefix: MSG
depends: [syrup, locators, crypto]
upstream:
  - ocapn:draft-specifications/CapTP Specification.md
  - ocapn:draft-specifications/Netlayers.md
  - ocapn-test-suite:utils/captp_types.py
  - ocapn-test-suite:netlayers/base.py
---
# CapTP messages: the wire codec for operations, descriptors and stream frames

This unit is the CapTP wire codec and nothing else. It maps between Syrup values
(through the `syrup` contract) and immutable typed TS data for the seven CapTP
operations and the seven descriptors, validating every label, arity, field type
and range. It also provides a depth-bounded traversal that finds the descriptors
embedded in message arguments, helpers that build and verify the two signed
structures (the `op:start-session` location signature and `desc:sig-envelope`),
and the framing used on stream netlayers: one Syrup ByteArray per message, with
an incremental frame decoder. It is pure and stateless apart from the frame
decoder's buffer. It knows nothing about sessions, tables, promises, object
identity or the JS representation of passable application values: message
arguments stay raw `SyrupValue`s, and it never decides whether a message is
allowed, or whether a key is the right one.

## Contract

```ts
import type { SyrupValue, SyrupList, SyrupRecord, DecodeOptions } from '../syrup/index.ts';
import type { PeerLocator } from '../locators/index.ts';
import type { PrivateKey } from '../crypto/index.ts';

// ---------- Constants (MSG-CONST-1) ----------

export declare const MAX_POSITION: 9007199254740991;   // Number.MAX_SAFE_INTEGER
export declare const MAX_GIFT_ID_LENGTH: 1024;
export declare const CAPTP_VERSION: '1.0';
export declare const CRYPTO_VERSION: 'Ed25519_SHA256';

// ---------- Descriptors ----------
// Every integer below is a safe integer `number` (MSG-TYPE-2).

export interface DescImportObject { readonly type: 'desc:import-object'; readonly position: number; }
export interface DescImportPromise { readonly type: 'desc:import-promise'; readonly position: number; }
export interface DescExport { readonly type: 'desc:export'; readonly position: number; }
export interface DescAnswer { readonly type: 'desc:answer'; readonly position: number; }

export interface DescHandoffGive {
  readonly type: 'desc:handoff-give';
  readonly receiverKey: Uint8Array;        // 32 bytes
  readonly exporterLocation: PeerLocator;
  readonly session: Uint8Array;            // 32 bytes
  readonly gifterSide: Uint8Array;         // 32 bytes
  readonly giftId: Uint8Array;             // 0..MAX_GIFT_ID_LENGTH bytes
}

export interface DescHandoffReceive {
  readonly type: 'desc:handoff-receive';
  readonly receivingSession: Uint8Array;   // 32 bytes
  readonly receivingSide: Uint8Array;      // 32 bytes
  readonly handoffCount: number;           // 0..MAX_POSITION
  readonly signedGive: DescSigEnvelope<DescHandoffGive>;
}

export type Signable = DescHandoffGive | DescHandoffReceive;

export interface DescSigEnvelope<T extends Signable = Signable> {
  readonly type: 'desc:sig-envelope';
  readonly signed: T;
  readonly signature: Uint8Array;          // 64 bytes
}

export type TargetDesc = DescExport | DescAnswer;
export type ImportDesc = DescImportObject | DescImportPromise;
export type Descriptor =
  | DescImportObject | DescImportPromise | DescExport | DescAnswer
  | DescSigEnvelope | DescHandoffGive | DescHandoffReceive;

// ---------- Operations ----------

export interface OpStartSession {
  readonly type: 'op:start-session';
  readonly captpVersion: '1.0';
  readonly cryptoVersion: 'Ed25519_SHA256' | 'Ed25519';
  readonly sessionPubkey: Uint8Array;         // 32 bytes
  readonly acceptableLocation: PeerLocator;
  readonly acceptableLocationSig: Uint8Array; // 64 bytes
}
export interface OpDeliverOnly {
  readonly type: 'op:deliver-only';
  readonly to: TargetDesc;
  readonly args: SyrupList;
}
export interface OpDeliver {
  readonly type: 'op:deliver';
  readonly to: TargetDesc;
  readonly args: SyrupList;
  readonly answerPos: number | false;
  readonly resolveMe: ImportDesc;
  readonly listenMode: 1 | 3;
}
export interface OpAbort { readonly type: 'op:abort'; readonly reason: string; }
export interface OpListen {
  readonly type: 'op:listen';
  readonly to: TargetDesc;
  readonly resolver: ImportDesc;
  readonly listenMode: 1 | 2 | 3;
}
export interface OpGcExports {
  readonly type: 'op:gc-exports';
  readonly exportPositions: readonly number[];
  readonly wireDeltas: readonly number[];
}
export interface OpGcAnswers { readonly type: 'op:gc-answers'; readonly answerPositions: readonly number[]; }

export type Op =
  | OpStartSession | OpDeliverOnly | OpDeliver | OpAbort
  | OpListen | OpGcExports | OpGcAnswers;

// ---------- Errors ----------

export type MessageErrorCode =
  | 'NOT_RECORD' | 'UNKNOWN_OP' | 'UNKNOWN_DESC' | 'WRONG_ARITY'
  | 'BAD_FIELD_TYPE' | 'OUT_OF_RANGE' | 'BAD_LENGTH' | 'UNSUPPORTED_VERSION'
  | 'LIST_LENGTH_MISMATCH' | 'BAD_LOCATOR' | 'TOO_DEEP' | 'SYRUP'
  | 'FRAME_SYNTAX' | 'FRAME_TOO_LARGE';

export declare class MessageError extends Error {
  readonly name: 'MessageError';
  readonly code: MessageErrorCode;
  /** `cause` (inherited from Error) is the LocatorError or SyrupError behind BAD_LOCATOR / SYRUP (MSG-ERR-1). */
  constructor(code: MessageErrorCode, message: string, cause?: unknown);
}

// ---------- Codec ----------

export declare function opToSyrup(op: Op): SyrupRecord;
export declare function opFromSyrup(value: SyrupValue): Op;
export declare function descToSyrup(desc: Descriptor): SyrupRecord;
export declare function descFromSyrup(value: SyrupValue): Descriptor;

/** encode(opToSyrup(op)). */
export declare function encodeOp(op: Op): Uint8Array;
/** opFromSyrup(decode(bytes, options)). */
export declare function decodeOp(bytes: Uint8Array, options?: DecodeOptions): Op;

// ---------- Descriptors inside arguments ----------

export interface TraversalOptions {
  /** Max container depth. Integer 0..1000. Default 128. */
  readonly maxDepth?: number;
}
export declare function collectDescriptors(value: SyrupValue, options?: TraversalOptions): readonly Descriptor[];
export declare function mapDescriptors(
  value: SyrupValue,
  fn: (desc: Descriptor, index: number) => SyrupValue,
  options?: TraversalOptions,
): SyrupValue;

// ---------- Signed structures ----------

/** record(symbol('my-location'), [peerToSyrup(location)]): the value the location signature covers. */
export declare function myLocationRecord(location: PeerLocator): SyrupRecord;
export declare function buildStartSession(privateKey: PrivateKey, location: PeerLocator): OpStartSession;
export declare function verifyStartSession(op: OpStartSession): boolean;
export declare function signEnvelope<T extends Signable>(privateKey: PrivateKey, signed: T): DescSigEnvelope<T>;
export declare function verifyEnvelope(publicKey: Uint8Array, envelope: DescSigEnvelope): boolean;

// ---------- Stream framing ----------

export interface FrameDecoderOptions {
  /** Max payload bytes of one frame. Integer 1..1073741824. Default 16777216. */
  readonly maxFrameBytes?: number;
  /** Passed to syrup decode for each payload. Integer 0..1000. Default 128. */
  readonly maxDepth?: number;
  /** Passed to syrup decode for each payload. Integer 1..100000. Default 1024. */
  readonly maxIntegerDigits?: number;
}
export interface FrameDecoder {
  /** Feeds the next chunk; returns the operations completed by it, in stream order. */
  push(chunk: Uint8Array): readonly Op[];
  /** Bytes received but not yet part of a completed frame (MSG-FRAME-6). */
  readonly pending: number;
}
/** The Syrup ByteArray encoding of encodeOp(op): ASCII decimal length, ':', payload. */
export declare function frame(op: Op): Uint8Array;
export declare function createFrameDecoder(options?: FrameDecoderOptions): FrameDecoder;
```

Observable behaviour that the types do not show:

- **Throws.** Every failure that depends on a value, bytes or a typed field is
  a `MessageError` (`instanceof MessageError`, `instanceof Error`) whose `code`
  is fixed by the requirements; `message` is not part of the contract. Besides
  that, a function throws only:
  - `RangeError` for invalid `TraversalOptions` or `FrameDecoderOptions`
    (MSG-OPT-1), and whatever `decode` throws for invalid `DecodeOptions` in
    `decodeOp` (syrup contract: `RangeError`), unchanged;
  - `TypeError` from `decodeOp` and `FrameDecoder.push` for a `bytes` / `chunk`
    that is not a `Uint8Array` (except on a failed frame decoder,
    MSG-FRAME-5);
  - from `buildStartSession`, `signEnvelope` and `verifyEnvelope`, whatever the
    crypto contract's `publicKeyOf`, `signValue` or `verifyValue` throws for
    the `privateKey` or `publicKey` argument (`TypeError`, `CryptoError`
    `PUBLIC_KEY_LENGTH`), unchanged;
  - whatever `fn` throws in `mapDescriptors`, unchanged.

  Nothing else escapes: no `LocatorError` or `SyrupError` (they become the
  `cause` of a `BAD_LOCATOR` or `SYRUP` `MessageError`), and no stack overflow.
  When an input has several faults, the reported one is the first in the check
  order the requirements fix.
- **Typed inputs.** `opToSyrup`, `descToSyrup`, `encodeOp`, `frame`,
  `verifyStartSession`, `signEnvelope` and `verifyEnvelope` validate their
  typed argument by MSG-ENC-1 before doing anything else, so nothing this unit
  emits is rejected by its own decoders. They accept objects this unit did not
  create (object literals, unfrozen objects, extra properties, which are
  ignored). Inside the contract are typed arguments whose properties have the
  JS kinds their TS types name, with these widenings, which are checked and
  reported: any `number` where a number is expected (`NaN`, `1.5`, `-1`,
  `2 ** 53`); any `string` in `type`, `captpVersion` and `cryptoVersion`; any
  `number` in `listenMode`; any descriptor object (any `type` string, with
  that descriptor's properties) where a descriptor is expected; any
  `Uint8Array` length; any object of TS type `PeerLocator` (validated by the
  locators contract). `opToSyrup` and `descToSyrup` are called on objects
  whose top-level `type` is any string.
- **Outside the contract.** Behaviour is unspecified, and checks must not
  exercise it, for: arguments that violate their TS types other than as just
  listed (for example a missing property, a `string` position, `answerPos:
  true`, `args` that is not an array, a `SyrupValue` argument that is not a
  value the syrup contract's types describe, a non-function `fn`, a `fn` that
  returns a non-`SyrupValue`); objects with accessor properties or `Proxy`
  objects whose reads throw, have side effects or vary, and how often each
  property is read; `Uint8Array`s whose buffer is detached or shared; calling
  the `MessageError` constructor with ill-typed arguments;
  `verifyStartSession` on an op whose `type` is not `'op:start-session'`. A
  `SyrupValue` of the wrong *Syrup* type in any position is inside the
  contract.
- **Immutability and aliasing.** No function mutates its arguments. Every
  typed object returned is new and frozen (MSG-TYPE-1). Every `Uint8Array` in
  a returned typed value or Syrup value is a fresh plain copy that shares no
  memory with any argument, except that `args` and the leaves kept by
  `mapDescriptors` are passed through by reference (MSG-TYPE-1, MSG-ENC-2,
  MSG-WALK-5).
- **Resources (the NQ-1 bound).** `opFromSyrup` and `descFromSyrup` cost
  O(1 + total length of the gc lists and byte arrays they read + what
  `peerFromSyrup` costs); they never look inside `args`. The `toSyrup`
  functions cost the same in their argument. `encodeOp`, `decodeOp` and
  `frame` add what `encode` / `decode` cost. `collectDescriptors` and
  `mapDescriptors` cost O(number of nodes of `value` as a tree, counting each
  occurrence of a shared subvalue separately), plus the parsing of each
  descriptor occurrence, plus the `fn` calls. A frame decoder costs O(|S| +
  number of `push` calls) over its lifetime whatever the chunking, plus the
  `decode` and `opFromSyrup` cost of each completed frame; its buffered memory
  is O(`pending`) (MSG-FRAME-7). Recursion depth never depends on input: the
  traversal uses an explicit stack bounded by `maxDepth` (NQ-2), and
  descriptor parsing nests at most 5 records (envelope, receive, envelope,
  give, peer).
- **Determinism.** Outputs depend only on the arguments. Signing is
  deterministic (crypto contract). Struct entry order is used exactly as given
  where MSG-WALK-1 says so, and nowhere else.

## Requirements

### Constants, errors and options

- **MSG-CONST-1** `MAX_POSITION === 9007199254740991`,
  `MAX_GIFT_ID_LENGTH === 1024`, `CAPTP_VERSION === '1.0'` and
  `CRYPTO_VERSION === 'Ed25519_SHA256'`.
- **MSG-ERR-1** `new MessageError(code, message, cause)` is an `Error`
  subclass instance with `name === 'MessageError'`, the given `code` and
  `message`, and `cause === cause`. When `cause` is omitted or `undefined`,
  `e.cause === undefined` (whether `cause` is then an own property is not
  specified). Every error the requirements name is thrown as a `MessageError`
  with the named code; a `BAD_LOCATOR` error's `cause` is the `LocatorError`
  the locators contract threw, and a `SYRUP` error's `cause` is the
  `SyrupError` the syrup contract threw (identical objects). No other code
  carries a cause.
- **MSG-OPT-1** `TraversalOptions` and `FrameDecoderOptions` are validated
  exactly as the syrup contract's options are: an options argument is valid
  iff it is `undefined` or `typeof o === 'object' && o !== null`; each
  property is read by ordinary property access (inherited properties count);
  `undefined` means the default; any other value that is not a `number` with
  `Number.isInteger` true inside the documented range throws `RangeError`
  (`-0` means 0 where 0 is in range). Unknown properties are ignored. The
  ranges and defaults are in the contract comments. Options are validated
  before anything else in the call; `createFrameDecoder` validates and reads
  its options once, at creation.

### Typed values

- **MSG-TYPE-1** Every typed operation or descriptor a function returns,
  including nested descriptors, is a new frozen object with prototype
  `Object.prototype` whose `Object.keys` are exactly `type` followed by the
  field names of its row in MSG-REC-1, in that order. The gc lists
  (`exportPositions`, `wireDeltas`, `answerPositions`) are new frozen arrays
  with prototype `Array.prototype`. Every `Uint8Array` field is a new plain
  `Uint8Array` (prototype `Uint8Array.prototype`, `byteOffset === 0`, owning
  its whole buffer) holding a copy of exactly the bytes of the source view.
  Every `PeerLocator` is the one `peerFromSyrup` returns. `args` is the very
  list object found in the input (`===`), neither copied nor frozen.
- **MSG-TYPE-2** *Integer fields.* A wire Integer (a `bigint`) is valid for a
  field with minimum `m` (0, or 1 for wire-deltas) iff
  `m <= i <= MAX_POSITION`; it becomes `Number(i)`. A typed `number` `x` is
  valid iff `Number.isSafeInteger(x) && x >= m`; it is emitted as
  `BigInt(x)`, so `-0` is valid and emitted as `0n`. `NaN`, ±`Infinity`,
  non-integers and values above `MAX_POSITION` are invalid. Invalid values
  are `OUT_OF_RANGE`; a wire value that is not a `bigint` at all is
  `BAD_FIELD_TYPE`.

### Records

- **MSG-REC-1** The records, their labels (Syrup Symbols, compared by exact
  `name`), field order and field kinds are exactly:

  | label = `type` | fields, in wire order: `name` kind |
  |---|---|
  | `op:start-session` | `captpVersion` version(`'1.0'`); `cryptoVersion` version(`'Ed25519_SHA256'`, `'Ed25519'`); `sessionPubkey` bytes(32); `acceptableLocation` peer; `acceptableLocationSig` bytes(64) |
  | `op:deliver-only` | `to` desc(export, answer); `args` args |
  | `op:deliver` | `to` desc(export, answer); `args` args; `answerPos` position-or-false; `resolveMe` desc(import-object, import-promise); `listenMode` mode(1, 3) |
  | `op:abort` | `reason` text |
  | `op:listen` | `to` desc(export, answer); `resolver` desc(import-object, import-promise); `listenMode` mode(1, 2, 3) |
  | `op:gc-exports` | `exportPositions` list(position); `wireDeltas` list(delta) |
  | `op:gc-answers` | `answerPositions` list(position) |
  | `desc:import-object` | `position` position |
  | `desc:import-promise` | `position` position |
  | `desc:export` | `position` position |
  | `desc:answer` | `position` position |
  | `desc:sig-envelope` | `signed` desc(*A*); `signature` bytes(64) |
  | `desc:handoff-give` | `receiverKey` bytes(32); `exporterLocation` peer; `session` bytes(32); `gifterSide` bytes(32); `giftId` bytes(0..1024) |
  | `desc:handoff-receive` | `receivingSession` bytes(32); `receivingSide` bytes(32); `handoffCount` position; `signedGive` desc(sig-envelope) with *A* = {handoff-give} |

  The first seven rows are the *operations*, the last seven the
  *descriptors*. In desc(…) the names abbreviate the descriptor labels
  (`export` is `desc:export`, and so on). *A*, the set a sig-envelope's
  `signed` may be, is {handoff-give, handoff-receive}, except for the envelope
  in a receive's `signedGive`, where it is {handoff-give}. So an envelope over
  a receive can only hold an envelope over a give, and nesting is bounded.
- **MSG-REC-2** The field kinds. Each is checked in the order written, and
  the first failure is thrown. "Decode" is the check on a `SyrupValue` `v`;
  "typed" the check on the typed property `x` (MSG-ENC-1).

  | kind | decode: accepted `v` → typed value | typed: accepted `x` → wire value |
  |---|---|---|
  | version(S) | not a `string` → `BAD_FIELD_TYPE`; not `===` a member of S → `UNSUPPORTED_VERSION`; → `v` | not `===` a member of S → `UNSUPPORTED_VERSION`; → `x` |
  | text | not a `string` → `BAD_FIELD_TYPE`; → `v` | → `x` |
  | bytes(n) / bytes(lo..hi) | not a `Uint8Array` → `BAD_FIELD_TYPE`; length ≠ n (or outside lo..hi) → `BAD_LENGTH`; → copy | `byteLength` wrong → `BAD_LENGTH`; → copy |
  | peer | `peerFromSyrup(v)`; a `LocatorError` → `BAD_LOCATOR` (cause it) | `peerToSyrup(x)`; a `LocatorError` → `BAD_LOCATOR` (cause it) |
  | position / delta | MSG-TYPE-2 with m = 0 / m = 1 | MSG-TYPE-2 |
  | position-or-false | `v === false` → `false`; otherwise as position (so `true` → `BAD_FIELD_TYPE`) | `x === false` → `false`; otherwise as position |
  | mode(S) | not a `bigint` → `BAD_FIELD_TYPE`; not a member of S → `OUT_OF_RANGE`; → `Number(v)` | not `===` a member of S → `OUT_OF_RANGE`; → `BigInt(x)` |
  | list(k) | not a List (`!isList(v)`) → `BAD_FIELD_TYPE`; then each element in index order by kind k; → new frozen array | each element in index order by kind k; → new frozen array |
  | args | not a List → `BAD_FIELD_TYPE`; → `v` itself; elements are not examined | → `x` itself |
  | desc(D) | not a record, or its label is not a Symbol whose name is in D → `BAD_FIELD_TYPE`; then MSG-DEC-1 steps 3–5 on that descriptor's row, errors propagating unchanged | `x.type` not in D → `BAD_FIELD_TYPE`; then MSG-ENC-1 step 2 onwards on that row, errors propagating unchanged |

### Decoding

- **MSG-DEC-1** `opFromSyrup(v)` applies these checks in order and throws the
  first failure:
  1. `v` is not a record (`!isRecord(v)`) → `NOT_RECORD`;
  2. the label is not a Symbol whose name is one of the seven operation
     labels → `UNKNOWN_OP`. This includes String labels, labels that are
     records, removed or never-specified operations (`op:get`, `op:pick`,
     `op:gc-export`, …), and every descriptor label: a descriptor is never a
     message;
  3. `fields.length` differs from the row's field count → `WRONG_ARITY`;
  4. each field, in wire order, by its kind (MSG-REC-2);
  5. for `op:gc-exports` only: `exportPositions.length !==
     wireDeltas.length` → `LIST_LENGTH_MISMATCH` (so element errors in either
     list win over a length mismatch).

  It returns the typed operation with `type` equal to the label's name.
- **MSG-DEC-2** `descFromSyrup(v)` is MSG-DEC-1 over the descriptor rows, with
  `UNKNOWN_DESC` in step 2 (so every operation label is `UNKNOWN_DESC`). A
  top-level `desc:sig-envelope` uses *A* = {handoff-give, handoff-receive}.
- **MSG-DEC-3** Nothing is defaulted, coerced or tolerated: arity is exact,
  no field may be omitted or added, and the older test-suite shapes are
  rejected like any other malformed record (4-field `op:deliver` and
  `op:start-session`, `f` as `resolve-me-desc`, Boolean listen modes, gcrypt
  key and signature lists). Positions may be 0 in every position field.
  Duplicate positions in gc lists are kept, in order. Empty gc lists are
  valid.

### Encoding typed values

- **MSG-ENC-1** `opToSyrup(x)` validates and converts in this order, throwing
  the first failure:
  1. `x.type` is not one of the seven operation labels → `UNKNOWN_OP`;
  2. each field of the row, in wire order, by the typed column of its kind
     (MSG-REC-2);
  3. for `op:gc-exports`: list lengths differ → `LIST_LENGTH_MISMATCH`.

  `descToSyrup(x)` is the same over the descriptor rows with `UNKNOWN_DESC`,
  and *A* = {handoff-give, handoff-receive} for a top-level envelope. The
  checks and codes mirror MSG-DEC-1, so for a typed value `x` and its wire
  form, the typed checks and the decode checks fail with the same code at the
  same field.
- **MSG-ENC-2** On success it returns `record(symbol(x.type), fields)`, built
  with the syrup contract's helpers, where each field is the wire value from
  MSG-REC-2: Integers as `bigint`, byte arrays as fresh copies, peers as
  `peerToSyrup` returns them, nested descriptors as nested records built the
  same way, gc lists as new frozen arrays of `bigint`, and `args` as the very array object given (so
  `opToSyrup(x).fields[1] === x.args`). Neither function examines or
  validates the contents of `args`.
- **MSG-ENC-3** *Normal form.* For a typed value `x` that MSG-ENC-1 accepts,
  its normal form NF(x) is `opFromSyrup(opToSyrup(x))` (for an operation) or
  `descFromSyrup(descToSyrup(x))` (for a descriptor). Every builder in this
  unit that returns a typed value returns the normal form of what it built.

### Bytes

- **MSG-BYTES-1** `encodeOp(op)` returns `encode(opToSyrup(op))`. A
  `MessageError` from `opToSyrup` propagates. A `SyrupError` from `encode`
  (for example a lone surrogate string or excess depth inside `args`) is
  thrown as `SYRUP` with that cause.
- **MSG-BYTES-2** `decodeOp(bytes, options)` calls `decode(bytes, options)`.
  Its `RangeError` and `TypeError` propagate unchanged; a `SyrupError` is
  thrown as `SYRUP` with that cause. It then returns `opFromSyrup` of the
  value.

### Round trips

- **MSG-RT-1** For every `v` that `opFromSyrup` (or `descFromSyrup`) accepts,
  `encode(opToSyrup(opFromSyrup(v)))` (or the descriptor equivalent) is
  byte-identical to `encode(v)`. Hence for every byte string `b` that
  `decodeOp` accepts, `encodeOp(decodeOp(b))` is byte-identical to `b`.
- **MSG-RT-2** For every typed `x` accepted by MSG-ENC-1, NF(x) deep-equals
  `x` except that: integers are as MSG-TYPE-2 produces them (`-0` becomes
  `0`); byte arrays are plain copies; peers are in the locators normal form;
  extra properties are dropped; and nested descriptors are in normal form.

### Descriptors inside arguments

- **MSG-WALK-1** *Traversal.* `collectDescriptors` and `mapDescriptors` walk
  `value` depth-first in pre-order. Containers are lists, structs and records.
  A container's children, in order, are: for a list, its elements by index;
  for a struct, for each entry of `entries` in array order, the key and then
  the value; for a record, the label and then the fields by index. Every
  other value (boolean, integer, float, string, symbol, byte array) is a leaf
  and has no children. `value` has depth 1, and a child has its parent's
  depth plus 1.
- **MSG-WALK-2** *Occurrences.* A record reached by the walk whose label is a
  Symbol whose name is exactly one of the seven descriptor labels is a
  *descriptor occurrence*. It is parsed by `descFromSyrup`, and its children
  are not walked: the contents of a `desc:sig-envelope` (the signed give or
  receive, and the give inside a receive) and the position integers are never
  separate occurrences. Every other record (a String label, any other Symbol
  such as `desc:error`, `desc:Export` or `ocapn-peer`) is an ordinary
  container. Each occurrence counts separately, so a position that appears k
  times yields k occurrences. A handoff-give or handoff-receive outside an
  envelope is an occurrence like any other; this unit does not judge where a
  descriptor may appear.
- **MSG-WALK-3** *Checks.* When the walk reaches a container it first checks
  its depth: depth > `maxDepth` → `TOO_DEEP`. Then, if the container is a
  descriptor occurrence, any error `descFromSyrup` throws for it is thrown
  unchanged: a descriptor-labelled record with an invalid shape fails the
  whole call, it is never treated as data. Leaves are not depth-checked, so
  with `maxDepth: 0` a leaf `value` succeeds and a container fails. The first
  failure in walk order is thrown.
- **MSG-WALK-4** `collectDescriptors(value, options)` returns a new frozen
  array (prototype `Array.prototype`) of the typed descriptors of all
  occurrences, in walk order (MSG-TYPE-1 applies to each).
- **MSG-WALK-5** `mapDescriptors(value, fn, options)` first completes the
  whole walk and its checks exactly as `collectDescriptors` does; if that
  throws, `fn` is never called. Then it calls `fn(dᵢ, i)` once for each
  occurrence i = 0, 1, … in walk order, where dᵢ is what
  `collectDescriptors` would return at index i. If `fn` throws, the error
  propagates unchanged and no further call is made. Finally it returns `value`
  rebuilt: each occurrence is replaced by `fn`'s return value for it (which
  is neither validated nor walked); each other list is a new frozen array of
  its rebuilt children; each other struct is `struct(entries)` of its rebuilt
  keys and values in the same entry order (not sorted, not checked for
  duplicates); each other record is `record(label, fields)` of its rebuilt
  label and fields; every leaf is returned as the same value (`===`, so byte
  arrays and symbols are shared, not copied). Every container is rebuilt even
  if it holds no occurrence.
- **MSG-WALK-6** Neither function recurses on the input's structure:
  `maxDepth` up to 1000 works on values nested 1000 deep without a stack
  overflow, and walking one more level throws `TOO_DEEP`. Their running time
  is linear in the number of tree nodes (Contract, Resources); this is the
  NQ-1 scaling target together with wide and deep `args` lists.

### Signed structures

- **MSG-SIG-1** `myLocationRecord(location)` returns
  `record(symbol('my-location'), [peerToSyrup(location)])`; a `LocatorError`
  is thrown as `BAD_LOCATOR` with that cause. Its encoding is the exact byte
  string the location signature signs.
- **MSG-SIG-2** `buildStartSession(privateKey, location)` computes, in this
  order, `r = myLocationRecord(location)` (so an invalid location throws
  `BAD_LOCATOR` before the key is used), `pk = publicKeyOf(privateKey)` and
  `sig = signValue(privateKey, r)`, and returns the normal form of
  `{ type: 'op:start-session', captpVersion: '1.0', cryptoVersion: 'Ed25519_SHA256', sessionPubkey: pk, acceptableLocation: location, acceptableLocationSig: sig }`.
- **MSG-SIG-3** `verifyStartSession(op)` validates `op` as `opToSyrup` does
  (throwing its `MessageError`), and then returns
  `verifyValue(op.sessionPubkey, myLocationRecord(op.acceptableLocation), op.acceptableLocationSig)`.
  It never throws for an op that passes validation. It accepts either
  `cryptoVersion`; it does not check that the location or key is the one the
  caller expected.
- **MSG-SIG-4** `signEnvelope(privateKey, signed)` throws `BAD_FIELD_TYPE` if
  `signed.type` is neither `'desc:handoff-give'` nor `'desc:handoff-receive'`;
  then computes `r = descToSyrup(signed)` (its `MessageError`s propagate) and
  `sig = signValue(privateKey, r)`, and returns the normal form of
  `{ type: 'desc:sig-envelope', signed, signature: sig }`. Signing a receive
  does not verify the give envelope inside it.
- **MSG-SIG-5** `verifyEnvelope(publicKey, envelope)` throws `BAD_FIELD_TYPE`
  if `envelope.type !== 'desc:sig-envelope'`; then validates it as
  `descToSyrup` does; then returns
  `verifyValue(publicKey, descToSyrup(envelope.signed), envelope.signature)`.
  So the `publicKey` argument is checked by the crypto contract only after the
  envelope (`TypeError`, `CryptoError` `PUBLIC_KEY_LENGTH`). It verifies the
  outer signature only; for a receive, verifying its `signedGive` is a
  separate call.
- **MSG-SIG-6** In both signed structures the signed bytes are the canonical
  Syrup encoding of the inner record. By MSG-RT-1 they equal the encoding of
  that record as it arrived on the wire, so verifying a decoded value checks
  the signature over exactly the bytes the signer signed.

### Stream framing

- **MSG-FRAME-1** `frame(op)` returns the ASCII decimal digits of `n` (no
  leading zeros), byte `3a` (`:`), then `p`, where `p = encodeOp(op)` and
  `n = p.length`; this is `encode(p)`. Errors are those of `encodeOp`. It
  applies no size limit.
- **MSG-FRAME-2** *Grammar.* A frame decoder's input S (MSG-FRAME-5) is a
  sequence of frames. A frame is a header followed by N payload bytes. A
  header is one or more ASCII digits followed by `:`; the digits are `0`, or a
  digit `1`–`9` followed by any digits; N is their decimal value.
- **MSG-FRAME-3** *Header errors*, raised at the byte that reveals them, in
  this order at that byte: a byte that is neither a digit nor `:` →
  `FRAME_SYNTAX` (this includes whitespace, `+`, `"` and every other Syrup
  type marker); `:` with no digit before it → `FRAME_SYNTAX`; a digit after a
  first digit `0` → `FRAME_SYNTAX`; a digit after which N >
  `maxFrameBytes` → `FRAME_TOO_LARGE`. A header therefore never exceeds 11
  bytes.
- **MSG-FRAME-4** *Payload.* When the payload's last byte arrives (or at the
  `:` when N = 0), the payload is decoded with
  `decode(payload, { maxDepth, maxIntegerDigits, maxValueBytes: maxFrameBytes })`
  using the decoder's options; a `SyrupError` is thrown as `SYRUP` with that
  cause (an empty payload is `SYRUP` with cause code `TRUNCATED`; bytes after
  the record are `TRAILING_BYTES`). The value is then passed to
  `opFromSyrup`, whose `MessageError` is thrown unchanged. Otherwise the
  operation is the frame's result.
- **MSG-FRAME-5** *Pushing.* S is the concatenation of the chunks of every
  `push` call that did not throw `TypeError`, up to and including the first
  call that throws a `MessageError`. Each `push(chunk)` returns a new frozen
  array of exactly the operations whose frames the bytes so far complete and
  that earlier calls have not returned, in order. The array is new on every
  call, including when it is empty (no operation completed, or an empty
  chunk). Results, and the call that fails and
  its code, do not depend on how S is split into chunks. The failing call is
  the one that delivers the byte at which MSG-FRAME-3 or MSG-FRAME-4 throws.
  It returns nothing, discarding operations completed earlier in the same
  chunk, and the decoder is then failed: every later `push` throws the
  identical error object (`===`) whatever its argument, without examining it.
  On a decoder that has not failed, a `chunk` that is not `instanceof
  Uint8Array` throws `TypeError` and changes nothing. A `Buffer` or other
  subclass is accepted, and only the bytes in the view count. `push` does not
  keep a reference to `chunk`.
- **MSG-FRAME-6** `pending` is the number of bytes of S, as of the last `push`
  that returned normally, after the end of the last completed frame (0 before
  any push). A throwing `push` leaves it unchanged. `pending > 0` at end of
  stream means a truncated frame; the caller decides what to do.
- **MSG-FRAME-7** The total time of all `push` calls is O(|S| + number of
  calls) plus the payload decoding of MSG-FRAME-4, whatever the chunking:
  feeding S one byte per call is linear. Buffered memory is O(`pending`),
  and `pending` < 11 + `maxFrameBytes`; a payload buffer is never allocated
  from the declared length ahead of the bytes arriving. This is the NQ-1
  scaling target for framing.

### Resources

- **MSG-RES-1** The NQ-1 scaling tests for this unit cover, at n and 8n: a
  frame decoder fed a stream of n bytes one byte per `push`, and in chunks;
  `opFromSyrup` on `op:gc-exports` and `op:gc-answers` with n entries per
  list; and `collectDescriptors` / `mapDescriptors` on `args` with n
  descriptor occurrences in one list and on lists nested n deep (n ≤ 1000,
  with `maxDepth: 1000`). Each costs time linear in n (Contract,
  Resources).

## Vectors

Notation:

- `hex('…')` is a test-side helper returning a plain `Uint8Array` from hex
  digits; `toHex(bytes)` is its inverse, with lower-case digits.
- `symbol`, `struct`, `record`, `encode` and `decode` are from the syrup
  contract, `peerLocator` and `LocatorError` from the locators contract, and
  `keyPairFromSeed` and `CryptoError` from the crypto contract.
- `A` and `B` name the seeds
  `0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20` and
  `9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60` (RFC 8032
  TEST 1). `kp(A)` is `keyPairFromSeed(hex(A))`. Their public keys are
  `79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad049664` and
  `d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a`.
- `LOC_T` is
  `peerLocator('tcp-testing-only', 'a1b2c3', [['host', '127.0.0.1'], ['port', '4000']])`.
- In a cell, a row ID such as `OP3` or `DE19` stands for that row's typed
  value, and `OP3.hex` for its hex string. `{ ...OP3, x: v }` is ordinary JS
  spread.
- "deep-equals" is `assert.deepStrictEqual`. "throws `CODE`" means throws a
  `MessageError` with that `code`; "cause `X`" means its `cause` has `code`
  `X` (a `LocatorError` in MF/TE rows marked `BAD_LOCATOR`, a `SyrupError`
  for `SYRUP`). "Through `unknown`" means the argument is cast so that it
  type-checks; the call is still inside the contract where the Contract prose
  says so.

How they were checked: every hex string, signature and expected result below
was computed by scripts run on Node v22.23.5 that used the locked syrup,
locators and crypto units through their contracts (`encode`, `decode`,
`peerToSyrup`, `peerFromSyrup`, `keyPairFromSeed`, `signValue`, `verifyValue`)
together with a direct transcription of this node's requirements. The tables
were then extracted back out of this file by a script and every row was
re-evaluated. SG2's signature equals the crypto node's SV3 signature (same key
and value), an independent cross-check. Every vector is self-contained.

Row checks:

- **OP** rows: `opFromSyrup(decode(hex(h)))` and `decodeOp(hex(h))`
  deep-equal the typed value and meet MSG-TYPE-1; `toHex(encode(opToSyrup(t)))`
  and `toHex(encodeOp(t))` equal `h`; `frame(t)` is the ASCII length of the
  payload, `:`, then the payload bytes.
- **DE** rows: the same with `descFromSyrup` / `descToSyrup`, and
  `collectDescriptors(decode(hex(h)))` deep-equals `[t]`.
- **MF** rows: the function applied to `decode(hex(input))` throws the code
  (or, for "accepted", returns). For `opFromSyrup` rows, `decodeOp(hex(input))`
  behaves the same. Each input is canonical Syrup, so `decode` succeeds.
- **TE** rows: the call throws the code; for `opToSyrup` rows `encodeOp` and
  `frame` throw the same.
- **FR** rows: `createFrameDecoder(options)` (no argument when the cell is
  empty), then each chunk is pushed in order. A result `[OP10]` means the
  returned array deep-equals `[OP10]` and is frozen; "throws" is the
  `MessageError` of that push; "the same object" is `===` to the first error
  thrown; `pending` is read after each push, whether it returned or threw.
- **TR** rows: both calls, with the options given (none when empty). When
  `mapDescriptors` throws, its `fn` was never called.
- **SG** rows: evaluating the call yields the operation or envelope in the
  result column (a row ID means deep-equals that row's typed value; a hex
  string is its `encodeOp` encoding). The signed bytes are
  `encode(myLocationRecord(result.acceptableLocation))` or
  `encode(descToSyrup(result.signed))`; `sign(kp(key).privateKey, signed bytes)`
  equals the signature, and `verify(kp(key).publicKey, signed bytes, signature)`
  is true.
- **SV** and **O** rows: the expression's value deep-equals the result, or the
  expression throws as stated. "`RangeError`" / "`TypeError`" means an
  instance of that class that is not a `MessageError`.

### OP — valid operations

| # | typed value | hex | note |
|---|---|---|---|
| OP1 | `{ type: 'op:start-session', captpVersion: '1.0', cryptoVersion: 'Ed25519_SHA256', sessionPubkey: hex('79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad049664'), acceptableLocation: peerLocator('tcp', 'peer-a'), acceptableLocationSig: hex('abababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab') }` | `3c3136276f703a73746172742d73657373696f6e3322312e30313422456432353531395f53484132353633323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d7065657233277463703622706565722d61663e36343aabababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab3e` | start-session, arbitrary (not valid) signature bytes, `f` hints |
| OP2 | `{ type: 'op:start-session', captpVersion: '1.0', cryptoVersion: 'Ed25519', sessionPubkey: hex('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a'), acceptableLocation: peerLocator('onion', 'wy46gxdweyqn5m7ntzwlxinhdia2jjanlsh37gxklwhfec7yxqr4k3qd'), acceptableLocationSig: hex('00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000') }` | `3c3136276f703a73746172742d73657373696f6e3322312e3037224564323535313933323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d7065657235276f6e696f6e35362277793436677864776579716e356d376e747a776c78696e68646961326a6a616e6c7368333767786b6c77686665633779787172346b337164663e36343a000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000003e` | start-session, crypto-version `Ed25519` accepted |
| OP3 | `{ type: 'op:start-session', captpVersion: '1.0', cryptoVersion: 'Ed25519_SHA256', sessionPubkey: hex('79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad049664'), acceptableLocation: peerLocator('tcp-testing-only', 'a1b2c3', [['host', '127.0.0.1'], ['port', '4000']]), acceptableLocationSig: hex('bcc04bf8dd652508d525ac7f2dcc42160bc7b985f8766e5988dca3e8bcaa848588b3634f0c9f180ebecc983a8a3fa0ab78146a07b51aefb663aae8a8a27af703') }` | `3c3136276f703a73746172742d73657373696f6e3322312e30313422456432353531395f53484132353633323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e36343abcc04bf8dd652508d525ac7f2dcc42160bc7b985f8766e5988dca3e8bcaa848588b3634f0c9f180ebecc983a8a3fa0ab78146a07b51aefb663aae8a8a27af7033e` | start-session built by `buildStartSession` (SG1) |
| OP4 | `{ type: 'op:deliver-only', to: { type: 'desc:export', position: 0 }, args: [symbol('deposit-gift'), hex('3333333333333333333333333333333333333333333333333333333333333333'), record(symbol('desc:import-object'), [5n])] }` | `3c3135276f703a64656c697665722d6f6e6c793c313127646573633a6578706f7274302b3e5b3132276465706f7369742d6769667433323a33333333333333333333333333333333333333333333333333333333333333333c313827646573633a696d706f72742d6f626a656374352b3e5d3e` | deliver-only to bootstrap |
| OP5 | `{ type: 'op:deliver-only', to: { type: 'desc:answer', position: 5 }, args: [] }` | `3c3135276f703a64656c697665722d6f6e6c793c313127646573633a616e73776572352b3e5b5d3e` | deliver-only to an answer, empty args |
| OP6 | `{ type: 'op:deliver-only', to: { type: 'desc:export', position: 9007199254740991 }, args: [symbol('fulfill'), record(symbol('desc:import-promise'), [2n])] }` | `3c3135276f703a64656c697665722d6f6e6c793c313127646573633a6578706f7274393030373139393235343734303939312b3e5b372766756c66696c6c3c313927646573633a696d706f72742d70726f6d697365322b3e5d3e` | deliver-only, largest position, resolver notification |
| OP7 | `{ type: 'op:deliver', to: { type: 'desc:export', position: 0 }, args: [symbol('fetch'), hex('616263')], answerPos: 3, resolveMe: { type: 'desc:import-object', position: 5 }, listenMode: 3 }` | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3c313827646573633a696d706f72742d6f626a656374352b3e332b3e` | deliver: the CapTP `fetch` example |
| OP8 | `{ type: 'op:deliver', to: { type: 'desc:answer', position: 1 }, args: [], answerPos: false, resolveMe: { type: 'desc:import-promise', position: 2 }, listenMode: 1 }` | `3c3130276f703a64656c697665723c313127646573633a616e73776572312b3e5b5d663c313927646573633a696d706f72742d70726f6d697365322b3e312b3e` | deliver: answer-pos `false`, mode 1 |
| OP9 | `{ type: 'op:deliver', to: { type: 'desc:export', position: 7 }, args: [symbol('withdraw-gift'), 'x', 1.5, true, struct([['k', [1n]]])], answerPos: 0, resolveMe: { type: 'desc:import-object', position: 0 }, listenMode: 3 }` | `3c3130276f703a64656c697665723c313127646573633a6578706f7274372b3e5b31332777697468647261772d67696674312278443ff8000000000000747b31226b5b312b5d7d5d302b3c313827646573633a696d706f72742d6f626a656374302b3e332b3e` | deliver: answer-pos 0, position 0 everywhere |
| OP10 | `{ type: 'op:abort', reason: 'session closed' }` | `3c38276f703a61626f727431342273657373696f6e20636c6f7365643e` | abort |
| OP11 | `{ type: 'op:abort', reason: '' }` | `3c38276f703a61626f727430223e` | abort, empty reason |
| OP12 | `{ type: 'op:abort', reason: 'caf\u00e9 \u{1f600}' }` | `3c38276f703a61626f7274313022636166c3a920f09f98803e` | abort, non-ASCII reason |
| OP13 | `{ type: 'op:listen', to: { type: 'desc:export', position: 1 }, resolver: { type: 'desc:import-object', position: 2 }, listenMode: 1 }` | `3c39276f703a6c697374656e3c313127646573633a6578706f7274312b3e3c313827646573633a696d706f72742d6f626a656374322b3e312b3e` | listen mode 1 |
| OP14 | `{ type: 'op:listen', to: { type: 'desc:answer', position: 3 }, resolver: { type: 'desc:import-promise', position: 4 }, listenMode: 2 }` | `3c39276f703a6c697374656e3c313127646573633a616e73776572332b3e3c313927646573633a696d706f72742d70726f6d697365342b3e322b3e` | listen mode 2 on an answer |
| OP15 | `{ type: 'op:listen', to: { type: 'desc:export', position: 0 }, resolver: { type: 'desc:import-object', position: 9007199254740991 }, listenMode: 3 }` | `3c39276f703a6c697374656e3c313127646573633a6578706f7274302b3e3c313827646573633a696d706f72742d6f626a656374393030373139393235343734303939312b3e332b3e` | listen mode 3, largest position |
| OP16 | `{ type: 'op:gc-exports', exportPositions: [1], wireDeltas: [1] }` | `3c3133276f703a67632d6578706f7274735b312b5d5b312b5d3e` | gc-exports, one entry |
| OP17 | `{ type: 'op:gc-exports', exportPositions: [], wireDeltas: [] }` | `3c3133276f703a67632d6578706f7274735b5d5b5d3e` | gc-exports, empty lists |
| OP18 | `{ type: 'op:gc-exports', exportPositions: [3, 3, 0], wireDeltas: [2, 1, 9007199254740991] }` | `3c3133276f703a67632d6578706f7274735b332b332b302b5d5b322b312b393030373139393235343734303939312b5d3e` | gc-exports, duplicate position kept, position 0, largest delta |
| OP19 | `{ type: 'op:gc-answers', answerPositions: [0] }` | `3c3133276f703a67632d616e73776572735b302b5d3e` | gc-answers, answer 0 |
| OP20 | `{ type: 'op:gc-answers', answerPositions: [] }` | `3c3133276f703a67632d616e73776572735b5d3e` | gc-answers, empty |
| OP21 | `{ type: 'op:gc-answers', answerPositions: [5, 5, 9007199254740991, 2] }` | `3c3133276f703a67632d616e73776572735b352b352b393030373139393235343734303939312b322b5d3e` | gc-answers, duplicates kept in order |

### DE — valid descriptors

| # | typed value | hex | note |
|---|---|---|---|
| DE1 | `{ type: 'desc:import-object', position: 0 }` | `3c313827646573633a696d706f72742d6f626a656374302b3e` | bootstrap position |
| DE2 | `{ type: 'desc:import-object', position: 1 }` | `3c313827646573633a696d706f72742d6f626a656374312b3e` |  |
| DE3 | `{ type: 'desc:import-object', position: 9007199254740991 }` | `3c313827646573633a696d706f72742d6f626a656374393030373139393235343734303939312b3e` | largest position |
| DE4 | `{ type: 'desc:import-promise', position: 0 }` | `3c313927646573633a696d706f72742d70726f6d697365302b3e` |  |
| DE5 | `{ type: 'desc:import-promise', position: 2 }` | `3c313927646573633a696d706f72742d70726f6d697365322b3e` |  |
| DE6 | `{ type: 'desc:import-promise', position: 255 }` | `3c313927646573633a696d706f72742d70726f6d6973653235352b3e` |  |
| DE7 | `{ type: 'desc:export', position: 0 }` | `3c313127646573633a6578706f7274302b3e` |  |
| DE8 | `{ type: 'desc:export', position: 3 }` | `3c313127646573633a6578706f7274332b3e` |  |
| DE9 | `{ type: 'desc:export', position: 1000000 }` | `3c313127646573633a6578706f7274313030303030302b3e` |  |
| DE10 | `{ type: 'desc:answer', position: 0 }` | `3c313127646573633a616e73776572302b3e` |  |
| DE11 | `{ type: 'desc:answer', position: 4 }` | `3c313127646573633a616e73776572342b3e` |  |
| DE12 | `{ type: 'desc:answer', position: 18446744073 }` | `3c313127646573633a616e7377657231383434363734343037332b3e` |  |
| DE13 | `{ type: 'desc:handoff-give', receiverKey: hex('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a'), exporterLocation: peerLocator('tcp-testing-only', 'a1b2c3', [['host', '127.0.0.1'], ['port', '4000']]), session: hex('1111111111111111111111111111111111111111111111111111111111111111'), gifterSide: hex('2222222222222222222222222222222222222222222222222222222222222222'), giftId: hex('3333333333333333333333333333333333333333333333333333333333333333') }` | `3c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e` | 32-byte gift-id |
| DE14 | `{ type: 'desc:handoff-give', receiverKey: hex('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a'), exporterLocation: peerLocator('onion', 'wy46gxdweyqn5m7ntzwlxinhdia2jjanlsh37gxklwhfec7yxqr4k3qd'), session: hex('1111111111111111111111111111111111111111111111111111111111111111'), gifterSide: hex('2222222222222222222222222222222222222222222222222222222222222222'), giftId: hex('6d792d67696674') }` | `3c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d7065657235276f6e696f6e35362277793436677864776579716e356d376e747a776c78696e68646961326a6a616e6c7368333767786b6c77686665633779787172346b337164663e33323a111111111111111111111111111111111111111111111111111111111111111133323a2222222222222222222222222222222222222222222222222222222222222222373a6d792d676966743e` | 7-byte gift-id (test-suite style) |
| DE15 | `{ type: 'desc:handoff-give', receiverKey: hex('79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad049664'), exporterLocation: peerLocator('tcp', 'b', []), session: hex('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), gifterSide: hex('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'), giftId: hex('') }` | `3c313727646573633a68616e646f66662d6769766533323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d7065657233277463703122627b7d3e33323aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa33323abbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb303a3e` | empty gift-id, `{}` hints |
| DE16 | `{ type: 'desc:handoff-receive', receivingSession: hex('4444444444444444444444444444444444444444444444444444444444444444'), receivingSide: hex('5555555555555555555555555555555555555555555555555555555555555555'), handoffCount: 0, signedGive: { type: 'desc:sig-envelope', signed: { type: 'desc:handoff-give', receiverKey: hex('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a'), exporterLocation: peerLocator('tcp-testing-only', 'a1b2c3', [['host', '127.0.0.1'], ['port', '4000']]), session: hex('1111111111111111111111111111111111111111111111111111111111111111'), gifterSide: hex('2222222222222222222222222222222222222222222222222222222222222222'), giftId: hex('3333333333333333333333333333333333333333333333333333333333333333') }, signature: hex('9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c09') } }` | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555302b3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e36343a9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c093e3e` | count 0, give signed by A |
| DE17 | `{ type: 'desc:handoff-receive', receivingSession: hex('4444444444444444444444444444444444444444444444444444444444444444'), receivingSide: hex('5555555555555555555555555555555555555555555555555555555555555555'), handoffCount: 1, signedGive: { type: 'desc:sig-envelope', signed: { type: 'desc:handoff-give', receiverKey: hex('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a'), exporterLocation: peerLocator('tcp-testing-only', 'a1b2c3', [['host', '127.0.0.1'], ['port', '4000']]), session: hex('1111111111111111111111111111111111111111111111111111111111111111'), gifterSide: hex('2222222222222222222222222222222222222222222222222222222222222222'), giftId: hex('3333333333333333333333333333333333333333333333333333333333333333') }, signature: hex('9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c09') } }` | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555312b3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e36343a9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c093e3e` | count 1 |
| DE18 | `{ type: 'desc:handoff-receive', receivingSession: hex('6666666666666666666666666666666666666666666666666666666666666666'), receivingSide: hex('7777777777777777777777777777777777777777777777777777777777777777'), handoffCount: 9007199254740991, signedGive: { type: 'desc:sig-envelope', signed: { type: 'desc:handoff-give', receiverKey: hex('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a'), exporterLocation: peerLocator('onion', 'wy46gxdweyqn5m7ntzwlxinhdia2jjanlsh37gxklwhfec7yxqr4k3qd'), session: hex('1111111111111111111111111111111111111111111111111111111111111111'), gifterSide: hex('2222222222222222222222222222222222222222222222222222222222222222'), giftId: hex('6d792d67696674') }, signature: hex('a59e6350725b03658b63fe4fccdd98eec73b09e5f37ea50738585c9f27daf4b2540b4653cfb46b35d90b41c095d2867db20c68e9d38f88201d2f79662c8d6e0a') } }` | `3c323027646573633a68616e646f66662d7265636569766533323a666666666666666666666666666666666666666666666666666666666666666633323a7777777777777777777777777777777777777777777777777777777777777777393030373139393235343734303939312b3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d7065657235276f6e696f6e35362277793436677864776579716e356d376e747a776c78696e68646961326a6a616e6c7368333767786b6c77686665633779787172346b337164663e33323a111111111111111111111111111111111111111111111111111111111111111133323a2222222222222222222222222222222222222222222222222222222222222222373a6d792d676966743e36343aa59e6350725b03658b63fe4fccdd98eec73b09e5f37ea50738585c9f27daf4b2540b4653cfb46b35d90b41c095d2867db20c68e9d38f88201d2f79662c8d6e0a3e3e` | largest count |
| DE19 | `{ type: 'desc:sig-envelope', signed: { type: 'desc:handoff-give', receiverKey: hex('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a'), exporterLocation: peerLocator('tcp-testing-only', 'a1b2c3', [['host', '127.0.0.1'], ['port', '4000']]), session: hex('1111111111111111111111111111111111111111111111111111111111111111'), gifterSide: hex('2222222222222222222222222222222222222222222222222222222222222222'), giftId: hex('3333333333333333333333333333333333333333333333333333333333333333') }, signature: hex('9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c09') }` | `3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e36343a9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c093e` | over G1 (= SG2) |
| DE20 | `{ type: 'desc:sig-envelope', signed: { type: 'desc:handoff-receive', receivingSession: hex('4444444444444444444444444444444444444444444444444444444444444444'), receivingSide: hex('5555555555555555555555555555555555555555555555555555555555555555'), handoffCount: 0, signedGive: { type: 'desc:sig-envelope', signed: { type: 'desc:handoff-give', receiverKey: hex('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a'), exporterLocation: peerLocator('tcp-testing-only', 'a1b2c3', [['host', '127.0.0.1'], ['port', '4000']]), session: hex('1111111111111111111111111111111111111111111111111111111111111111'), gifterSide: hex('2222222222222222222222222222222222222222222222222222222222222222'), giftId: hex('3333333333333333333333333333333333333333333333333333333333333333') }, signature: hex('9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c09') } }, signature: hex('e230be55b697bb39109501c94013da8aa63db82d06e57967e72b620bcc2a9c790ecbe41d35374e84f1c0bf7bcb800540bbb07d5586d003fe68b840a4839e4c0a') }` | `3c313727646573633a7369672d656e76656c6f70653c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555302b3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e36343a9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c093e3e36343ae230be55b697bb39109501c94013da8aa63db82d06e57967e72b620bcc2a9c790ecbe41d35374e84f1c0bf7bcb800540bbb07d5586d003fe68b840a4839e4c0a3e` | over R1, signed by B (= SG3) |
| DE21 | `{ type: 'desc:sig-envelope', signed: { type: 'desc:handoff-give', receiverKey: hex('79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad049664'), exporterLocation: peerLocator('tcp', 'b', []), session: hex('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), gifterSide: hex('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'), giftId: hex('') }, signature: hex('feb4c8456ce5314c20428dfad7864657e42ae2727cf6aa1621aa0e8ab37db9b8c1d3509a08c1ab75ed816845d272066a26c8fc140f239df8ffd5fe49dae75509') }` | `3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d7065657233277463703122627b7d3e33323aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa33323abbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb303a3e36343afeb4c8456ce5314c20428dfad7864657e42ae2727cf6aa1621aa0e8ab37db9b8c1d3509a08c1ab75ed816845d272066a26c8fc140f239df8ffd5fe49dae755093e` | over a give signed by B |

### MF — malformed Syrup values

| # | function | input (hex) | code | cause code | note |
|---|---|---|---|---|---|
| MF1 | opFromSyrup | `5b5d` | `NOT_RECORD` |  | a list |
| MF2 | opFromSyrup | `32393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e` | `NOT_RECORD` |  | a framed-looking ByteArray holding an op |
| MF3 | opFromSyrup | `38276f703a61626f7274` | `NOT_RECORD` |  | a bare Symbol |
| MF4 | opFromSyrup | `3c38226f703a61626f72743122783e` | `UNKNOWN_OP` |  | String label |
| MF5 | opFromSyrup | `3c36276f703a6765743c313127646573633a616e73776572312b3e302b3e` | `UNKNOWN_OP` |  | removed op |
| MF6 | opFromSyrup | `3c38276f703a41626f72743122783e` | `UNKNOWN_OP` |  | labels are case-sensitive |
| MF7 | opFromSyrup | `3c30273e` | `UNKNOWN_OP` |  | empty Symbol label |
| MF8 | opFromSyrup | `3c3c38276f703a61626f72743122783e3e` | `UNKNOWN_OP` |  | record label |
| MF9 | opFromSyrup | `3c313127646573633a6578706f7274302b3e` | `UNKNOWN_OP` |  | a descriptor is not a message |
| MF10 | opFromSyrup | `3c3132276f703a67632d6578706f72745b312b5d5b312b5d3e` | `UNKNOWN_OP` |  | singular GC label |
| MF11 | opFromSyrup | `3c3132276f703a67632d616e737765725b312b5d3e` | `UNKNOWN_OP` |  | singular GC label |
| MF12 | opFromSyrup | `3c38276f703a61626f7274352b3122783e` | `WRONG_ARITY` |  | arity before field types |
| MF13 | descFromSyrup | `312b` | `NOT_RECORD` |  |  |
| MF14 | descFromSyrup | `3c38276f703a61626f72743122783e` | `UNKNOWN_DESC` |  | an op is not a descriptor |
| MF15 | descFromSyrup | `3c313127646573633a696d706f7274312b3e` | `UNKNOWN_DESC` |  |  |
| MF16 | descFromSyrup | `3c313122646573633a6578706f7274312b3e` | `UNKNOWN_DESC` |  | String label |
| MF17 | descFromSyrup | `3c313827646573633a696d706f72742d616e73776572312b3e` | `UNKNOWN_DESC` |  |  |
| MF18 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30313422456432353531395f53484132353633323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d7065657233277463703622706565722d61663e3e` | `WRONG_ARITY` |  | op:start-session minus last field (OP1) |
| MF19 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30313422456432353531395f53484132353633323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d7065657233277463703622706565722d61663e36343aabababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab663e` | `WRONG_ARITY` |  | op:start-session plus `f` (OP1) |
| MF20 | opFromSyrup | `3c3135276f703a64656c697665722d6f6e6c793c313127646573633a6578706f7274302b3e3e` | `WRONG_ARITY` |  | op:deliver-only minus last field (OP4) |
| MF21 | opFromSyrup | `3c3135276f703a64656c697665722d6f6e6c793c313127646573633a6578706f7274302b3e5b3132276465706f7369742d6769667433323a33333333333333333333333333333333333333333333333333333333333333333c313827646573633a696d706f72742d6f626a656374352b3e5d663e` | `WRONG_ARITY` |  | op:deliver-only plus `f` (OP4) |
| MF22 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3c313827646573633a696d706f72742d6f626a656374352b3e3e` | `WRONG_ARITY` |  | op:deliver minus last field (OP7) |
| MF23 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3c313827646573633a696d706f72742d6f626a656374352b3e332b663e` | `WRONG_ARITY` |  | op:deliver plus `f` (OP7) |
| MF24 | opFromSyrup | `3c38276f703a61626f72743e` | `WRONG_ARITY` |  | op:abort minus last field (OP10) |
| MF25 | opFromSyrup | `3c38276f703a61626f727431342273657373696f6e20636c6f736564663e` | `WRONG_ARITY` |  | op:abort plus `f` (OP10) |
| MF26 | opFromSyrup | `3c39276f703a6c697374656e3c313127646573633a6578706f7274312b3e3c313827646573633a696d706f72742d6f626a656374322b3e3e` | `WRONG_ARITY` |  | op:listen minus last field (OP13) |
| MF27 | opFromSyrup | `3c39276f703a6c697374656e3c313127646573633a6578706f7274312b3e3c313827646573633a696d706f72742d6f626a656374322b3e312b663e` | `WRONG_ARITY` |  | op:listen plus `f` (OP13) |
| MF28 | opFromSyrup | `3c3133276f703a67632d6578706f7274735b312b5d3e` | `WRONG_ARITY` |  | op:gc-exports minus last field (OP16) |
| MF29 | opFromSyrup | `3c3133276f703a67632d6578706f7274735b312b5d5b312b5d663e` | `WRONG_ARITY` |  | op:gc-exports plus `f` (OP16) |
| MF30 | opFromSyrup | `3c3133276f703a67632d616e73776572733e` | `WRONG_ARITY` |  | op:gc-answers minus last field (OP19) |
| MF31 | opFromSyrup | `3c3133276f703a67632d616e73776572735b302b5d663e` | `WRONG_ARITY` |  | op:gc-answers plus `f` (OP19) |
| MF32 | descFromSyrup | `3c313827646573633a696d706f72742d6f626a6563743e` | `WRONG_ARITY` |  | desc:import-object minus last field (DE1) |
| MF33 | descFromSyrup | `3c313827646573633a696d706f72742d6f626a656374302b663e` | `WRONG_ARITY` |  | desc:import-object plus `f` (DE1) |
| MF34 | descFromSyrup | `3c313927646573633a696d706f72742d70726f6d6973653e` | `WRONG_ARITY` |  | desc:import-promise minus last field (DE4) |
| MF35 | descFromSyrup | `3c313927646573633a696d706f72742d70726f6d697365302b663e` | `WRONG_ARITY` |  | desc:import-promise plus `f` (DE4) |
| MF36 | descFromSyrup | `3c313127646573633a6578706f72743e` | `WRONG_ARITY` |  | desc:export minus last field (DE7) |
| MF37 | descFromSyrup | `3c313127646573633a6578706f7274302b663e` | `WRONG_ARITY` |  | desc:export plus `f` (DE7) |
| MF38 | descFromSyrup | `3c313127646573633a616e737765723e` | `WRONG_ARITY` |  | desc:answer minus last field (DE10) |
| MF39 | descFromSyrup | `3c313127646573633a616e73776572302b663e` | `WRONG_ARITY` |  | desc:answer plus `f` (DE10) |
| MF40 | descFromSyrup | `3c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a22222222222222222222222222222222222222222222222222222222222222223e` | `WRONG_ARITY` |  | desc:handoff-give minus last field (DE13) |
| MF41 | descFromSyrup | `3c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a3333333333333333333333333333333333333333333333333333333333333333663e` | `WRONG_ARITY` |  | desc:handoff-give plus `f` (DE13) |
| MF42 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555302b3e` | `WRONG_ARITY` |  | desc:handoff-receive minus last field (DE16) |
| MF43 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555302b3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e36343a9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c093e663e` | `WRONG_ARITY` |  | desc:handoff-receive plus `f` (DE16) |
| MF44 | descFromSyrup | `3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e3e` | `WRONG_ARITY` |  | desc:sig-envelope minus last field (DE19) |
| MF45 | descFromSyrup | `3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e36343a9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c09663e` | `WRONG_ARITY` |  | desc:sig-envelope plus `f` (DE19) |
| MF46 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3c313827646573633a696d706f72742d6f626a656374352b3e3e` | `WRONG_ARITY` |  | test-suite 4-field deliver |
| MF47 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e3033323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d7065657233277463703622706565722d61663e36343aabababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab3e` | `WRONG_ARITY` |  | test-suite 4-field start-session |
| MF48 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e443ff0000000000000313422456432353531395f53484132353633323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d7065657233277463703622706565722d61663e36343aabababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab3e` | `BAD_FIELD_TYPE` |  | captp-version as a Float64 |
| MF49 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3327312e30313422456432353531395f53484132353633323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d7065657233277463703622706565722d61663e36343aabababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab3e` | `BAD_FIELD_TYPE` |  | captp-version as a Symbol |
| MF50 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e31313422456432353531395f53484132353633323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d7065657233277463703622706565722d61663e36343aabababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab3e` | `UNSUPPORTED_VERSION` |  |  |
| MF51 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3422312e3020313422456432353531395f53484132353633323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d7065657233277463703622706565722d61663e36343aabababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab3e` | `UNSUPPORTED_VERSION` |  | exact comparison |
| MF52 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e3037274564323535313933323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d7065657233277463703622706565722d61663e36343aabababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab3e` | `BAD_FIELD_TYPE` |  |  |
| MF53 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e3037226564323535313933323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d7065657233277463703622706565722d61663e36343aabababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab3e` | `UNSUPPORTED_VERSION` |  | case-sensitive |
| MF54 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30313422456432353531395f53484135313233323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d7065657233277463703622706565722d61663e36343aabababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab3e` | `UNSUPPORTED_VERSION` |  |  |
| MF55 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30313422456432353531395f53484132353631226b3c3130276f6361706e2d7065657233277463703622706565722d61663e36343aabababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab3e` | `BAD_FIELD_TYPE` |  |  |
| MF56 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30313422456432353531395f5348413235365b3130277075626c69632d6b65795d3c3130276f6361706e2d7065657233277463703622706565722d61663e36343aabababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab3e` | `BAD_FIELD_TYPE` |  | gcrypt-style key |
| MF57 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30313422456432353531395f53484132353633313a000000000000000000000000000000000000000000000000000000000000003c3130276f6361706e2d7065657233277463703622706565722d61663e36343aabababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab3e` | `BAD_LENGTH` |  | 31-byte key |
| MF58 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30313422456432353531395f53484132353633333a0000000000000000000000000000000000000000000000000000000000000000003c3130276f6361706e2d7065657233277463703622706565722d61663e36343aabababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab3e` | `BAD_LENGTH` |  | 33-byte key |
| MF59 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30313422456432353531395f53484132353633323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643138226f6361706e3a2f2f706565722d612e74637036343aabababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab3e` | `BAD_LOCATOR` | `NOT_RECORD` | URI string |
| MF60 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30313422456432353531395f53484132353633323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3135276f6361706e2d7374757264797265663c3130276f6361706e2d7065657233277463703622706565722d61663e313a013e36343aabababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab3e` | `BAD_LOCATOR` | `WRONG_LABEL` | a sturdyref |
| MF61 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30313422456432353531395f53484132353633323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d706565723327544350312264663e36343aabababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab3e` | `BAD_LOCATOR` | `BAD_TRANSPORT` |  |
| MF62 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30313422456432353531395f53484132353633323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d7065657233277463703622706565722d61663e36333a0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000003e` | `BAD_LENGTH` |  | 63-byte signature |
| MF63 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30313422456432353531395f53484132353633323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d7065657233277463703622706565722d61663e663e` | `BAD_FIELD_TYPE` |  |  |
| MF64 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322322e30313422456432353531395f53484132353631226b3c3130276f6361706e2d7065657233277463703622706565722d61663e36343aabababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab3e` | `UNSUPPORTED_VERSION` |  | first faulty field wins |
| MF65 | opFromSyrup | `3c3135276f703a64656c697665722d6f6e6c793c313827646573633a696d706f72742d6f626a656374302b3e5b3132276465706f7369742d6769667433323a33333333333333333333333333333333333333333333333333333333333333333c313827646573633a696d706f72742d6f626a656374352b3e5d3e` | `BAD_FIELD_TYPE` |  | to-desc of the wrong kind |
| MF66 | opFromSyrup | `3c3135276f703a64656c697665722d6f6e6c79302b5b3132276465706f7369742d6769667433323a33333333333333333333333333333333333333333333333333333333333333333c313827646573633a696d706f72742d6f626a656374352b3e5d3e` | `BAD_FIELD_TYPE` |  | bare position |
| MF67 | opFromSyrup | `3c3135276f703a64656c697665722d6f6e6c793c313122646573633a6578706f7274302b3e5b3132276465706f7369742d6769667433323a33333333333333333333333333333333333333333333333333333333333333333c313827646573633a696d706f72742d6f626a656374352b3e5d3e` | `BAD_FIELD_TYPE` |  | String-labelled descriptor |
| MF68 | opFromSyrup | `3c3135276f703a64656c697665722d6f6e6c793c313127646573633a6578706f7274312d3e5b3132276465706f7369742d6769667433323a33333333333333333333333333333333333333333333333333333333333333333c313827646573633a696d706f72742d6f626a656374352b3e5d3e` | `OUT_OF_RANGE` |  | nested error propagates |
| MF69 | opFromSyrup | `3c3135276f703a64656c697665722d6f6e6c793c313127646573633a6578706f72743e5b3132276465706f7369742d6769667433323a33333333333333333333333333333333333333333333333333333333333333333c313827646573633a696d706f72742d6f626a656374352b3e5d3e` | `WRONG_ARITY` |  | nested error propagates |
| MF70 | opFromSyrup | `3c3135276f703a64656c697665722d6f6e6c793c313127646573633a6578706f7274302b3e7b7d3e` | `BAD_FIELD_TYPE` |  | args as a struct |
| MF71 | opFromSyrup | `3c3135276f703a64656c697665722d6f6e6c793c313127646573633a6578706f7274302b3e3c313127646573633a6578706f7274312b3e3e` | `BAD_FIELD_TYPE` |  | args not a List |
| MF72 | opFromSyrup | `3c3135276f703a64656c697665722d6f6e6c793c313127646573633a6578706f7274302b3e5b3c313127646573633a6578706f7274312d3e5d3e` | accepted |  | args contents are not validated: accepted |
| MF73 | opFromSyrup | `3c3130276f703a64656c697665723c313927646573633a696d706f72742d70726f6d697365302b3e5b35276665746368333a6162635d332b3c313827646573633a696d706f72742d6f626a656374352b3e332b3e` | `BAD_FIELD_TYPE` |  |  |
| MF74 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e303a332b3c313827646573633a696d706f72742d6f626a656374352b3e332b3e` | `BAD_FIELD_TYPE` |  |  |
| MF75 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d743c313827646573633a696d706f72742d6f626a656374352b3e332b3e` | `BAD_FIELD_TYPE` |  | answer-pos `t` |
| MF76 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d312d3c313827646573633a696d706f72742d6f626a656374352b3e332b3e` | `OUT_OF_RANGE` |  |  |
| MF77 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d393030373139393235343734303939322b3c313827646573633a696d706f72742d6f626a656374352b3e332b3e` | `OUT_OF_RANGE` |  | MAX_POSITION + 1 |
| MF78 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d4440080000000000003c313827646573633a696d706f72742d6f626a656374352b3e332b3e` | `BAD_FIELD_TYPE` |  | Float64 3.0 |
| MF79 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b66332b3e` | `BAD_FIELD_TYPE` |  | resolve-me `f` (test-suite deliver-only) |
| MF80 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3c313127646573633a6578706f7274352b3e332b3e` | `BAD_FIELD_TYPE` |  |  |
| MF81 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3c313827646573633a696d706f72742d6f626a656374352b362b3e332b3e` | `WRONG_ARITY` |  |  |
| MF82 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3c313827646573633a696d706f72742d6f626a656374352b3e322b3e` | `OUT_OF_RANGE` |  | mode 2 not allowed on deliver |
| MF83 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3c313827646573633a696d706f72742d6f626a656374352b3e302b3e` | `OUT_OF_RANGE` |  |  |
| MF84 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3c313827646573633a696d706f72742d6f626a656374352b3e342b3e` | `OUT_OF_RANGE` |  |  |
| MF85 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3c313827646573633a696d706f72742d6f626a656374352b3e743e` | `BAD_FIELD_TYPE` |  | Boolean mode |
| MF86 | opFromSyrup | `3c3130276f703a64656c69766572312b5b35276665746368333a6162635d332b3c313827646573633a696d706f72742d6f626a656374352b3e322b3e` | `BAD_FIELD_TYPE` |  | first faulty field wins |
| MF87 | opFromSyrup | `3c38276f703a61626f72743627636c6f7365643e` | `BAD_FIELD_TYPE` |  |  |
| MF88 | opFromSyrup | `3c38276f703a61626f7274313a783e` | `BAD_FIELD_TYPE` |  |  |
| MF89 | opFromSyrup | `3c39276f703a6c697374656e3c313827646573633a696d706f72742d6f626a656374312b3e3c313827646573633a696d706f72742d6f626a656374322b3e312b3e` | `BAD_FIELD_TYPE` |  |  |
| MF90 | opFromSyrup | `3c39276f703a6c697374656e3c313127646573633a6578706f7274312b3e3c313127646573633a616e73776572322b3e312b3e` | `BAD_FIELD_TYPE` |  |  |
| MF91 | opFromSyrup | `3c39276f703a6c697374656e3c313127646573633a6578706f7274312b3e66312b3e` | `BAD_FIELD_TYPE` |  |  |
| MF92 | opFromSyrup | `3c39276f703a6c697374656e3c313127646573633a6578706f7274312b3e3c313827646573633a696d706f72742d6f626a656374322b3e663e` | `BAD_FIELD_TYPE` |  | test-suite Boolean wants-partial |
| MF93 | opFromSyrup | `3c39276f703a6c697374656e3c313127646573633a6578706f7274312b3e3c313827646573633a696d706f72742d6f626a656374322b3e302b3e` | `OUT_OF_RANGE` |  |  |
| MF94 | opFromSyrup | `3c39276f703a6c697374656e3c313127646573633a6578706f7274312b3e3c313827646573633a696d706f72742d6f626a656374322b3e342b3e` | `OUT_OF_RANGE` |  |  |
| MF95 | opFromSyrup | `3c3133276f703a67632d6578706f7274735b312b322b5d5b312b5d3e` | `LIST_LENGTH_MISMATCH` |  |  |
| MF96 | opFromSyrup | `3c3133276f703a67632d6578706f7274735b5d5b312b5d3e` | `LIST_LENGTH_MISMATCH` |  |  |
| MF97 | opFromSyrup | `3c3133276f703a67632d6578706f7274735b312b5d5b302b5d3e` | `OUT_OF_RANGE` |  | zero wire-delta |
| MF98 | opFromSyrup | `3c3133276f703a67632d6578706f7274735b312d5d5b312b5d3e` | `OUT_OF_RANGE` |  |  |
| MF99 | opFromSyrup | `3c3133276f703a67632d6578706f7274735b312b5d5b393030373139393235343734303939322b5d3e` | `OUT_OF_RANGE` |  |  |
| MF100 | opFromSyrup | `3c3133276f703a67632d6578706f7274735b312b322b5d5b312b302b312b5d3e` | `OUT_OF_RANGE` |  | element checks before the length check |
| MF101 | opFromSyrup | `3c3133276f703a67632d6578706f727473312b5b312b5d3e` | `BAD_FIELD_TYPE` |  |  |
| MF102 | opFromSyrup | `3c3133276f703a67632d6578706f7274735b312b5d5b745d3e` | `BAD_FIELD_TYPE` |  |  |
| MF103 | opFromSyrup | `3c3133276f703a67632d6578706f7274735b3c313127646573633a6578706f7274312b3e5d5b312b5d3e` | `BAD_FIELD_TYPE` |  | descriptor instead of a position |
| MF104 | opFromSyrup | `3c3133276f703a67632d6578706f7274735b312b3122615d5b312d5d3e` | `BAD_FIELD_TYPE` |  | first list fully checked first |
| MF105 | opFromSyrup | `3c3133276f703a67632d616e73776572735b312b322d5d3e` | `OUT_OF_RANGE` |  |  |
| MF106 | opFromSyrup | `3c3133276f703a67632d616e73776572737b7d3e` | `BAD_FIELD_TYPE` |  |  |
| MF107 | opFromSyrup | `3c3133276f703a67632d616e73776572735b665d3e` | `BAD_FIELD_TYPE` |  | `false` is not an answer position here |
| MF108 | descFromSyrup | `3c313827646573633a696d706f72742d6f626a656374312d3e` | `OUT_OF_RANGE` |  |  |
| MF109 | descFromSyrup | `3c313927646573633a696d706f72742d70726f6d697365393030373139393235343734303939322b3e` | `OUT_OF_RANGE` |  |  |
| MF110 | descFromSyrup | `3c313127646573633a6578706f7274443ff00000000000003e` | `BAD_FIELD_TYPE` |  |  |
| MF111 | descFromSyrup | `3c313127646573633a616e73776572663e` | `BAD_FIELD_TYPE` |  |  |
| MF112 | descFromSyrup | `3c313127646573633a616e737765723122313e` | `BAD_FIELD_TYPE` |  |  |
| MF113 | descFromSyrup | `3c313727646573633a68616e646f66662d676976655b3130277075626c69632d6b65795d3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e` | `BAD_FIELD_TYPE` |  |  |
| MF114 | descFromSyrup | `3c313727646573633a68616e646f66662d6769766533313a000000000000000000000000000000000000000000000000000000000000003c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e` | `BAD_LENGTH` |  |  |
| MF115 | descFromSyrup | `3c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3231226f6361706e3a2f2f6d616368696e652d632e666f6f33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e` | `BAD_LOCATOR` | `NOT_RECORD` | URI string |
| MF116 | descFromSyrup | `3c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d7065657233277463703022663e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e` | `BAD_LOCATOR` | `BAD_DESIGNATOR` |  |
| MF117 | descFromSyrup | `3c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33333a00000000000000000000000000000000000000000000000000000000000000000033323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e` | `BAD_LENGTH` |  |  |
| MF118 | descFromSyrup | `3c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e34227365737333323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e` | `BAD_FIELD_TYPE` |  |  |
| MF119 | descFromSyrup | `3c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a1111111111111111111111111111111111111111111111111111111111111111303a33323a33333333333333333333333333333333333333333333333333333333333333333e` | `BAD_LENGTH` |  |  |
| MF120 | descFromSyrup | `3c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222237226d792d676966743e` | `BAD_FIELD_TYPE` |  | String gift-id |
| MF121 | descFromSyrup | `3c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a2222222222222222222222222222222222222222222222222222222222222222313032353a00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000003e` | `BAD_LENGTH` |  | gift-id over MAX_GIFT_ID_LENGTH |
| MF122 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766531363a0000000000000000000000000000000033323a5555555555555555555555555555555555555555555555555555555555555555302b3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e36343a9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c093e3e` | `BAD_LENGTH` |  |  |
| MF123 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444466302b3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e36343a9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c093e3e` | `BAD_FIELD_TYPE` |  |  |
| MF124 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555312d3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e36343a9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c093e3e` | `OUT_OF_RANGE` |  |  |
| MF125 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555393030373139393235343734303939322b3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e36343a9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c093e3e` | `OUT_OF_RANGE` |  |  |
| MF126 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a555555555555555555555555555555555555555555555555555555555555555534227a65726f3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e36343a9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c093e3e` | `BAD_FIELD_TYPE` |  |  |
| MF127 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555302b3c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e3e` | `BAD_FIELD_TYPE` |  | a bare give, not enveloped |
| MF128 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555302b3c313727646573633a7369672d656e76656c6f70653c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555302b3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e36343a9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c093e3e36343ae230be55b697bb39109501c94013da8aa63db82d06e57967e72b620bcc2a9c790ecbe41d35374e84f1c0bf7bcb800540bbb07d5586d003fe68b840a4839e4c0a3e3e` | `BAD_FIELD_TYPE` |  | envelope over a receive |
| MF129 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555302b3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e33323a00000000000000000000000000000000000000000000000000000000000000003e3e` | `BAD_LENGTH` |  | nested signature length |
| MF130 | descFromSyrup | `3c313727646573633a7369672d656e76656c6f70653c313127646573633a6578706f7274312b3e36343a9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c093e` | `BAD_FIELD_TYPE` |  | only give / receive may be signed |
| MF131 | descFromSyrup | `3c313727646573633a7369672d656e76656c6f706531353a3c38276f703a61626f72743122783e36343a9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c093e` | `BAD_FIELD_TYPE` |  | signed bytes instead of the record |
| MF132 | descFromSyrup | `3c313727646573633a7369672d656e76656c6f70653c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e36343a9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c093e36343a9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c093e` | `BAD_FIELD_TYPE` |  | envelope inside envelope |
| MF133 | descFromSyrup | `3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e5b37277369672d76616c5d3e` | `BAD_FIELD_TYPE` |  | gcrypt-style signature |
| MF134 | descFromSyrup | `3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e36353a00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000003e` | `BAD_LENGTH` |  |  |
| MF135 | descFromSyrup | `3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a2222222222222222222222222222222222222222222222222222222222222222313032353a00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000003e36343a9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c093e` | `BAD_LENGTH` |  | nested give error propagates |
| MF136 | descFromSyrup | `3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e36343a000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000003e` | accepted |  | signature bytes are not verified: accepted |

### TE — invalid typed values (`opToSyrup` / `descToSyrup` throw `MessageError`)

| # | call | argument | code | cause code |
|---|---|---|---|---|
| TE1 | opToSyrup | `{ type: 'op:stop', reason: 'x' }` | `UNKNOWN_OP` |  |
| TE2 | opToSyrup | `{ type: 'desc:export', position: 0 }` | `UNKNOWN_OP` |  |
| TE3 | descToSyrup | `{ type: 'op:abort', reason: 'x' }` | `UNKNOWN_DESC` |  |
| TE4 | descToSyrup | `{ type: 'desc:export', position: -1 }` | `OUT_OF_RANGE` |  |
| TE5 | descToSyrup | `{ type: 'desc:export', position: 1.5 }` | `OUT_OF_RANGE` |  |
| TE6 | descToSyrup | `{ type: 'desc:export', position: NaN }` | `OUT_OF_RANGE` |  |
| TE7 | descToSyrup | `{ type: 'desc:answer', position: 9007199254740992 }` | `OUT_OF_RANGE` |  |
| TE8 | descToSyrup | `{ type: 'desc:import-object', position: Infinity }` | `OUT_OF_RANGE` |  |
| TE9 | opToSyrup | `{ type: 'op:listen', to: { type: 'desc:export', position: 1 }, resolver: { type: 'desc:import-object', position: 2 }, listenMode: 4 }` | `OUT_OF_RANGE` |  |
| TE10 | opToSyrup | `{ type: 'op:deliver', to: { type: 'desc:export', position: 1 }, args: [], answerPos: false, resolveMe: { type: 'desc:import-object', position: 2 }, listenMode: 2 }` | `OUT_OF_RANGE` |  |
| TE11 | opToSyrup | `{ type: 'op:deliver', to: { type: 'desc:import-object', position: 1 }, args: [], answerPos: false, resolveMe: { type: 'desc:import-object', position: 2 }, listenMode: 3 }` | `BAD_FIELD_TYPE` |  |
| TE12 | opToSyrup | `{ type: 'op:deliver', to: { type: 'desc:export', position: 1 }, args: [], answerPos: -1, resolveMe: { type: 'desc:import-object', position: 2 }, listenMode: 3 }` | `OUT_OF_RANGE` |  |
| TE13 | opToSyrup | `{ type: 'op:deliver-only', to: { type: 'desc:bogus', position: 1 }, args: [] }` | `BAD_FIELD_TYPE` |  |
| TE14 | opToSyrup | `{ type: 'op:gc-exports', exportPositions: [1, 2], wireDeltas: [1] }` | `LIST_LENGTH_MISMATCH` |  |
| TE15 | opToSyrup | `{ type: 'op:gc-exports', exportPositions: [1], wireDeltas: [0] }` | `OUT_OF_RANGE` |  |
| TE16 | opToSyrup | `{ type: 'op:gc-answers', answerPositions: [1, -1] }` | `OUT_OF_RANGE` |  |
| TE17 | opToSyrup | `{ type: 'op:start-session', captpVersion: '1.1', cryptoVersion: 'Ed25519_SHA256', sessionPubkey: hex('0000000000000000000000000000000000000000000000000000000000000000'), acceptableLocation: peerLocator('tcp', 'a'), acceptableLocationSig: hex('00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000') }` | `UNSUPPORTED_VERSION` |  |
| TE18 | opToSyrup | `{ type: 'op:start-session', captpVersion: '1.0', cryptoVersion: 'Ed25519_SHA256', sessionPubkey: hex('00000000000000000000000000000000000000000000000000000000000000'), acceptableLocation: peerLocator('tcp', 'a'), acceptableLocationSig: hex('00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000') }` | `BAD_LENGTH` |  |
| TE19 | opToSyrup | `{ type: 'op:start-session', captpVersion: '1.0', cryptoVersion: 'Ed25519_SHA256', sessionPubkey: hex('0000000000000000000000000000000000000000000000000000000000000000'), acceptableLocation: { kind: 'peer', transport: 'TCP', designator: 'a', hints: false }, acceptableLocationSig: hex('00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000') }` | `BAD_LOCATOR` | `BAD_TRANSPORT` |
| TE20 | descToSyrup | `{ type: 'desc:sig-envelope', signed: { type: 'desc:export', position: 1 }, signature: hex('00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000') }` | `BAD_FIELD_TYPE` |  |
| TE21 | descToSyrup | `{ type: 'desc:handoff-give', receiverKey: hex('0000000000000000000000000000000000000000000000000000000000000000'), exporterLocation: peerLocator('tcp', 'a'), session: hex('0000000000000000000000000000000000000000000000000000000000000000'), gifterSide: hex('0000000000000000000000000000000000000000000000000000000000000000'), giftId: hex('0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000') }` | `BAD_LENGTH` |  |

### FR — frame decoder

| # | options | chunks pushed, in order (hex) | each push returns / throws | `pending` after each | note |
|---|---|---|---|---|---|
| FR1 |  | `32393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e` | [OP10] | 0 | one frame (OP10) in one chunk |
| FR2 |  | `32393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e32363a3c3133276f703a67632d6578706f7274735b312b5d5b312b5d3e` | [OP10, OP16] | 0 | two frames in one chunk |
| FR3 |  | `32`, `393a`, `3c38276f703a61626f7274313422736573`, `73696f6e20636c6f7365643e3236`, `3a3c3133276f703a67632d6578706f7274735b312b5d5b312b5d3e` | [], [], [], [OP10], [OP16] | 1, 3, 20, 2, 0 | split inside the header, inside the payload, and across frames |
| FR4 |  | empty | [] | 0 | empty chunk |
| FR5 |  | `303a` | throws `SYRUP` (cause `TRUNCATED`) | 0 | `0:`, empty payload |
| FR6 |  | `30` | [] | 1 | `0` alone is still a valid header prefix |
| FR7 |  | `3031` | throws `FRAME_SYNTAX` | 0 | `01`: leading zero |
| FR8 |  | `3a` | throws `FRAME_SYNTAX` | 0 | `:` with no digits |
| FR9 |  | `78` | throws `FRAME_SYNTAX` | 0 | `x` |
| FR10 |  | `2032393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e` | throws `FRAME_SYNTAX` | 0 | leading space |
| FR11 |  | `352b` | throws `FRAME_SYNTAX` | 0 | `5+`: a Syrup integer, not a ByteArray |
| FR12 |  | `313a74` | throws `NOT_RECORD` | 0 | `1:t`: payload is not a record |
| FR13 |  | `33303a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e74` | throws `SYRUP` (cause `TRAILING_BYTES`) | 0 | payload with a trailing byte after the record |
| FR14 |  | `32393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e31323a3c36276f703a676574312b3e` | throws `UNKNOWN_OP` | 0 | a good frame, then an unknown op in the same chunk |
| FR15 |  | `32393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e`, `31383a3c313127646573633a6578706f7274312b3e` | [OP10], throws `UNKNOWN_OP` | 0, 0 | a descriptor as a message |
| FR16 |  | `78`, `74`, `null` (through `unknown`) | throws `FRAME_SYNTAX`, the same object, the same object | 0, 0, 0 | failed decoder rethrows the same object |
| FR17 |  | `3239`, `'29:'` (through `unknown`), `3a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e` | [], `TypeError`, [OP10] | 2, 2, 0 | non-`Uint8Array` chunk on a live decoder |
| FR18 | `{ maxFrameBytes: 28 }` | `32`, `39` | [], throws `FRAME_TOO_LARGE` | 1, 1 | OP10 has a 29-byte payload |
| FR19 | `{ maxFrameBytes: 29 }` | `32393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e` | [OP10] | 0 |  |
| FR20 |  | `3136373737323137` | throws `FRAME_TOO_LARGE` | 0 | `16777217` exceeds the default maximum |
| FR21 |  | `3136373737323136` | [] | 8 | `16777216` is allowed |
| FR22 | `{ maxDepth: 3 }` | `3130323a3c3130276f703a64656c697665723c313127646573633a6578706f7274372b3e5b31332777697468647261772d67696674312278443ff8000000000000747b31226b5b312b5d7d5d302b3c313827646573633a696d706f72742d6f626a656374302b3e332b3e` | throws `SYRUP` (cause `LIMIT_DEPTH`) | 0 | OP9 nests 4 containers |
| FR23 | `{ maxDepth: 4 }` | `3130323a3c3130276f703a64656c697665723c313127646573633a6578706f7274372b3e5b31332777697468647261772d67696674312278443ff8000000000000747b31226b5b312b5d7d5d302b3c313827646573633a696d706f72742d6f626a656374302b3e332b3e` | [OP9] | 0 |  |
| FR24 | `{ maxIntegerDigits: 15 }` | `37333a3c39276f703a6c697374656e3c313127646573633a6578706f7274302b3e3c313827646573633a696d706f72742d6f626a656374393030373139393235343734303939312b3e332b3e` | throws `SYRUP` (cause `LIMIT_DIGITS`) | 0 | OP15 holds a 16-digit integer |
| FR25 |  | FR2's 61 bytes, one byte per push | `[]` ×31, `[OP10]`, `[]` ×28, `[OP16]` | 1, 2, …, 31, 0, 1, 2, …, 28, 0 | chunking independence |

### TR — descriptor traversal

| # | value | options | `collectDescriptors(value, options)` | `mapDescriptors(value, (d, i) => BigInt(i), options)` |
|---|---|---|---|---|
| TR1 | `1n` |  | `[]` | `1n` |
| TR2 | `record(symbol('desc:export'), [1n])` |  | `[{ type: 'desc:export', position: 1 }]` | `0n` |
| TR3 | `[symbol('m'), record(symbol('desc:import-object'), [1n]), [record(symbol('desc:import-promise'), [2n])], struct([['k', record(symbol('desc:export'), [3n])]]), record(symbol('desc:import-object'), [1n])]` |  | `[{ type: 'desc:import-object', position: 1 }, { type: 'desc:import-promise', position: 2 }, { type: 'desc:export', position: 3 }, { type: 'desc:import-object', position: 1 }]` | `[symbol('m'), 0n, [1n], struct([['k', 2n]]), 3n]` |
| TR4 | `struct([['b', record(symbol('desc:answer'), [5n])], [record(symbol('desc:answer'), [4n]), 'v']])` |  | `[{ type: 'desc:answer', position: 5 }, { type: 'desc:answer', position: 4 }]` | `struct([['b', 0n], [1n, 'v']])` |
| TR5 | `record(symbol('desc:error'), ['boom', record(symbol('desc:export'), [6n])])` |  | `[{ type: 'desc:export', position: 6 }]` | `record(symbol('desc:error'), ['boom', 0n])` |
| TR6 | `record(record(symbol('desc:export'), [1n]), [record(symbol('desc:export'), [2n])])` |  | `[{ type: 'desc:export', position: 1 }, { type: 'desc:export', position: 2 }]` | `record(0n, [1n])` |
| TR7 | `[record('desc:export', [1n]), record(symbol('desc:Export'), [2n])]` |  | `[]` | `[record('desc:export', [1n]), record(symbol('desc:Export'), [2n])]` |
| TR8 | `[record(symbol('desc:sig-envelope'), [record(symbol('desc:handoff-give'), [hex('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a'), record(symbol('ocapn-peer'), [symbol('tcp-testing-only'), 'a1b2c3', struct([['host', '127.0.0.1'], ['port', '4000']])]), hex('1111111111111111111111111111111111111111111111111111111111111111'), hex('2222222222222222222222222222222222222222222222222222222222222222'), hex('3333333333333333333333333333333333333333333333333333333333333333')]), hex('9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c09')])]` |  | `[{ type: 'desc:sig-envelope', signed: { type: 'desc:handoff-give', receiverKey: hex('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a'), exporterLocation: peerLocator('tcp-testing-only', 'a1b2c3', [['host', '127.0.0.1'], ['port', '4000']]), session: hex('1111111111111111111111111111111111111111111111111111111111111111'), gifterSide: hex('2222222222222222222222222222222222222222222222222222222222222222'), giftId: hex('3333333333333333333333333333333333333333333333333333333333333333') }, signature: hex('9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c09') }]` | `[0n]` |
| TR9 | `[record(symbol('desc:handoff-give'), [hex('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a'), record(symbol('ocapn-peer'), [symbol('tcp-testing-only'), 'a1b2c3', struct([['host', '127.0.0.1'], ['port', '4000']])]), hex('1111111111111111111111111111111111111111111111111111111111111111'), hex('2222222222222222222222222222222222222222222222222222222222222222'), hex('3333333333333333333333333333333333333333333333333333333333333333')])]` |  | `[{ type: 'desc:handoff-give', receiverKey: hex('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a'), exporterLocation: peerLocator('tcp-testing-only', 'a1b2c3', [['host', '127.0.0.1'], ['port', '4000']]), session: hex('1111111111111111111111111111111111111111111111111111111111111111'), gifterSide: hex('2222222222222222222222222222222222222222222222222222222222222222'), giftId: hex('3333333333333333333333333333333333333333333333333333333333333333') }]` | `[0n]` |
| TR10 | `[record(symbol('desc:export'), [1n]), record(symbol('desc:export'), [-1n])]` |  | throws `OUT_OF_RANGE` | throws `OUT_OF_RANGE` |
| TR11 | `[record(symbol('desc:export'), [])]` |  | throws `WRONG_ARITY` | throws `WRONG_ARITY` |
| TR12 | `[record(symbol('desc:sig-envelope'), [record(symbol('desc:export'), [1n]), hex('00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000')])]` |  | throws `BAD_FIELD_TYPE` | throws `BAD_FIELD_TYPE` |
| TR13 | `[[record(symbol('desc:export'), [1n])]]` | `{ maxDepth: 2 }` | throws `TOO_DEEP` | throws `TOO_DEEP` |
| TR14 | `[[record(symbol('desc:export'), [1n])]]` | `{ maxDepth: 3 }` | `[{ type: 'desc:export', position: 1 }]` | `[[0n]]` |
| TR15 | `1n` | `{ maxDepth: 0 }` | `[]` | `1n` |
| TR16 | `[]` | `{ maxDepth: 0 }` | throws `TOO_DEEP` | throws `TOO_DEEP` |
| TR17 | `[[[]], record(symbol('desc:export'), [-1n])]` | `{ maxDepth: 2 }` | throws `TOO_DEEP` | throws `TOO_DEEP` |
| TR18 | `[hex('00'), 'x', symbol('desc:export'), 1.5, false]` |  | `[]` | `[hex('00'), 'x', symbol('desc:export'), 1.5, false]` |

### SG — signatures

| # | call | key | signed bytes (hex) | signature (hex) | result |
|---|---|---|---|---|---|
| SG1 | location signature, `buildStartSession(kp(A).privateKey, LOC_T)` | A | `3c3131276d792d6c6f636174696f6e3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e3e` | `bcc04bf8dd652508d525ac7f2dcc42160bc7b985f8766e5988dca3e8bcaa848588b3634f0c9f180ebecc983a8a3fa0ab78146a07b51aefb663aae8a8a27af703` | OP3 |
| SG2 | location signature, `buildStartSession(kp(B).privateKey, LOC_T)` | B | `3c3131276d792d6c6f636174696f6e3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e3e` | `ec36ec26635508466ff35297ce4f151a5917987368964767ce129e4a839842c867df98fe6ad27d314469449b8a349c49d19581d19584d969d8029bba0ec2fd02` | `3c3136276f703a73746172742d73657373696f6e3322312e30313422456432353531395f53484132353633323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e36343aec36ec26635508466ff35297ce4f151a5917987368964767ce129e4a839842c867df98fe6ad27d314469449b8a349c49d19581d19584d969d8029bba0ec2fd023e` |
| SG3 | `signEnvelope(kp(A).privateKey, DE13)` | A | `3c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e` | `9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c09` | DE19 |
| SG4 | `signEnvelope(kp(B).privateKey, DE16)` | B | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555302b3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e36343a9cbd6fb0e79a191bee2f85de94a17624f520c12a819226584d00f296e335fb00a113b717335ddf26b15a686922b7dd153d19ded422bfc482e34f7e3665e07c093e3e` | `e230be55b697bb39109501c94013da8aa63db82d06e57967e72b620bcc2a9c790ecbe41d35374e84f1c0bf7bcb800540bbb07d5586d003fe68b840a4839e4c0a` | DE20 |
| SG5 | `signEnvelope(kp(B).privateKey, DE15)` | B | `3c313727646573633a68616e646f66662d6769766533323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d7065657233277463703122627b7d3e33323aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa33323abbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb303a3e` | `feb4c8456ce5314c20428dfad7864657e42ae2727cf6aa1621aa0e8ab37db9b8c1d3509a08c1ab75ed816845d272066a26c8fc140f239df8ffd5fe49dae75509` | DE21 |

| # | call | result |
|---|---|---|
| SV1 | `verifyStartSession(OP3)` | `true` |
| SV2 | `verifyStartSession(OP1)` | `false` |
| SV3 | `verifyStartSession({ ...OP3, acceptableLocation: peerLocator('tcp-testing-only', 'a1b2c3') })` | `false` |
| SV4 | `verifyStartSession({ ...OP3, sessionPubkey: kp(B).publicKey })` | `false` |
| SV5 | `verifyStartSession({ ...OP3, cryptoVersion: 'Ed25519' })` | `true` |
| SV6 | `verifyEnvelope(kp(A).publicKey, DE19)` | `true` |
| SV7 | `verifyEnvelope(kp(B).publicKey, DE19)` | `false` |
| SV8 | `verifyEnvelope(kp(A).publicKey, { ...DE19, signed: { ...DE13, giftId: hex('00') } })` | `false` |
| SV9 | `verifyEnvelope(kp(B).publicKey, DE20)` | `true` |
| SV10 | `verifyEnvelope(kp(A).publicKey, DE20)` | `false` |
| SV11 | `verifyEnvelope(kp(A).publicKey, DE20.signed.signedGive)` | `true` |
| SV12 | `verifyEnvelope(kp(B).publicKey, DE21)` | `true` |

### O — other behaviour

| # | expression | result | note |
|---|---|---|---|
| O1 | `decodeOp(hex('74'))` | throws `NOT_RECORD` |  |
| O2 | `decodeOp(hex('7474'))` | throws `SYRUP`, cause `TRAILING_BYTES` |  |
| O3 | `(() => { try { decodeOp(hex('7474')); } catch (e) { return e.cause instanceof SyrupError; } })()` | `true` |  |
| O4 | `decodeOp([0x74])` | `TypeError` | through `unknown` |
| O5 | `decodeOp(hex(OP10.hex), null)` | `RangeError` | through `unknown`; syrup options error |
| O6 | `decodeOp(hex(OP9.hex), { maxDepth: 3 })` | throws `SYRUP`, cause `LIMIT_DEPTH` |  |
| O7 | `encodeOp({ type: 'op:abort', reason: '\uD800' })` | throws `SYRUP`, cause `LONE_SURROGATE` |  |
| O8 | `frame({ type: 'op:abort', reason: '\uD800' })` | throws `SYRUP`, cause `LONE_SURROGATE` |  |
| O9 | `opToSyrup({ type: 'op:abort', reason: '\uD800' }).fields[0]` | `'\uD800'` | text is not validated before `encode` |
| O10 | `(() => { const v = decode(hex(OP7.hex)); return opFromSyrup(v).args === v.fields[1]; })()` | `true` |  |
| O11 | `(() => { const r = opToSyrup(OP7); return r.fields[1] === OP7.args; })()` | `true` |  |
| O12 | `Object.keys(opFromSyrup(decode(hex(OP7.hex))))` | `['type', 'to', 'args', 'answerPos', 'resolveMe', 'listenMode']` |  |
| O13 | `Object.keys(descFromSyrup(decode(hex(DE16.hex))).signedGive.signed)` | `['type', 'receiverKey', 'exporterLocation', 'session', 'gifterSide', 'giftId']` |  |
| O14 | `(() => { const o = opFromSyrup(decode(hex(OP18.hex))); return [Object.isFrozen(o), Object.isFrozen(o.exportPositions), Object.getPrototypeOf(o) === Object.prototype]; })()` | `[true, true, true]` |  |
| O15 | `(() => { const d = descFromSyrup(decode(hex(DE19.hex))); return [Object.isFrozen(d.signed), Object.getPrototypeOf(d.signature) === Uint8Array.prototype, d.signature.byteOffset, d.signature.buffer.byteLength]; })()` | `[true, true, 0, 64]` |  |
| O16 | `toHex(encode(descToSyrup({ type: 'desc:export', position: -0 })))` | `'3c313127646573633a6578706f7274302b3e'` | `-0` is emitted as `0+` |
| O17 | `Object.is(descFromSyrup(descToSyrup({ type: 'desc:export', position: -0 })).position, 0)` | `true` |  |
| O18 | `opToSyrup({ type: 'op:abort', reason: 'x', extra: 1 })` | `record(symbol('op:abort'), ['x'])` | extra properties ignored |
| O19 | `(() => { const r = descToSyrup(DE13); return [r.fields[0] !== DE13.receiverKey, r.fields[0].buffer !== DE13.receiverKey.buffer]; })()` | `[true, true]` |  |
| O20 | `toHex(descFromSyrup(descToSyrup({ ...DE13, giftId: hex('00ff00').subarray(1, 2) })).giftId)` | `'ff'` | only the bytes in the view |
| O21 | `(() => { const e = new MessageError('TOO_DEEP', 'm'); return [e.name, e.code, e.message, e.cause, e instanceof Error]; })()` | `['MessageError', 'TOO_DEEP', 'm', undefined, true]` |  |
| O22 | `(() => { const c = new Error('c'); return new MessageError('SYRUP', 'm', c).cause === c; })()` | `true` |  |
| O23 | `(() => { try { opFromSyrup(decode(hex(MF59.hex))); } catch (e) { return e.cause instanceof LocatorError; } })()` | `true` |  |
| O24 | `signEnvelope(kp(A).privateKey, DE1)` | throws `BAD_FIELD_TYPE` | through `unknown` |
| O25 | `signEnvelope(kp(A).privateKey, { ...DE13, giftId: hex('00'.repeat(1025)) })` | throws `BAD_LENGTH` |  |
| O26 | `verifyEnvelope(hex('00'), DE19)` | `CryptoError` `PUBLIC_KEY_LENGTH` |  |
| O27 | `verifyEnvelope(hex('00'), DE13)` | throws `BAD_FIELD_TYPE` | through `unknown`; envelope checked before the key |
| O28 | `verifyEnvelope(kp(A).publicKey, { ...DE19, signature: hex('00') })` | throws `BAD_LENGTH` |  |
| O29 | `buildStartSession({}, LOC_T)` | `TypeError` | through `unknown`; from `publicKeyOf` |
| O30 | `buildStartSession({}, { kind: 'peer', transport: 'TCP', designator: 'a', hints: false })` | throws `BAD_LOCATOR`, cause `BAD_TRANSPORT` | through `unknown`; location before key |
| O31 | `verifyStartSession({ ...OP3, acceptableLocationSig: hex('00') })` | throws `BAD_LENGTH` |  |
| O32 | `verifyStartSession({ ...OP3, captpVersion: '1.1' })` | throws `UNSUPPORTED_VERSION` | through `unknown` |
| O33 | `toHex(encode(myLocationRecord(peerLocator('tcp', 'd'))))` | `'3c3131276d792d6c6f636174696f6e3c3130276f6361706e2d706565723327746370312264663e3e'` |  |
| O34 | `myLocationRecord({ kind: 'peer', transport: 't', designator: '', hints: false })` | throws `BAD_LOCATOR`, cause `BAD_DESIGNATOR` |  |
| O35 | `collectDescriptors(1n, { maxDepth: -1 })` | `RangeError` |  |
| O36 | `collectDescriptors(1n, { maxDepth: 1001 })` | `RangeError` |  |
| O37 | `mapDescriptors(1n, () => 0n, null)` | `RangeError` | through `unknown` |
| O38 | `collectDescriptors([record(symbol('desc:export'), [-1n])], { maxDepth: 1.5 })` | `RangeError` | options before the walk |
| O39 | `collectDescriptors([], Object.create({ maxDepth: 0 }))` | throws `TOO_DEEP` | inherited option counts |
| O40 | `collectDescriptors([], { maxDepth: undefined })` | `[]` |  |
| O41 | `(() => { let v = []; for (let i = 1; i < 1000; i++) v = [v]; return collectDescriptors(v, { maxDepth: 1000 }); })()` | `[]` | 1000 nested lists |
| O42 | `(() => { let v = []; for (let i = 1; i < 1001; i++) v = [v]; return collectDescriptors(v, { maxDepth: 1000 }); })()` | throws `TOO_DEEP` | 1001 nested lists |
| O43 | `Object.isFrozen(collectDescriptors([]))` | `true` |  |
| O44 | `(() => { const b = hex('00'); const s = symbol('s'); const v = [b, s]; const r = mapDescriptors(v, () => 0n); return [r !== v, r[0] === b, r[1] === s, Object.isFrozen(r)]; })()` | `[true, true, true, true]` |  |
| O45 | `(() => { let n = 0; try { mapDescriptors([record(symbol('desc:export'), [1n]), record(symbol('desc:export'), [2n]), record(symbol('desc:export'), [3n])], (d, i) => { n++; if (i === 1) throw new Error('x'); return 0n; }); } catch (e) { return [n, e.message]; } })()` | `[2, 'x']` |  |
| O46 | `(() => { const seen = []; mapDescriptors([record(symbol('desc:export'), [7n])], (d, i) => { seen.push(d, i); return 0n; }); return seen; })()` | `[{ type: 'desc:export', position: 7 }, 0]` |  |
| O47 | `mapDescriptors(struct([['b', 1n], ['a', 1n]]), () => 0n).entries` | `[['b', 1n], ['a', 1n]]` | entry order kept, not sorted |
| O48 | `mapDescriptors([record(symbol('desc:export'), [1n]), record(symbol('desc:export'), [2n])], () => 'same')` | `['same', 'same']` | `fn` results are not validated |
| O49 | `createFrameDecoder({ maxFrameBytes: 0 })` | `RangeError` |  |
| O50 | `createFrameDecoder({ maxFrameBytes: 1073741825 })` | `RangeError` |  |
| O51 | `createFrameDecoder({ maxFrameBytes: 1.5 })` | `RangeError` |  |
| O52 | `createFrameDecoder({ maxFrameBytes: '16' })` | `RangeError` | through `unknown` |
| O53 | `createFrameDecoder(null)` | `RangeError` | through `unknown` |
| O54 | `createFrameDecoder({ maxDepth: 1001 })` | `RangeError` |  |
| O55 | `createFrameDecoder({ maxIntegerDigits: 0 })` | `RangeError` |  |
| O56 | `createFrameDecoder({ maxFrameBytes: 1073741824, maxDepth: 1000, maxIntegerDigits: 100000 }).pending` | `0` |  |
| O57 | `(() => { const o = { maxFrameBytes: 28 }; const d = createFrameDecoder(o); o.maxFrameBytes = 100; try { d.push(frame(OP10)); } catch (e) { return e.code; } })()` | `'FRAME_TOO_LARGE'` | options read once, at creation |
| O58 | `toHex(frame(OP10))` | `'32393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e'` | = FR1 |
| O59 | `createFrameDecoder().push(hex('00' + toHex(frame(OP10))).subarray(1))` | `[OP10]` | a view |
| O60 | `(() => { const c = frame(OP10); const d = createFrameDecoder(); d.push(c.subarray(0, 10)); c.fill(0); return d.push(frame(OP10).subarray(10)); })()` | `[OP10]` | chunks are not retained |

## Decisions

Citations: `CapTP:n` is a line of `draft-specifications/CapTP Specification.md`
at the pinned commit; "item n" is an entry of `spec/upstream-divergences.md`.

- **D1: Draft shapes only, no test-suite profile (owner).** We emit and accept
  only the Nov 2026 draft shapes: 5-field `op:start-session` (CapTP:477-482),
  `op:deliver-only` (CapTP:562-567), 5-field `op:deliver` with an Integer
  listen-mode 1 or 3 and a mandatory resolver (CapTP:584-590, 635-640), and
  `op:listen` with Integer mode 1–3 (CapTP:700-704). The older suite's 4-field
  deliver and start-session, `f` resolver, Boolean `wants-partial` and gcrypt
  lists (`captp_types.py:346-497`) are malformed (MSG-DEC-3; items 13, 18–20,
  37, 38). This rejects the lenient decodes item 18 and item 20 recommended.
  See Q1.
- **D2: Version strings (owner).** `captp-version` must be the String `"1.0"`
  exactly (CapTP:497, 518; item 15). `crypto-version` is emitted as
  `"Ed25519_SHA256"` (CapTP:499) and `"Ed25519_SHA256"` or `"Ed25519"` is
  accepted, because CapTP:521 contradicts CapTP:499 (item 14). A mismatch has
  its own code, `UNSUPPORTED_VERSION`, so the session can abort with a
  precise reason. See Q2.
- **D3: Keys and signatures are raw ByteArrays** of 32 and 64 bytes
  (CapTP:260, 283; items 37, 38). Session IDs and Public Identifiers are
  ByteArray(32) (CapTP:264, 272). Any other length is `BAD_LENGTH`.
- **D4: The location signature covers `<my-location LOC>` (owner)**, with LOC
  the `ocapn-peer` record. CapTP:508-509 says "the serialized
  `acceptable-location`"; the Implementation Guide and the test suite wrap it
  (item 17). See Q3.
- **D5: GC operations.** Plural labels only (CapTP:787-788, 804); the singular
  `op:gc-answer` that CapTP:625, 670 and 858 mention is unknown (item 23). The
  two `op:gc-exports` lists must have equal length. Duplicate positions are
  kept in order, because the session sums wire-deltas per occurrence
  (item 33). A wire-delta of 0 is `OUT_OF_RANGE`: CapTP:788 says "positive
  integers", and a zero delta can only be a bug. Export and answer positions
  may be 0 (bootstrap and IG examples). Empty lists are valid; they are
  harmless no-ops.
- **D6: Positions are safe-integer `number`s in 0..2⁵³−1.** CapTP says
  "positive integer" (CapTP:818, 823) but reserves position 0 for bootstrap
  (CapTP:826, 403) and uses answer-pos 0 (CapTP:461, IG); item 31. `number`
  rather than `bigint` because positions are table keys that a session
  allocates by counting from 0 or 1, so 2⁵³ is unreachable, and `number` keys
  are cheaper and cannot be confused with Syrup Integers. A larger wire value
  is `OUT_OF_RANGE`, never silently rounded. Wire-deltas and handoff-counts
  use the same bound.
- **D7: answer-pos is a position or `false`** (CapTP:587, 628). `true` is
  `BAD_FIELD_TYPE`.
- **D8: gift-id is any ByteArray of 0 to 1024 bytes (owner: "any ByteArray
  within a stated max").** CapTP:917-919 asks for 32 random bytes and the
  suite sends 7 (item 53). Generating 32 bytes is the handoff layer's job
  (crypto `generateGiftId`). The 1024-byte cap matches `maxSwissBytes` and
  bounds the gift table key. handoff-count is a position-like integer
  0..2⁵³−1 (CapTP:953).
- **D9: Shape, not policy.** This unit checks labels, arities, types, ranges
  and lengths only. Whether a message is allowed now, whether a position
  exists, whether a key or location is the expected one, and what to do on a
  bad signature belong to the session and handoff layers. The verify helpers
  return booleans (items 25, 30, 55, 56).
- **D10: Unknown labels are `UNKNOWN_OP` / `UNKNOWN_DESC`,** distinct from
  shape errors, so a session can tell a peer speaking another dialect from a
  corrupt message. A descriptor is never a top-level message, and the removed
  pipelining ops (`op:get`, `op:index`, `op:untag`, `op:pick`) are unknown
  (item 60).
- **D11: Locations are peer locators.** `acceptable-location` (CapTP:480
  says "Reference type", CapTP:505 says Locator; item 16) and
  `exporter-location` (CapTP:907) are `ocapn-peer` records, decoded by the
  locators contract. A sturdyref record or a URI string (IG:470) is
  `BAD_LOCATOR` (item 26).
- **D12: Only gives and receives are signed.** CapTP:878 says the signed
  field is a "captp-object", but CapTP uses envelopes only around
  `desc:handoff-give` (CapTP:921) and `desc:handoff-receive` (CapTP:963). A
  receive's `signed-give` must be an envelope over a give (CapTP:954). This
  keeps descriptor nesting constant, so parsing needs no depth limit.
- **D13: The abort reason must be a String** (CapTP:682). Item 22 suggested
  accepting anything; following the draft strictly (D1), anything else is
  `BAD_FIELD_TYPE`. The session will abort either way.
- **D14: `args` stays raw.** Its contents are neither validated nor copied;
  passable-value encoding is a later node's concern. Only `mapDescriptors`
  and `collectDescriptors` look inside, on request.
- **D15: Traversal semantics.** Every descriptor-labelled record anywhere in
  the value (including record labels and struct keys, so nothing can hide a
  reference) is an occurrence. A malformed one fails the whole call rather
  than passing as data, because a session that skipped it would miscount
  references. Envelope contents are not walked: the session translates the
  whole envelope (a handoff) as one reference. `mapDescriptors` validates
  everything before the first `fn` call, so a session never half-applies
  reference-count changes for a message it then rejects. `desc:answer` and
  bare handoff records in args are reported, not judged (item 12).
- **D16: Framing has its own header grammar; payloads use `decode`.** The
  frame is a Syrup ByteArray per message (Min 2026-04; test suite
  `netlayers/base.py:84-96`; item 49). We do not build on
  `createStreamDecoder`: its contract does not pin which `push` fails or how
  (that is in syrup's requirements), and it would accept any Syrup value as a
  frame, so its errors would need remapping anyway. A dedicated header parser
  makes `FRAME_SYNTAX` and `FRAME_TOO_LARGE` exact, rejects an oversized
  length after at most 11 bytes, and never buffers more than one frame.
  Failure semantics mirror syrup's stream decoder (stored error, no partial
  results). The default maximum is 16 MiB (item 49's suggestion, equal to
  syrup's `maxValueBytes` default); the cap 2³⁰ keeps buffers in a range Node
  can allocate.
- **D17: One error class.** `MessageError` wraps `LocatorError` and
  `SyrupError` as `cause` so that a session catches one type and still sees
  the underlying fault.
- **D18: `toSyrup` validates by the same rules as `fromSyrup`,** with
  value-level checks inside the contract even where the TS type is narrower
  (a `listenMode` of 2 on `op:deliver`, a position of `-1`), so code built
  from untrusted inputs cannot emit a message our own decoder would reject.

## Open questions

- **Q1 (owner decision, starred): no test-suite compatibility.** With D1, an
  implementation fails every `ocapn-test-suite` test at the handshake (item
  13). A compat profile would change MSG-REC-1, MSG-REC-2, MSG-DEC-3 and
  vectors MF46, MF47, MF56, MF79, MF85, MF92 and MF133.
- **Q2 (owner decision, starred): `crypto-version`.** Accepting both strings
  is the interoperable reading of CapTP:499 vs CapTP:521. If upstream settles
  on one, MSG-REC-1 (the version set) and MSG-CONST-1 / MSG-SIG-2 (the emitted
  string) change, with vectors OP1–OP3, SG1, SG2 and SV5.
- **Q3 (owner decision, starred): what the location signature covers.**
  `<my-location <ocapn-peer …>>` rather than the bare locator. If upstream
  keeps CapTP:508-509 literally, MSG-SIG-1 to MSG-SIG-3, vectors SG1, SG2,
  SV1–SV5 and OP3 change.
- **Q4: Empty gift-id.** D8 accepts a 0-byte gift-id (owner wording); item 53
  recommended non-empty. Changing it affects MSG-REC-1 and vector DE15.
- **Q5: Zero wire-delta.** D5 rejects it. If peers send it for "no change",
  MSG-REC-2 (delta) and vector MF97 change.
- **Q6: Frame size default.** Is 16 MiB right for interop (no upstream
  limit)? Affects the `maxFrameBytes` default (Contract, MSG-OPT-1) and
  vectors FR20, FR21.

### Pending corrections (found by generation 1; apply at the next revision)

Defects in this node, not owner decisions. Parked here so the locked unit
stays fresh.

- **Contract "Typed inputs" overstates:** "nothing this unit emits is rejected
  by its own decoders" holds for typed fields only. `frame()` has no size
  limit while the frame decoder defaults to 16 MiB, and `args` is never
  validated. Restate it, and state how deep `args` may nest on encode
  (encode fails near 126 levels; decode accepts 128).
- **MSG-FRAME-5:** "results do not depend on how S is split" conflicts with
  "discarding operations completed earlier in the same chunk". Restate as
  per-frame results, the failing byte and its code.
- **MSG-ERR-1:** unpinned whether `name` and `code` are own enumerable
  properties (same gap in every node); "identical objects" for `cause` is not
  observable — say class and code.
- **MSG-TYPE-1:** "the one peerFromSyrup returns" is only testable as deep
  equality.
- **MSG-FRAME-4:** passing `maxValueBytes: maxFrameBytes` to decode is not
  observable. **MSG-FRAME-7:** allocation rule is only testable heuristically.
- **MSG-WALK-5:** say whether `fn` receives extra arguments or a `this`; and
  the "not checked for duplicates" behaviour relies on syrup's `struct()` not
  rejecting duplicate keys, which syrup's contract does not state.
- **`decodeOp` with both arguments invalid:** TypeError vs RangeError order is
  inherited from syrup and not pinned here.
- **MSG-REC-2 / MSG-TYPE-2:** kind checks on typed values (non-string reason,
  non-number position) are left open.
- **Vectors:** the SV table sits under the "SG — signatures" heading; give it
  its own heading.
