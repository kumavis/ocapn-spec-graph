---
id: messages
kind: behaviour
prefix: MSG
depends: [syrup, locators, crypto]
upstream:
  - ocapn:draft-specifications/CapTP Specification.md
  - ocapn-pr277:draft-specifications/CapTP Specification.md
  - ocapn:draft-specifications/Netlayers.md
  - ocapn-test-suite:utils/captp_types.py
  - ocapn-test-suite:netlayers/base.py
---
# CapTP messages: the wire codec for operations, descriptors and stream frames

This unit is the CapTP wire codec and nothing else, for the dialect of the
CapTP draft pinned at d05fd19 (2026-08-16), which Endo, Goblins and the
ocapn-test-suite speak, extended with the `op:flush` operation of ocapn/ocapn
PR #277 (054a400). It maps between Syrup values (through the `syrup`
contract) and immutable typed TS data for the ten CapTP operations and the
seven descriptors, validating every label, arity, field type and range. It
also provides a depth-bounded traversal that finds the descriptors embedded in
message arguments, helpers that build and verify the two signed structures
(the `op:start-session` location signature and `desc:sig-envelope`), and the
framing used on stream netlayers: one Syrup ByteArray per message, with an
incremental frame decoder that hands each operation to a callback. It is pure
and stateless apart from the frame decoder's buffer. It knows nothing about
sessions, tables, promises, object identity or the JS representation of
passable application values: message arguments stay raw `SyrupValue`s, and it
never decides whether a message is allowed, or whether a key is the expected
one.

## Contract

```ts
import type { SyrupValue, SyrupList, SyrupRecord, DecodeOptions, EncodeOptions } from '../syrup/index.ts';
import type { PeerLocator } from '../locators/index.ts';
import type { PrivateKey } from '../crypto/index.ts';

// ---------- Constants (MSG-CONST-1) ----------

export declare const MAX_POSITION: 9007199254740991;   // Number.MAX_SAFE_INTEGER
export declare const MAX_GIFT_ID_LENGTH: 1024;
export declare const CAPTP_VERSION: '1.0';

// ---------- Descriptors ----------
// Every integer below is a safe integer `number` (MSG-TYPE-2).

export interface DescImportObject { readonly type: 'desc:import-object'; readonly position: number; }
export interface DescImportPromise { readonly type: 'desc:import-promise'; readonly position: number; }
export interface DescExport { readonly type: 'desc:export'; readonly position: number; }
export interface DescAnswer { readonly type: 'desc:answer'; readonly position: number; }

export interface DescHandoffGive {
  readonly type: 'desc:handoff-give';
  readonly receiverKey: Uint8Array;        // 32 bytes; a public-key structure on the wire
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
  readonly signature: Uint8Array;          // 64 bytes; a sig-val structure on the wire
}

export type TargetDesc = DescExport | DescAnswer;
export type ImportDesc = DescImportObject | DescImportPromise;
export type Descriptor =
  | DescImportObject | DescImportPromise | DescExport | DescAnswer
  | DescSigEnvelope | DescHandoffGive | DescHandoffReceive;

// ---------- Operations ----------

export interface OpStartSession {
  readonly type: 'op:start-session';
  readonly captpVersion: string;              // only '1.0' is valid (MSG-REC-2)
  readonly sessionPubkey: Uint8Array;         // 32 bytes; a public-key structure on the wire
  readonly acceptableLocation: PeerLocator;
  readonly acceptableLocationSig: Uint8Array; // 64 bytes; a sig-val structure on the wire
}
export interface OpDeliver {
  readonly type: 'op:deliver';
  readonly to: TargetDesc;
  readonly args: SyrupList;
  readonly answerPos: number | false;         // 0..MAX_POSITION
  readonly resolveMe: ImportDesc | false;
}
export interface OpAbort { readonly type: 'op:abort'; readonly reason: string; }
export interface OpListen {
  readonly type: 'op:listen';
  readonly to: TargetDesc;
  readonly resolver: ImportDesc;
  readonly wantsPartial: boolean;
}
export interface OpGet {
  readonly type: 'op:get';
  readonly receiver: TargetDesc;
  readonly fieldName: string;
  readonly newAnswerPos: number;              // 1..MAX_POSITION
}
export interface OpIndex {
  readonly type: 'op:index';
  readonly receiver: TargetDesc;
  readonly index: number;                     // 0..MAX_POSITION
  readonly newAnswerPos: number;              // 1..MAX_POSITION
}
export interface OpUntag {
  readonly type: 'op:untag';
  readonly receiver: TargetDesc;
  readonly tag: string;
  readonly newAnswerPos: number;              // 1..MAX_POSITION
}
export interface OpGcExports {
  readonly type: 'op:gc-exports';
  readonly exportPositions: readonly number[];
  readonly wireDeltas: readonly number[];     // each 1..MAX_POSITION
}
export interface OpGcAnswers { readonly type: 'op:gc-answers'; readonly answerPositions: readonly number[]; }
export interface OpFlush {
  readonly type: 'op:flush';
  readonly to: DescExport;
  readonly confirm: ImportDesc;
}

export type Op =
  | OpStartSession | OpDeliver | OpAbort | OpListen
  | OpGet | OpIndex | OpUntag | OpGcExports | OpGcAnswers | OpFlush;

// ---------- Errors ----------

export type MessageErrorCode =
  | 'NOT_RECORD' | 'UNKNOWN_OP' | 'UNKNOWN_DESC' | 'WRONG_ARITY'
  | 'BAD_FIELD_TYPE' | 'OUT_OF_RANGE' | 'BAD_LENGTH' | 'UNSUPPORTED_VERSION'
  | 'LIST_LENGTH_MISMATCH' | 'BAD_LOCATOR' | 'BAD_CRYPTO' | 'TOO_DEEP' | 'SYRUP'
  | 'FRAME_SYNTAX' | 'FRAME_TOO_LARGE';

export declare class MessageError extends Error {
  readonly name: 'MessageError';
  readonly code: MessageErrorCode;
  /** `cause` (inherited from Error) is the LocatorError, CryptoError or SyrupError
   *  behind BAD_LOCATOR / BAD_CRYPTO / SYRUP (MSG-ERR-1). */
  constructor(code: MessageErrorCode, message: string, cause?: unknown);
}

// ---------- Codec ----------

export declare function opToSyrup(op: Op): SyrupRecord;
export declare function opFromSyrup(value: SyrupValue): Op;
export declare function descToSyrup(desc: Descriptor): SyrupRecord;
export declare function descFromSyrup(value: SyrupValue): Descriptor;

/** encode(opToSyrup(op), options). */
export declare function encodeOp(op: Op, options?: EncodeOptions): Uint8Array;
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
  /** Max payload bytes of one frame. Integer 1..1073741824 (2^30). Default 268435456 (256 MiB). */
  readonly maxFrameBytes?: number;
  /** Passed to syrup decode for each payload. Integer 0..1000. Default 128. */
  readonly maxDepth?: number;
  /** Passed to syrup decode for each payload. Integer 1..100000. Default 1024. */
  readonly maxIntegerDigits?: number;
}
export interface FrameDecoder {
  /** Feeds the next chunk. Calls onOp once per operation it completes, in
   *  stream order, before returning or throwing (MSG-FRAME-5, MSG-FRAME-8). */
  push(chunk: Uint8Array): void;
  /** Bytes received but not yet delivered as part of an operation (MSG-FRAME-6). */
  readonly pending: number;
}
/** The Syrup ByteArray encoding of encodeOp(op, options): ASCII decimal length, ':', payload. */
export declare function frame(op: Op, options?: EncodeOptions): Uint8Array;
export declare function createFrameDecoder(onOp: (op: Op) => void, options?: FrameDecoderOptions): FrameDecoder;
```

Observable behaviour that the types do not show:

- **Closed world.** What this Contract and the Requirements do not state is
  outside the contract: callers must not depend on it and checks must not
  assert it (decision `closed-world-contracts`). Arguments are assumed to be
  genuine values of their declared types. The value-level faults a well-typed
  caller can still make are checked and reported: a `number` outside its
  field's range (`NaN`, `1.5`, `-1`, `2 ** 53`, 0 where the minimum is 1), a
  `Uint8Array` of the wrong length, a `captpVersion` other than `'1.0'`, and a
  `PeerLocator` the locators contract rejects. A `SyrupValue` of the wrong
  *Syrup* type in any position is inside the contract (it is what a peer
  sends), and so is a `SyrupValue` holding ill-formed strings, which only
  `encode` rejects (syrup contract, Helpers).
- **Throws.** Every failure that depends on a value, bytes or a typed field is
  a `MessageError` (`instanceof MessageError`, `instanceof Error`) whose `code`
  is fixed by the requirements; `message` is not part of the contract. Besides
  that, a function throws only:
  - `RangeError` for invalid `TraversalOptions` or `FrameDecoderOptions`
    (MSG-OPT-1), and whatever `encode` / `decode` throw for invalid
    `EncodeOptions` / `DecodeOptions` in `encodeOp`, `frame` and `decodeOp`
    (syrup contract: `RangeError`), unchanged (MSG-BYTES-1, MSG-BYTES-2);
  - `TypeError` from `decodeOp` and `FrameDecoder.push` for a `bytes` /
    `chunk` that is not a `Uint8Array`, from `createFrameDecoder` for an
    `onOp` that is not a function, and from a re-entrant `push`
    (MSG-FRAME-8, MSG-FRAME-9). A failed frame decoder throws its stored
    error instead (MSG-FRAME-8);
  - from `verifyEnvelope`, the `CryptoError` `PUBLIC_KEY_LENGTH` that
    `verifyValue` throws for a `publicKey` that is not 32 bytes, unchanged;
  - whatever `fn` throws in `mapDescriptors`, and whatever `onOp` throws in
    `push`, unchanged.

  Nothing else escapes: no `LocatorError`, `CryptoError` (except as just
  said) or `SyrupError` (they become the `cause` of a `BAD_LOCATOR`,
  `BAD_CRYPTO` or `SYRUP` `MessageError`), and no stack overflow. When an
  input has several faults, the reported one is the first in the check order
  the requirements fix.
- **Typed inputs.** `opToSyrup`, `descToSyrup`, `encodeOp`, `frame`,
  `verifyStartSession`, `signEnvelope` and `verifyEnvelope` validate their
  typed argument by MSG-ENC-1 before doing anything else. They accept objects
  this unit did not create (object literals, unfrozen objects, extra
  properties, which are ignored). The typed fields they emit are always
  accepted by this unit's decoders (MSG-ENC-3). The contents of `args` are
  not checked on encode, and whether the bytes pass a decoder's limits
  depends on the options on both sides (MSG-BYTES-3, MSG-FRAME-1).
- **Immutability and aliasing.** No function mutates its arguments. Every
  typed object returned is new and frozen (MSG-TYPE-1). Every `Uint8Array` in
  a returned typed value or Syrup value is a fresh plain copy that shares no
  memory with any argument, except that `args` and the leaves kept by
  `mapDescriptors` are passed through by reference (MSG-TYPE-1, MSG-ENC-2,
  MSG-WALK-5).
- **Resources (the NQ-1 bound).** `opFromSyrup` and `descFromSyrup` cost
  O(1 + total length of the gc lists and byte arrays they read + what
  `peerFromSyrup` and the crypto `…FromSyrup` functions cost); they never
  look inside `args`. The `toSyrup` functions cost the same in their
  argument. `encodeOp`, `decodeOp` and `frame` add what `encode` / `decode`
  cost. `collectDescriptors` and `mapDescriptors` cost O(number of nodes of
  `value` as a tree, counting each occurrence of a shared subvalue
  separately), plus the parsing of each descriptor occurrence, plus the `fn`
  calls. A frame decoder costs O(|S| + number of `push` calls) over its
  lifetime whatever the chunking, plus the `decode` and `opFromSyrup` cost of
  each completed frame; time inside `onOp` is not counted (MSG-FRAME-7).
  Recursion depth never depends on input: the traversal uses an explicit
  stack bounded by `maxDepth` (NQ-2), and descriptor parsing nests a constant
  number of records (envelope, receive, envelope, give, peer) plus the fixed
  key and signature structures. Memory bounds are checked as the syrup
  contract's Resources prose says ("How checks measure memory").
- **Determinism.** Outputs depend only on the arguments. Signing is
  deterministic (crypto contract). Struct entry order is used exactly as given
  where MSG-WALK-1 says so, and nowhere else.

## Requirements

### Constants, errors and options

- **MSG-CONST-1** `MAX_POSITION === 9007199254740991`,
  `MAX_GIFT_ID_LENGTH === 1024` and `CAPTP_VERSION === '1.0'`.
- **MSG-ERR-1** `new MessageError(code, message, cause)` is an `Error`
  subclass instance with `name === 'MessageError'`, the given `code` and
  `message`, and `cause === cause`. When `cause` is omitted or `undefined`,
  `e.cause === undefined`. Every error the requirements name is thrown as a
  `MessageError` with the named code. A `BAD_LOCATOR` error's `cause` is a
  `LocatorError` with the code the locators contract gives for the same
  input, a `BAD_CRYPTO` error's `cause` is a `CryptoError` with the code the
  crypto contract gives (`MALFORMED_STRUCTURE`), and a `SYRUP` error's
  `cause` is a `SyrupError` with the code the syrup contract gives. No other
  code carries a cause.
- **MSG-OPT-1** `TraversalOptions` and `FrameDecoderOptions` are validated as
  the syrup contract's options are: an omitted options argument, an omitted
  property or a property whose value is `undefined` means the default; any
  other value that is not a `number` with `Number.isInteger` true inside the
  documented range throws `RangeError` (`-0` means 0 where 0 is in range).
  Unknown properties are ignored. The ranges and defaults are in the contract
  comments. Options are validated before anything else in the call;
  `createFrameDecoder` validates and reads its options once, at creation, and
  validates them before `onOp`.

### Typed values

- **MSG-TYPE-1** Every typed operation or descriptor a function returns,
  including nested descriptors, is a new frozen plain object (prototype
  `Object.prototype`) whose own enumerable properties are exactly `type` and
  the field names of its row in MSG-REC-1. The gc lists (`exportPositions`,
  `wireDeltas`, `answerPositions`) are new frozen arrays. Every `Uint8Array`
  field is a new plain `Uint8Array` (prototype `Uint8Array.prototype`,
  `byteOffset === 0`, owning its whole buffer) holding a copy of exactly the
  bytes it stands for. Every `PeerLocator` deep-equals what `peerFromSyrup`
  returns for the wire value (the locators normal form). `args` is the very
  list object found in the input (`===`), neither copied nor frozen.
- **MSG-TYPE-2** *Integer fields.* A wire Integer (a `bigint`) is valid for a
  field with minimum `m` (0 or 1, by MSG-REC-2) iff `m <= i <= MAX_POSITION`;
  it becomes `Number(i)`. A typed `number` `x` is valid iff
  `Number.isSafeInteger(x) && x >= m`; it is emitted as `BigInt(x)`, so `-0`
  is valid and emitted as `0n`. `NaN`, ±`Infinity`, non-integers and values
  above `MAX_POSITION` are invalid. Invalid values are `OUT_OF_RANGE`; a wire
  value that is not a `bigint` at all is `BAD_FIELD_TYPE`.

### Records

- **MSG-REC-1** The records, their labels (Syrup Symbols: registered JS
  symbols, compared by `Symbol.keyFor` name exactly), field order and field
  kinds are exactly:

  | label = `type` | fields, in wire order: `name` kind |
  |---|---|
  | `op:start-session` | `captpVersion` version; `sessionPubkey` pubkey; `acceptableLocation` peer; `acceptableLocationSig` sig |
  | `op:deliver` | `to` desc(export, answer); `args` args; `answerPos` position-or-false; `resolveMe` desc-or-false(import-object, import-promise) |
  | `op:abort` | `reason` text |
  | `op:listen` | `to` desc(export, answer); `resolver` desc(import-object, import-promise); `wantsPartial` bool |
  | `op:get` | `receiver` desc(export, answer); `fieldName` text; `newAnswerPos` positive |
  | `op:index` | `receiver` desc(export, answer); `index` position; `newAnswerPos` positive |
  | `op:untag` | `receiver` desc(export, answer); `tag` text; `newAnswerPos` positive |
  | `op:gc-exports` | `exportPositions` list(position); `wireDeltas` list(positive) |
  | `op:gc-answers` | `answerPositions` list(position) |
  | `op:flush` | `to` desc(export); `confirm` desc(import-object, import-promise) |
  | `desc:import-object` | `position` position |
  | `desc:import-promise` | `position` position |
  | `desc:export` | `position` position |
  | `desc:answer` | `position` position |
  | `desc:sig-envelope` | `signed` desc(*A*); `signature` sig |
  | `desc:handoff-give` | `receiverKey` pubkey; `exporterLocation` peer; `session` bytes(32); `gifterSide` bytes(32); `giftId` bytes(0..1024) |
  | `desc:handoff-receive` | `receivingSession` bytes(32); `receivingSide` bytes(32); `handoffCount` position; `signedGive` desc(sig-envelope) with *A* = {handoff-give} |

  The first ten rows are the *operations*, the last seven the
  *descriptors*. In desc(…) the names abbreviate the descriptor labels
  (`export` is `desc:export`, and so on). *A*, the set a sig-envelope's
  `signed` may be, is {handoff-give, handoff-receive}, except for the envelope
  in a receive's `signedGive`, where it is {handoff-give}. So an envelope over
  a receive can only hold an envelope over a give, and nesting is bounded.
  `op:listen` is the one row with two accepted arities on decode (MSG-DEC-1
  step 3); every typed `op:listen` is emitted with all three fields.
- **MSG-REC-2** The field kinds. Each is checked in the order written, and
  the first failure is thrown. "Decode" is the check on a `SyrupValue` `v`;
  "typed" the check on the typed property `x` (MSG-ENC-1).

  | kind | decode: accepted `v` → typed value | typed: accepted `x` → wire value |
  |---|---|---|
  | version | not a `string` → `BAD_FIELD_TYPE`; not `=== '1.0'` → `UNSUPPORTED_VERSION`; → `v` | not `=== '1.0'` → `UNSUPPORTED_VERSION`; → `x` |
  | text | not a `string` → `BAD_FIELD_TYPE`; → `v` | → `x` |
  | bool | not a `boolean` → `BAD_FIELD_TYPE`; → `v` | → `x` |
  | bytes(n) / bytes(lo..hi) | not a `Uint8Array` → `BAD_FIELD_TYPE`; length ≠ n (or outside lo..hi) → `BAD_LENGTH`; → copy | `byteLength` wrong → `BAD_LENGTH`; → copy |
  | pubkey | `publicKeyFromSyrup(v)`; a `CryptoError` → `BAD_CRYPTO` (cause it); → the 32 bytes it returns | `byteLength` ≠ 32 → `BAD_LENGTH`; → `publicKeyToSyrup(x)` |
  | sig | `signatureFromSyrup(v)`; a `CryptoError` → `BAD_CRYPTO` (cause it); → the 64 bytes it returns | `byteLength` ≠ 64 → `BAD_LENGTH`; → `signatureToSyrup(x)` |
  | peer | `peerFromSyrup(v)`; a `LocatorError` → `BAD_LOCATOR` (cause it) | `peerToSyrup(x)`; a `LocatorError` → `BAD_LOCATOR` (cause it) |
  | position / positive | MSG-TYPE-2 with m = 0 / m = 1 | MSG-TYPE-2 |
  | position-or-false | `v === false` → `false`; otherwise as position (so `true` → `BAD_FIELD_TYPE`) | `x === false` → `false`; otherwise as position |
  | list(k) | not a List (`!isList(v)`) → `BAD_FIELD_TYPE`; then each element in index order by kind k; → new frozen array | each element in index order by kind k; → new frozen array |
  | args | not a List → `BAD_FIELD_TYPE`; → `v` itself; elements are not examined | → `x` itself |
  | desc(D) | not a record, or its label is not a symbol whose name is in D → `BAD_FIELD_TYPE`; then MSG-DEC-1 steps 3–5 on that descriptor's row, errors propagating unchanged | MSG-ENC-1 on that descriptor's row, errors propagating unchanged |
  | desc-or-false(D) | `v === false` → `false`; otherwise as desc(D) (so `true` → `BAD_FIELD_TYPE`) | `x === false` → `false`; otherwise as desc(D) |

  A public key or signature is never `BAD_LENGTH` on decode: every fault in
  its structure, the length of `q`, `r` or `s` included, is the crypto
  contract's `MALFORMED_STRUCTURE`, reported as `BAD_CRYPTO`.

### Decoding

- **MSG-DEC-1** `opFromSyrup(v)` applies these checks in order and throws the
  first failure:
  1. `v` is not a record (`!isRecord(v)`) → `NOT_RECORD`;
  2. the label is not a symbol whose name is one of the ten operation labels
     → `UNKNOWN_OP`. This includes String labels, labels that are records,
     operations this unit does not define (`op:deliver-only`, `op:pick`,
     `op:gc-export`, …), and every descriptor label: a descriptor is never a
     message;
  3. `fields.length` differs from the row's field count → `WRONG_ARITY`,
     except that an `op:listen` with 2 fields is accepted as if a third field
     `false` followed (so `wantsPartial` is `false`);
  4. each field, in wire order, by its kind (MSG-REC-2);
  5. for `op:gc-exports` only: `exportPositions.length !==
     wireDeltas.length` → `LIST_LENGTH_MISMATCH` (so element errors in either
     list win over a length mismatch).

  It returns the typed operation with `type` equal to the label's name.
- **MSG-DEC-2** `descFromSyrup(v)` is MSG-DEC-1 over the descriptor rows, with
  `UNKNOWN_DESC` in step 2 (so every operation label is `UNKNOWN_DESC`). A
  top-level `desc:sig-envelope` uses *A* = {handoff-give, handoff-receive}.
- **MSG-DEC-3** Nothing is defaulted, coerced or tolerated beyond the
  two-field `op:listen`: arity is exact, no field may be omitted or added, and
  the November 2026 draft shapes are rejected like any other malformed record
  (5-field `op:deliver` with a listen-mode, 5-field `op:start-session` with a
  crypto-version, raw ByteArray keys and signatures, `op:deliver-only`), and
  so is the Endo draft's `op:flush` with a bare position as its first field.
  Positions may be 0 in every `position` field. Duplicate positions in gc
  lists are kept, in order. Empty gc lists are valid.

### Encoding typed values

- **MSG-ENC-1** `opToSyrup(x)` validates and converts each field of the row of
  `x.type`, in wire order, by the typed column of its kind (MSG-REC-2), then,
  for `op:gc-exports`, throws `LIST_LENGTH_MISMATCH` if the list lengths
  differ. The first failure is thrown. `descToSyrup(x)` is the same over the
  descriptor rows.
- **MSG-ENC-2** On success it returns `record(symbol(x.type), fields)`, built
  with the syrup contract's helpers, where each field is the wire value from
  MSG-REC-2: Integers as `bigint`, byte arrays as fresh copies, keys and
  signatures as the crypto `…ToSyrup` functions return them, peers as
  `peerToSyrup` returns them, nested descriptors as nested records built the
  same way, gc lists as new frozen arrays of `bigint`, and `args` as the very
  array object given (so `opToSyrup(x).fields[1] === x.args`). Neither
  function examines or validates the contents of `args`.
- **MSG-ENC-3** *Normal form.* For every `x` that `opToSyrup` (or
  `descToSyrup`) accepts, `opFromSyrup(opToSyrup(x))` (or the descriptor
  equivalent) succeeds; its result is the normal form NF(x). Every builder in
  this unit that returns a typed value returns the normal form of what it
  built.

### Bytes

- **MSG-BYTES-1** `encodeOp(op, options)` returns `encode(opToSyrup(op),
  options)`, in that order, so a `MessageError` from `opToSyrup` comes before
  `encode`'s `RangeError` for invalid options; both propagate unchanged. A `SyrupError`
  from `encode` (for example a lone surrogate in a text field or in `args`,
  excess depth inside `args`, or `LIMIT_SIZE`) is thrown as `SYRUP` with that
  cause.
- **MSG-BYTES-2** `decodeOp(bytes, options)` calls `decode(bytes, options)`.
  Its `RangeError` and `TypeError` propagate unchanged; a `SyrupError` is
  thrown as `SYRUP` with that cause. It then returns `opFromSyrup` of the
  value.
- **MSG-BYTES-3** *Limits on both sides.* `encode` and `decode` count depth
  the same way, with the operation record at depth 1 and the `args` list at
  depth 2, so the containers inside `args` may nest down to depth
  `maxDepth` (by default 126 levels below the `args` list) on encode and on
  decode alike (O63–O66). Hence `decodeOp(encodeOp(op, e), d)` succeeds
  whenever `d.maxDepth ≥ e.maxDepth`, `d.maxValueBytes ≥ e.maxOutputBytes`
  (each with its default when omitted) and no decimal run in the encoding is
  longer than `d.maxIntegerDigits`. The typed fields never exceed 16 digits;
  only an Integer inside `args` can (O75).

### Round trips

- **MSG-RT-1** For every `v` that `opFromSyrup` (or `descFromSyrup`) accepts,
  `encode(opToSyrup(opFromSyrup(v)))` (or the descriptor equivalent) is
  byte-identical to `encode(v)`, except for a two-field `op:listen`, which is
  re-encoded with a third field `f` (O68). Hence for every byte string `b`
  that `decodeOp` accepts and that is not a two-field `op:listen`,
  `encodeOp(decodeOp(b))` is byte-identical to `b`.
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
  symbol whose name is exactly one of the seven descriptor labels is a
  *descriptor occurrence*. It is parsed by `descFromSyrup`, and its children
  are not walked: the contents of a `desc:sig-envelope` (the signed give or
  receive, the give inside a receive, the key and signature structures) and
  the position integers are never separate occurrences. Every other record (a
  String label, any other symbol such as `desc:error`, `desc:Export` or
  `ocapn-peer`) is an ordinary container. Each occurrence counts separately,
  so a position that appears k times yields k occurrences. A handoff-give or
  handoff-receive outside an envelope is an occurrence like any other; this
  unit does not judge where a descriptor may appear.
- **MSG-WALK-3** *Checks.* When the walk reaches a container it first checks
  its depth: depth > `maxDepth` → `TOO_DEEP`. Then, if the container is a
  descriptor occurrence, any error `descFromSyrup` throws for it is thrown
  unchanged: a descriptor-labelled record with an invalid shape fails the
  whole call, it is never treated as data. Leaves are not depth-checked, so
  with `maxDepth: 0` a leaf `value` succeeds and a container fails. The first
  failure in walk order is thrown.
- **MSG-WALK-4** `collectDescriptors(value, options)` returns a new frozen
  array of the typed descriptors of all occurrences, in walk order
  (MSG-TYPE-1 applies to each).
- **MSG-WALK-5** `mapDescriptors(value, fn, options)` first completes the
  whole walk and its checks exactly as `collectDescriptors` does; if that
  throws, `fn` is never called. Then it calls `fn(dᵢ, i)` once for each
  occurrence i = 0, 1, … in walk order, where dᵢ is what
  `collectDescriptors` would return at index i. If `fn` throws, the error
  propagates unchanged and no further call is made. Finally it returns `value`
  rebuilt: each occurrence is replaced by `fn`'s return value for it (which
  is neither validated nor walked); each other list is a new frozen array of
  its rebuilt children; each other struct is `struct(entries)` of its rebuilt
  keys and values in the same entry order (the syrup contract's `struct`
  neither sorts nor rejects duplicate keys, so neither does this, O47); each
  other record is `record(label, fields)` of its rebuilt label and fields;
  every leaf is returned as the same value (`===`, so byte arrays and symbols
  are shared, not copied). Every container is rebuilt even if it holds no
  occurrence.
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
  `{ type: 'op:start-session', captpVersion: '1.0', sessionPubkey: pk, acceptableLocation: location, acceptableLocationSig: sig }`.
- **MSG-SIG-3** `verifyStartSession(op)` validates `op` as `opToSyrup` does
  (throwing its `MessageError`). Then it returns `false` if
  `isValidPublicKey(op.sessionPubkey)` is false (a small-order or
  mixed-order key, a non-canonical encoding or one not on the curve: crypto
  contract), and otherwise
  `verifyValue(op.sessionPubkey, myLocationRecord(op.acceptableLocation), op.acceptableLocationSig)`.
  It never throws for an op that passes validation. It does not check that
  the location or key is the one the caller expected.
- **MSG-SIG-4** `signEnvelope(privateKey, signed)` computes
  `r = descToSyrup(signed)` (its `MessageError`s propagate) and
  `sig = signValue(privateKey, r)`, and returns the normal form of
  `{ type: 'desc:sig-envelope', signed, signature: sig }`. Signing a receive
  does not verify the give envelope inside it.
- **MSG-SIG-5** `verifyEnvelope(publicKey, envelope)` validates `envelope` as
  `descToSyrup` does, then returns
  `verifyValue(publicKey, descToSyrup(envelope.signed), envelope.signature)`.
  So the `publicKey` argument is checked by the crypto contract only after
  the envelope (`CryptoError` `PUBLIC_KEY_LENGTH`). It verifies the outer
  signature only; for a receive, verifying its `signedGive` is a separate
  call. It relies on `verify`, which returns `false` for the 8 small-order
  keys but accepts a mixed-order key (SV16); this unit never calls
  `isValidPublicKey` on a handoff's `receiverKey` or on the `publicKey`
  argument. Validating a key when it is first received there is the session
  and handoff layers' job, outside this node.
- **MSG-SIG-6** In both signed structures the signed bytes are the canonical
  Syrup encoding of the inner record. By MSG-RT-1 they equal the encoding of
  that record as it arrived on the wire, so verifying a decoded value checks
  the signature over exactly the bytes the signer signed.

### Stream framing

- **MSG-FRAME-1** `frame(op, options)` returns the ASCII decimal digits of `n`
  (no leading zeros), byte `3a` (`:`), then `p`, where
  `p = encodeOp(op, options)` and `n = p.length`; this is `encode(p)`.
  Errors are those of `encodeOp`, so `n ≤ maxOutputBytes` (default
  268435456) and a frame is at most `maxOutputBytes` + 10 bytes long by
  default. A frame decoder accepts the frame's header iff
  `n ≤ maxFrameBytes`, so every frame that `frame(op)` returns with the
  default options passes the size check of `createFrameDecoder(onOp)` with
  the default options, and in general iff `n ≤ maxFrameBytes`; its payload is
  then decoded as MSG-FRAME-4 says (MSG-BYTES-3 covers depth and digits).
- **MSG-FRAME-2** *Grammar.* A frame decoder's input S (MSG-FRAME-5) is a
  sequence of frames. A frame is a header followed by N payload bytes. A
  header is one or more ASCII digits followed by `:`; the digits are `0`, or a
  digit `1`–`9` followed by any digits; N is their decimal value.
- **MSG-FRAME-3** *Header errors*, raised at the byte that reveals them, in
  this order at that byte: a byte that is neither a digit nor `:` →
  `FRAME_SYNTAX` (this includes whitespace, `+`, `"` and every other Syrup
  type marker); `:` with no digit before it → `FRAME_SYNTAX`; a digit after a
  first digit `0` → `FRAME_SYNTAX`; a digit after which N >
  `maxFrameBytes` → `FRAME_TOO_LARGE`. A header therefore has at most one
  digit more than `maxFrameBytes` has, plus the `:`: 10 bytes by default and
  never more than 11.
- **MSG-FRAME-4** *Payload.* When the payload's last byte arrives (or at the
  `:` when N = 0), the payload is decoded with syrup `decode`, using the
  decoder's `maxDepth` and `maxIntegerDigits` and with `maxValueBytes` set to
  syrup's maximum, 2^52: the frame limit has already bounded the payload, so
  `maxFrameBytes` plays no part in the payload decode. A length prefix inside
  the payload that runs past the payload's end is therefore `SYRUP` with cause
  code `TRUNCATED` whatever `maxFrameBytes` is (the stream `2:9:` gives
  `TRUNCATED`), with two exceptions that follow from syrup's own rules, both
  checked before availability: a declared length that ends beyond 2^52 bytes
  (SYRUP-DEC-2) is `SYRUP` with cause code `LIMIT_SIZE` (the stream
  `18:99999999999999999:` gives `LIMIT_SIZE`), and so is a string or symbol
  whose declared length exceeds syrup's fixed limit of 536870888 bytes
  (SYRUP-DEC-7): the stream `10:999999999"` gives `LIMIT_SIZE`, while
  `10:999999999:` (a byte array) and `10:536870888"` give `TRUNCATED`. A
  `SyrupError` is thrown as `SYRUP` with that cause (an empty payload is
  `SYRUP` with cause code `TRUNCATED`; bytes after the record are
  `TRAILING_BYTES`). The value is then passed to `opFromSyrup`, whose
  `MessageError` is thrown unchanged. Otherwise the operation is the frame's
  result. The byte at which MSG-FRAME-3 or this requirement raises an error is
  that frame's *trigger index* T; the first frame of S with an error is S's
  *fault*.
- **MSG-FRAME-5** *Delivery.* A `push` call *accepts* its chunk when it gets
  past the checks of MSG-FRAME-8 (not failed), MSG-FRAME-9 (not re-entrant)
  and the argument check (a `Uint8Array`). S is the concatenation of the
  accepted chunks, in call order, each with the bytes it had when `push` was
  called; `push` keeps no reference to `chunk`, and mutating it afterwards
  (or from inside `onOp`) has no effect. After the checks, `push` appends the
  chunk to S and then repeats: if the next undelivered frame of S is complete
  and yields an operation, it delivers it by calling `onOp(op)` (the return
  value is ignored; the op counts as delivered when `onOp` is called with it,
  and no op is delivered twice); otherwise, if S has a fault whose trigger
  byte is in S, it fails (MSG-FRAME-8); otherwise it returns `undefined`. A
  `Buffer` or other subclass is accepted, and only the bytes in the view
  count. Delivered operations meet MSG-TYPE-1.
- **MSG-FRAME-6** *`pending`* is |S| − E, where E is the end index of the last
  delivered frame (0 if none); it is 0 before any push. |S| grows by a chunk's
  whole length when it is accepted, and E moves to a frame's end just before
  `onOp` is called with its operation. So during `onOp`, `pending` counts the
  bytes after the frame being delivered; after a `push` that returns, it is
  the length of the unfinished frame buffered; a `push` that throws
  `TypeError` or rethrows a stored error leaves it unchanged; and after the
  failing push it counts the faulty frame and everything after it, and never
  changes again. On a decoder that has not failed, `pending > 0` at end of
  stream means a truncated frame (or frames an `onOp` exception left
  undelivered); the caller decides what to do.
- **MSG-FRAME-7** *Resources.* The total time of all `push` calls on one
  decoder, not counting time inside `onOp`, is O(|S| + number of calls) plus
  the payload decoding of MSG-FRAME-4, whatever the chunking: feeding S one
  byte per call is linear. After a `push` that returns, `pending` ≤ 11 +
  `maxFrameBytes`, and a decoder that has not failed holds O(`pending`) bytes
  of buffer memory between calls; a payload buffer is never allocated from
  the declared length ahead of the bytes arriving. A failed decoder holds
  O(1) bytes besides its stored error, however large `pending` is. Checks
  measure memory as the syrup contract's Resources prose says, with the cases
  of table R. This is the NQ-1 scaling target for framing.
- **MSG-FRAME-8** *Failure.* When `push` fails, it throws the fault's
  `MessageError` in the same call that delivered the operations before it, so
  the failing push is the one that accepts byte T, unless an `onOp` exception
  kept that push from reaching it (MSG-FRAME-9). After that the decoder is
  *failed*: every later `push` throws the identical error object (`===`)
  first, whatever its argument, without examining it, and never calls
  `onOp`. On a decoder that has not failed, a `chunk` that is not
  `instanceof Uint8Array` throws `TypeError`; it does not fail the decoder,
  accepts nothing and changes no state, so later pushes behave as if the call
  had not been made.
- **MSG-FRAME-9** *`onOp` throws; re-entrancy.* If an `onOp` call throws,
  `push` propagates the thrown value unchanged (whatever it is, a
  `MessageError` included) and does nothing more. The operation passed to
  that call counts as delivered. The decoder is not failed and stays usable;
  the bytes of S after that frame, the rest of the current chunk included,
  stay in S, undelivered and possibly not yet examined, and the next `push`
  that accepts a chunk (an empty chunk is enough) continues from there as
  MSG-FRAME-5 says. This is the only case in which a fault is thrown by a
  later `push` than the one that accepted byte T. While a `push` is running
  (from inside one of its `onOp` calls, directly or through other calls), a
  `push` on the same decoder throws `TypeError`, accepts nothing, delivers
  nothing and changes no state; this check comes after the failed check and
  before the argument check. Reading `pending`, and using other decoders, is
  allowed inside `onOp`.
- **MSG-FRAME-10** *Split independence.* Push any byte sequence B to a fresh
  decoder (with any options) split into any chunks, empty ones allowed, every
  `onOp` call returning normally. For every split, the operations passed to
  `onOp` are the same (those of the frames before the fault, or of every
  complete frame if B has no fault), and a `push` throws a `MessageError` iff
  B has a fault, the first one with the same `code` (and, for `SYRUP`, the
  same cause code). The split decides only which `push` does what: the
  operation of the frame ending at index e is delivered by the `push` whose
  chunk holds byte e − 1, and the error is thrown by the `push` whose chunk
  holds byte T (FR14/FR15, FR26/FR27, FR25).

### Resources

- **MSG-RES-1** The NQ-1 scaling tests for this unit cover, at n and 8n: a
  frame decoder fed a stream of n bytes one byte per `push`, and in chunks;
  `opFromSyrup` on `op:gc-exports` and `op:gc-answers` with n entries per
  list; and `collectDescriptors` / `mapDescriptors` on `args` with n
  descriptor occurrences in one list and on lists nested n deep (n ≤ 1000,
  with `maxDepth: 1000`). Each costs time linear in n (Contract,
  Resources). Time is measured as the syrup contract's Resources prose says.

## Vectors

Notation:

- `hex('…')` is a test-side helper returning a plain `Uint8Array` from hex
  digits; `toHex(bytes)` is its inverse, with lower-case digits.
- `symbol`, `struct`, `record`, `encode`, `decode` and `SyrupError` are from
  the syrup contract (`symbol(n)` is `Symbol.for(n)`), `peerLocator`,
  `peerToSyrup` and `LocatorError` from the locators contract, and
  `keyPairFromSeed`, `verifyValue`, `CryptoError`, `publicKeyToSyrup` and
  `signatureToSyrup` from the crypto contract.
- `A` and `B` name the seeds
  `0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20` and
  `9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60` (RFC 8032
  TEST 1). `kp(A)` is `keyPairFromSeed(hex(A))`. Their public keys are
  `79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad049664` and
  `d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a`.
- `LOC_T` is
  `peerLocator('tcp-testing-only', 'a1b2c3', [['host', '127.0.0.1'], ['port', '4000']])`.
- In a hex cell, `{X}` stands for the hex of X: a named constant of table K,
  or the hex column of row X (OP, DE, MF rows; for SG2 its result column).
  Expanding every `{X}` gives the full hex string.
- In an expression cell, a row ID such as `OP3` or `DE19` stands for that
  row's typed value (for SG2, the operation the call returns), `hexOf('X')`
  for `hex` of the expansion of `{X}` (for an FR row, its chunks
  concatenated), and `nest(k)` for k nested lists around
  an empty list (`nest(0)` is `[]`, `nest(1)` is `[[]]`). `{ ...OP3, x: v }`
  is ordinary JS spread.
- "deep-equals" is `assert.deepStrictEqual`. "throws `CODE`" means throws a
  `MessageError` with that `code`; "cause `X`" means its `cause` has `code`
  `X` (a `LocatorError` for `BAD_LOCATOR`, a `CryptoError` for `BAD_CRYPTO`,
  a `SyrupError` for `SYRUP`). "Through `unknown`" means the argument is cast
  so that it type-checks; the call is still inside the contract where the
  Contract prose says so (a runtime kind check that throws `TypeError`, or an
  options check).

How they were checked: every hex string, signature and expected result below
was computed by self-contained scripts on Node v22.23.5 (a transcription of
this node's rules over minimal re-implementations of the syrup, locators and
crypto contracts, with `node:crypto` for Ed25519), then extracted back out of
this file by a script and every row re-evaluated. Independently, every hex
string was decoded and re-encoded byte-identically by the ocapn-test-suite's
`contrib/syrup.py`, every SG signature was recomputed with Python
`cryptography` (OpenSSL), and the K structures were compared with the
d05fd19 Cryptography section. The mixed-order key of SV14–SV16 is A + Z5 (Z5
is the crypto node's order-8 point), with signatures chosen so that
k ≡ 0 mod 8: OpenSSL's cofactorless verification accepts them. The `op:flush`
rows (OP30, OP31, MF149–MF155, TE29) were built with the syrup unit's
`record`, `symbol` and `encode`, extracted back out of this file and
re-evaluated against a transcription of MSG-DEC-1 and MSG-REC-2, and decoded
and re-encoded byte-identically by `contrib/syrup.py`. Every vector is
self-contained.

Row checks:

- **OP** rows: `opFromSyrup(decode(hex(h)))` and `decodeOp(hex(h))`
  deep-equal the typed value and meet MSG-TYPE-1; `toHex(encode(opToSyrup(t)))`
  and `toHex(encodeOp(t))` equal `h`; `frame(t)` is `encode(hex(h))`.
- **DE** rows: the same with `descFromSyrup` / `descToSyrup`, and
  `collectDescriptors(decode(hex(h)))` deep-equals `[t]`.
- **MF** rows: the function applied to `decode(hex(input))` throws the code
  (or, for "accepted", returns). For `opFromSyrup` rows, `decodeOp(hex(input))`
  behaves the same. Each input is canonical Syrup, so `decode` succeeds.
- **TE** rows: the call throws the code; for `opToSyrup` rows `encodeOp` and
  `frame` throw the same.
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

### K — named constants

| name | hex | what it encodes |
|---|---|---|
| `PK_A` | `5b3130277075626c69632d6b65795b33276563635b352763757276653727456432353531395d5b3527666c616773352765646473615d5b31277133323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496645d5d5d` | the public-key structure of `kp(A).publicKey` |
| `PK_B` | `5b3130277075626c69632d6b65795b33276563635b352763757276653727456432353531395d5b3527666c616773352765646473615d5b31277133323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a5d5d5d` | the public-key structure of `kp(B).publicKey` |
| `LOC_T` | `3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e` | `peerToSyrup(LOC_T)` |
| `SIG_AB` | `5b37277369672d76616c5b352765646473615b31277233323aabababababababababababababababababababababababababababababababab5d5b31277333323aabababababababababababababababababababababababababababababababab5d5d5d` | the sig-val structure of `hex('ab'.repeat(64))` |

### OP — valid operations

| # | typed value | hex | note |
|---|---|---|---|
| OP1 | `{ type: 'op:start-session', captpVersion: '1.0', sessionPubkey: kp(A).publicKey, acceptableLocation: peerLocator('tcp', 'peer-a'), acceptableLocationSig: hex('ab'.repeat(64)) }` | `3c3136276f703a73746172742d73657373696f6e3322312e30{PK_A}3c3130276f6361706e2d7065657233277463703622706565722d61663e{SIG_AB}3e` | start-session; arbitrary (not valid) signature bytes; `f` hints |
| OP2 | `{ type: 'op:start-session', captpVersion: '1.0', sessionPubkey: kp(B).publicKey, acceptableLocation: peerLocator('onion', 'wy46gxdweyqn5m7ntzwlxinhdia2jjanlsh37gxklwhfec7yxqr4k3qd'), acceptableLocationSig: hex('00'.repeat(64)) }` | `3c3136276f703a73746172742d73657373696f6e3322312e30{PK_B}3c3130276f6361706e2d7065657235276f6e696f6e35362277793436677864776579716e356d376e747a776c78696e68646961326a6a616e6c7368333767786b6c77686665633779787172346b337164663e5b37277369672d76616c5b352765646473615b31277233323a00000000000000000000000000000000000000000000000000000000000000005d5b31277333323a00000000000000000000000000000000000000000000000000000000000000005d5d5d3e` | start-session, onion location |
| OP3 | `{ type: 'op:start-session', captpVersion: '1.0', sessionPubkey: kp(A).publicKey, acceptableLocation: LOC_T, acceptableLocationSig: hex('bcc04bf8dd652508d525ac7f2dcc42160bc7b985f8766e5988dca3e8bcaa848588b3634f0c9f180ebecc983a8a3fa0ab78146a07b51aefb663aae8a8a27af703') }` | `3c3136276f703a73746172742d73657373696f6e3322312e30{PK_A}{LOC_T}5b37277369672d76616c5b352765646473615b31277233323abcc04bf8dd652508d525ac7f2dcc42160bc7b985f8766e5988dca3e8bcaa84855d5b31277333323a88b3634f0c9f180ebecc983a8a3fa0ab78146a07b51aefb663aae8a8a27af7035d5d5d3e` | start-session built by `buildStartSession` (SG1) |
| OP4 | `{ type: 'op:deliver', to: { type: 'desc:export', position: 0 }, args: [symbol('deposit-gift'), hex('33'.repeat(32)), record(symbol('desc:import-object'), [5n])], answerPos: false, resolveMe: false }` | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b3132276465706f7369742d6769667433323a33333333333333333333333333333333333333333333333333333333333333333c313827646573633a696d706f72742d6f626a656374352b3e5d66663e` | the CapTP `deposit-gift` example: no answer, no resolver |
| OP5 | `{ type: 'op:deliver', to: { type: 'desc:answer', position: 5 }, args: [], answerPos: false, resolveMe: false }` | `3c3130276f703a64656c697665723c313127646573633a616e73776572352b3e5b5d66663e` | to an answer, empty args |
| OP6 | `{ type: 'op:deliver', to: { type: 'desc:export', position: 9007199254740991 }, args: [symbol('fulfill'), record(symbol('desc:import-promise'), [2n])], answerPos: false, resolveMe: false }` | `3c3130276f703a64656c697665723c313127646573633a6578706f7274393030373139393235343734303939312b3e5b372766756c66696c6c3c313927646573633a696d706f72742d70726f6d697365322b3e5d66663e` | largest position, resolver notification |
| OP7 | `{ type: 'op:deliver', to: { type: 'desc:export', position: 0 }, args: [symbol('fetch'), hex('616263')], answerPos: 3, resolveMe: { type: 'desc:import-object', position: 5 } }` | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3c313827646573633a696d706f72742d6f626a656374352b3e3e` | the CapTP `fetch` example |
| OP8 | `{ type: 'op:deliver', to: { type: 'desc:answer', position: 1 }, args: [], answerPos: false, resolveMe: { type: 'desc:import-promise', position: 2 } }` | `3c3130276f703a64656c697665723c313127646573633a616e73776572312b3e5b5d663c313927646573633a696d706f72742d70726f6d697365322b3e3e` | answer-pos `false`, a resolver |
| OP9 | `{ type: 'op:deliver', to: { type: 'desc:export', position: 7 }, args: [symbol('withdraw-gift'), 'x', 1.5, true, struct([['k', [1n]]])], answerPos: 0, resolveMe: { type: 'desc:import-object', position: 0 } }` | `3c3130276f703a64656c697665723c313127646573633a6578706f7274372b3e5b31332777697468647261772d67696674312278443ff8000000000000747b31226b5b312b5d7d5d302b3c313827646573633a696d706f72742d6f626a656374302b3e3e` | answer-pos 0, position 0 everywhere |
| OP10 | `{ type: 'op:abort', reason: 'session closed' }` | `3c38276f703a61626f727431342273657373696f6e20636c6f7365643e` | abort |
| OP11 | `{ type: 'op:abort', reason: '' }` | `3c38276f703a61626f727430223e` | abort, empty reason |
| OP12 | `{ type: 'op:abort', reason: 'caf\u00e9 \u{1f600}' }` | `3c38276f703a61626f7274313022636166c3a920f09f98803e` | abort, non-ASCII reason |
| OP13 | `{ type: 'op:listen', to: { type: 'desc:export', position: 1 }, resolver: { type: 'desc:import-object', position: 2 }, wantsPartial: false }` | `3c39276f703a6c697374656e3c313127646573633a6578706f7274312b3e3c313827646573633a696d706f72742d6f626a656374322b3e663e` | listen |
| OP14 | `{ type: 'op:listen', to: { type: 'desc:answer', position: 3 }, resolver: { type: 'desc:import-promise', position: 4 }, wantsPartial: true }` | `3c39276f703a6c697374656e3c313127646573633a616e73776572332b3e3c313927646573633a696d706f72742d70726f6d697365342b3e743e` | listen on an answer, wants-partial `t` |
| OP15 | `{ type: 'op:listen', to: { type: 'desc:export', position: 0 }, resolver: { type: 'desc:import-object', position: 9007199254740991 }, wantsPartial: false }` | `3c39276f703a6c697374656e3c313127646573633a6578706f7274302b3e3c313827646573633a696d706f72742d6f626a656374393030373139393235343734303939312b3e663e` | largest position |
| OP16 | `{ type: 'op:gc-exports', exportPositions: [1], wireDeltas: [1] }` | `3c3133276f703a67632d6578706f7274735b312b5d5b312b5d3e` | gc-exports, one entry |
| OP17 | `{ type: 'op:gc-exports', exportPositions: [], wireDeltas: [] }` | `3c3133276f703a67632d6578706f7274735b5d5b5d3e` | gc-exports, empty lists |
| OP18 | `{ type: 'op:gc-exports', exportPositions: [3, 3, 0], wireDeltas: [2, 1, 9007199254740991] }` | `3c3133276f703a67632d6578706f7274735b332b332b302b5d5b322b312b393030373139393235343734303939312b5d3e` | duplicate position kept, position 0, largest delta |
| OP19 | `{ type: 'op:gc-answers', answerPositions: [0] }` | `3c3133276f703a67632d616e73776572735b302b5d3e` | gc-answers, answer 0 |
| OP20 | `{ type: 'op:gc-answers', answerPositions: [] }` | `3c3133276f703a67632d616e73776572735b5d3e` | gc-answers, empty |
| OP21 | `{ type: 'op:gc-answers', answerPositions: [5, 5, 9007199254740991, 2] }` | `3c3133276f703a67632d616e73776572735b352b352b393030373139393235343734303939312b322b5d3e` | duplicates kept in order |
| OP22 | `{ type: 'op:get', receiver: { type: 'desc:answer', position: 1 }, fieldName: 'x', newAnswerPos: 2 }` | `3c36276f703a6765743c313127646573633a616e73776572312b3e312278322b3e` | get |
| OP23 | `{ type: 'op:get', receiver: { type: 'desc:export', position: 0 }, fieldName: '', newAnswerPos: 9007199254740991 }` | `3c36276f703a6765743c313127646573633a6578706f7274302b3e3022393030373139393235343734303939312b3e` | get, empty field name, largest answer position |
| OP24 | `{ type: 'op:index', receiver: { type: 'desc:answer', position: 1 }, index: 0, newAnswerPos: 1 }` | `3c38276f703a696e6465783c313127646573633a616e73776572312b3e302b312b3e` | index 0, smallest new answer position |
| OP25 | `{ type: 'op:index', receiver: { type: 'desc:export', position: 3 }, index: 9007199254740991, newAnswerPos: 7 }` | `3c38276f703a696e6465783c313127646573633a6578706f7274332b3e393030373139393235343734303939312b372b3e` | largest index |
| OP26 | `{ type: 'op:untag', receiver: { type: 'desc:answer', position: 2 }, tag: 'my-tag', newAnswerPos: 3 }` | `3c38276f703a756e7461673c313127646573633a616e73776572322b3e36226d792d746167332b3e` | untag |
| OP27 | `{ type: 'op:untag', receiver: { type: 'desc:export', position: 0 }, tag: 'caf\u00e9', newAnswerPos: 1 }` | `3c38276f703a756e7461673c313127646573633a6578706f7274302b3e3522636166c3a9312b3e` | untag, non-ASCII tag |
| OP28 | `{ type: 'op:deliver', to: { type: 'desc:answer', position: 4 }, args: [symbol('get')], answerPos: 6, resolveMe: false }` | `3c3130276f703a64656c697665723c313127646573633a616e73776572342b3e5b33276765745d362b663e` | pipelined, no resolver (a later `op:listen`) |
| OP29 | `{ type: 'op:deliver', to: { type: 'desc:export', position: 0 }, args: [symbol('withdraw-gift'), decode(hexOf('DE20'))], answerPos: 1, resolveMe: { type: 'desc:import-object', position: 3 } }` | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b31332777697468647261772d67696674{DE20}5d312b3c313827646573633a696d706f72742d6f626a656374332b3e3e` | the CapTP `withdraw-gift` example, carrying DE20 |
| OP30 | `{ type: 'op:flush', to: { type: 'desc:export', position: 1 }, confirm: { type: 'desc:import-object', position: 2 } }` | `3c38276f703a666c7573683c313127646573633a6578706f7274312b3e3c313827646573633a696d706f72742d6f626a656374322b3e3e` | flush (MSG-REC-1, D22) |
| OP31 | `{ type: 'op:flush', to: { type: 'desc:export', position: 0 }, confirm: { type: 'desc:import-promise', position: 9007199254740991 } }` | `3c38276f703a666c7573683c313127646573633a6578706f7274302b3e3c313927646573633a696d706f72742d70726f6d697365393030373139393235343734303939312b3e3e` | flush, position 0, a promise `confirm`, largest position (MSG-REC-1, MSG-TYPE-2) |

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
| DE13 | `{ type: 'desc:handoff-give', receiverKey: kp(B).publicKey, exporterLocation: LOC_T, session: hex('11'.repeat(32)), gifterSide: hex('22'.repeat(32)), giftId: hex('33'.repeat(32)) }` | `3c313727646573633a68616e646f66662d67697665{PK_B}{LOC_T}33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e` | 32-byte gift-id |
| DE14 | `{ type: 'desc:handoff-give', receiverKey: kp(B).publicKey, exporterLocation: peerLocator('onion', 'wy46gxdweyqn5m7ntzwlxinhdia2jjanlsh37gxklwhfec7yxqr4k3qd'), session: hex('11'.repeat(32)), gifterSide: hex('22'.repeat(32)), giftId: hex('6d792d67696674') }` | `3c313727646573633a68616e646f66662d67697665{PK_B}3c3130276f6361706e2d7065657235276f6e696f6e35362277793436677864776579716e356d376e747a776c78696e68646961326a6a616e6c7368333767786b6c77686665633779787172346b337164663e33323a111111111111111111111111111111111111111111111111111111111111111133323a2222222222222222222222222222222222222222222222222222222222222222373a6d792d676966743e` | 7-byte gift-id (test-suite style) |
| DE15 | `{ type: 'desc:handoff-give', receiverKey: kp(A).publicKey, exporterLocation: peerLocator('tcp', 'b', []), session: hex('aa'.repeat(32)), gifterSide: hex('bb'.repeat(32)), giftId: hex('') }` | `3c313727646573633a68616e646f66662d67697665{PK_A}3c3130276f6361706e2d7065657233277463703122627b7d3e33323aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa33323abbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb303a3e` | empty gift-id, `{}` hints |
| DE19 | `{ type: 'desc:sig-envelope', signed: DE13, signature: hex('a450d4f8a7973f34823ef2e9e0292e4e8a8b9b6ac67f642080e0d6e5eb9b8926b7f0d105512f9becdfd198d5e3813de20c10a99d0d6076f7dd9aa8d70276ac05') }` | `3c313727646573633a7369672d656e76656c6f7065{DE13}5b37277369672d76616c5b352765646473615b31277233323aa450d4f8a7973f34823ef2e9e0292e4e8a8b9b6ac67f642080e0d6e5eb9b89265d5b31277333323ab7f0d105512f9becdfd198d5e3813de20c10a99d0d6076f7dd9aa8d70276ac055d5d5d3e` | over DE13, signed by A (= SG3) |
| DE22 | `{ type: 'desc:sig-envelope', signed: DE14, signature: hex('d3a610dd2e2ec42984edfd56745df90f1873dee38ac38a2ce637cebcd1b2c2c3196529ad612ac866f38f5601cdd9fa16d5042e7ec9132139d33f0767fe6d4904') }` | `3c313727646573633a7369672d656e76656c6f7065{DE14}5b37277369672d76616c5b352765646473615b31277233323ad3a610dd2e2ec42984edfd56745df90f1873dee38ac38a2ce637cebcd1b2c2c35d5b31277333323a196529ad612ac866f38f5601cdd9fa16d5042e7ec9132139d33f0767fe6d49045d5d5d3e` | over DE14, signed by A (= SG6) |
| DE16 | `{ type: 'desc:handoff-receive', receivingSession: hex('44'.repeat(32)), receivingSide: hex('55'.repeat(32)), handoffCount: 0, signedGive: DE19 }` | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555302b{DE19}3e` | count 0 |
| DE17 | `{ type: 'desc:handoff-receive', receivingSession: hex('44'.repeat(32)), receivingSide: hex('55'.repeat(32)), handoffCount: 1, signedGive: DE19 }` | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555312b{DE19}3e` | count 1 |
| DE18 | `{ type: 'desc:handoff-receive', receivingSession: hex('66'.repeat(32)), receivingSide: hex('77'.repeat(32)), handoffCount: 9007199254740991, signedGive: DE22 }` | `3c323027646573633a68616e646f66662d7265636569766533323a666666666666666666666666666666666666666666666666666666666666666633323a7777777777777777777777777777777777777777777777777777777777777777393030373139393235343734303939312b{DE22}3e` | largest count |
| DE20 | `{ type: 'desc:sig-envelope', signed: DE16, signature: hex('84e389f385b49cff9beac43372bd4d00e6a97f5890ba724545d7148642644969ce2de5909484b6ce7795537879f113a7ca96c5b7ddedde33c784ec61fc232903') }` | `3c313727646573633a7369672d656e76656c6f7065{DE16}5b37277369672d76616c5b352765646473615b31277233323a84e389f385b49cff9beac43372bd4d00e6a97f5890ba724545d71486426449695d5b31277333323ace2de5909484b6ce7795537879f113a7ca96c5b7ddedde33c784ec61fc2329035d5d5d3e` | over DE16, signed by B (= SG4) |
| DE21 | `{ type: 'desc:sig-envelope', signed: DE15, signature: hex('c3f732a1384da1c69573466ae0195c71c1dd7eedcf1b382a7b1c930af3e628af30c3c8896c6b46523d7a4c0984bd706852cd08494b691df8ac122716a523c805') }` | `3c313727646573633a7369672d656e76656c6f7065{DE15}5b37277369672d76616c5b352765646473615b31277233323ac3f732a1384da1c69573466ae0195c71c1dd7eedcf1b382a7b1c930af3e628af5d5b31277333323a30c3c8896c6b46523d7a4c0984bd706852cd08494b691df8ac122716a523c8055d5d5d3e` | over DE15, signed by B (= SG5) |

### MF — malformed Syrup values

| # | function | input (hex) | code | cause code | note |
|---|---|---|---|---|---|
| MF1 | opFromSyrup | `5b5d` | `NOT_RECORD` |  | a list |
| MF2 | opFromSyrup | `32393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e` | `NOT_RECORD` |  | a framed-looking ByteArray holding an op |
| MF3 | opFromSyrup | `38276f703a61626f7274` | `NOT_RECORD` |  | a bare Symbol |
| MF4 | opFromSyrup | `3c38226f703a61626f72743122783e` | `UNKNOWN_OP` |  | String label |
| MF5 | opFromSyrup | `3c37276f703a7069636b3c313127646573633a616e73776572312b3e302b663e` | `UNKNOWN_OP` |  | an op the draft does not define |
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
| MF18 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30{PK_A}3c3130276f6361706e2d7065657233277463703622706565722d61663e3e` | `WRONG_ARITY` |  | op:start-session minus last field (OP1) |
| MF19 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30{PK_A}3c3130276f6361706e2d7065657233277463703622706565722d61663e{SIG_AB}663e` | `WRONG_ARITY` |  | op:start-session plus `f` (OP1) |
| MF20 | opFromSyrup | `3c36276f703a6765743c313127646573633a616e73776572312b3e3122783e` | `WRONG_ARITY` |  | op:get minus last field (OP22) |
| MF21 | opFromSyrup | `3c36276f703a6765743c313127646573633a616e73776572312b3e312278322b663e` | `WRONG_ARITY` |  | op:get plus `f` (OP22) |
| MF22 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3e` | `WRONG_ARITY` |  | op:deliver minus last field (OP7) |
| MF23 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3c313827646573633a696d706f72742d6f626a656374352b3e663e` | `WRONG_ARITY` |  | op:deliver plus `f` (OP7) |
| MF24 | opFromSyrup | `3c38276f703a61626f72743e` | `WRONG_ARITY` |  | op:abort minus last field (OP10) |
| MF25 | opFromSyrup | `3c38276f703a61626f727431342273657373696f6e20636c6f736564663e` | `WRONG_ARITY` |  | op:abort plus `f` (OP10) |
| MF26 | opFromSyrup | `3c39276f703a6c697374656e3c313127646573633a6578706f7274312b3e3e` | `WRONG_ARITY` |  | op:listen with one field (OP13) |
| MF27 | opFromSyrup | `3c39276f703a6c697374656e3c313127646573633a6578706f7274312b3e3c313827646573633a696d706f72742d6f626a656374322b3e66663e` | `WRONG_ARITY` |  | op:listen plus `f` (OP13) |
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
| MF40 | descFromSyrup | `3c313727646573633a68616e646f66662d67697665{PK_B}{LOC_T}33323a111111111111111111111111111111111111111111111111111111111111111133323a22222222222222222222222222222222222222222222222222222222222222223e` | `WRONG_ARITY` |  | desc:handoff-give minus last field (DE13) |
| MF41 | descFromSyrup | `3c313727646573633a68616e646f66662d67697665{PK_B}{LOC_T}33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a3333333333333333333333333333333333333333333333333333333333333333663e` | `WRONG_ARITY` |  | desc:handoff-give plus `f` (DE13) |
| MF42 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555302b3e` | `WRONG_ARITY` |  | desc:handoff-receive minus last field (DE16) |
| MF43 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555302b{DE19}663e` | `WRONG_ARITY` |  | desc:handoff-receive plus `f` (DE16) |
| MF44 | descFromSyrup | `3c313727646573633a7369672d656e76656c6f7065{DE13}3e` | `WRONG_ARITY` |  | desc:sig-envelope minus last field (DE19) |
| MF45 | descFromSyrup | `3c313727646573633a7369672d656e76656c6f7065{DE13}5b37277369672d76616c5b352765646473615b31277233323aa450d4f8a7973f34823ef2e9e0292e4e8a8b9b6ac67f642080e0d6e5eb9b89265d5b31277333323ab7f0d105512f9becdfd198d5e3813de20c10a99d0d6076f7dd9aa8d70276ac055d5d5d663e` | `WRONG_ARITY` |  | desc:sig-envelope plus `f` (DE19) |
| MF46 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3c313827646573633a696d706f72742d6f626a656374352b3e332b3e` | `WRONG_ARITY` |  | the Nov 2026 draft deliver, with a listen-mode |
| MF47 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30313422456432353531395f53484132353633323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d7065657233277463703622706565722d61663e36343aabababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab3e` | `WRONG_ARITY` |  | the Nov 2026 draft start-session: crypto-version, raw key and signature |
| MF48 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e443ff0000000000000{PK_A}3c3130276f6361706e2d7065657233277463703622706565722d61663e{SIG_AB}3e` | `BAD_FIELD_TYPE` |  | captp-version as a Float64 |
| MF49 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3327312e30{PK_A}3c3130276f6361706e2d7065657233277463703622706565722d61663e{SIG_AB}3e` | `BAD_FIELD_TYPE` |  | captp-version as a Symbol |
| MF50 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e31{PK_A}3c3130276f6361706e2d7065657233277463703622706565722d61663e{SIG_AB}3e` | `UNSUPPORTED_VERSION` |  |  |
| MF51 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3422312e3020{PK_A}3c3130276f6361706e2d7065657233277463703622706565722d61663e{SIG_AB}3e` | `UNSUPPORTED_VERSION` |  | exact comparison |
| MF52 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e3033323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496643c3130276f6361706e2d7065657233277463703622706565722d61663e{SIG_AB}3e` | `BAD_CRYPTO` | `MALFORMED_STRUCTURE` | raw 32-byte key (the Nov 2026 form) |
| MF53 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e305b3130277075626c69632d6b65795b33276563635b35276375727665352745643434385d5b3527666c616773352765646473615d5b31277133323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496645d5d5d3c3130276f6361706e2d7065657233277463703622706565722d61663e{SIG_AB}3e` | `BAD_CRYPTO` | `MALFORMED_STRUCTURE` | another curve |
| MF54 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e305b3130277075626c69632d6b65795b33276563635b352763757276653727456432353531395d5b3527666c616773352765646473615d5b31277133313a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad04965d5d5d3c3130276f6361706e2d7065657233277463703622706565722d61663e{SIG_AB}3e` | `BAD_CRYPTO` | `MALFORMED_STRUCTURE` | 31-byte `q` |
| MF55 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e3031226b3c3130276f6361706e2d7065657233277463703622706565722d61663e{SIG_AB}3e` | `BAD_CRYPTO` | `MALFORMED_STRUCTURE` | a String |
| MF56 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e305b3130277075626c69632d6b65795d3c3130276f6361706e2d7065657233277463703622706565722d61663e{SIG_AB}3e` | `BAD_CRYPTO` | `MALFORMED_STRUCTURE` | truncated structure |
| MF57 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e305b3130277075626c69632d6b65795b33276563635b352763757276653727456432353531395d5b31277133323a79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad0496645d5d5d3c3130276f6361706e2d7065657233277463703622706565722d61663e{SIG_AB}3e` | `BAD_CRYPTO` | `MALFORMED_STRUCTURE` | no `flags` entry |
| MF58 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e305b3130277075626c69632d6b65795b33276563635b352763757276653727456432353531395d5b3527666c616773352765646473615d5b31277133333a0000000000000000000000000000000000000000000000000000000000000000005d5d5d3c3130276f6361706e2d7065657233277463703622706565722d61663e{SIG_AB}3e` | `BAD_CRYPTO` | `MALFORMED_STRUCTURE` | 33-byte `q` |
| MF59 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30{PK_A}3138226f6361706e3a2f2f706565722d612e746370{SIG_AB}3e` | `BAD_LOCATOR` | `NOT_RECORD` | URI string |
| MF60 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30{PK_A}3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d7065657233277463703622706565722d61663e313a013e{SIG_AB}3e` | `BAD_LOCATOR` | `WRONG_LABEL` | a sturdyref |
| MF61 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30{PK_A}3c3130276f6361706e2d7065657233277463703122647b3422686f7374312b7d3e{SIG_AB}3e` | `BAD_LOCATOR` | `BAD_HINT` | a hint value that is not a String |
| MF62 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30{PK_A}3c3130276f6361706e2d7065657233277463703622706565722d61663e5b37277369672d76616c5b352765646473615b31277233313aababababababababababababababababababababababababababababababab5d5b31277333323aabababababababababababababababababababababababababababababababab5d5d5d3e` | `BAD_CRYPTO` | `MALFORMED_STRUCTURE` | 31-byte `r` |
| MF63 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322312e30{PK_A}3c3130276f6361706e2d7065657233277463703622706565722d61663e663e` | `BAD_CRYPTO` | `MALFORMED_STRUCTURE` |  |
| MF64 | opFromSyrup | `3c3136276f703a73746172742d73657373696f6e3322322e3031226b3c3130276f6361706e2d7065657233277463703622706565722d61663e{SIG_AB}3e` | `UNSUPPORTED_VERSION` |  | first faulty field wins |
| MF65 | opFromSyrup | `3c3130276f703a64656c697665723c313827646573633a696d706f72742d6f626a656374302b3e5b3132276465706f7369742d6769667433323a33333333333333333333333333333333333333333333333333333333333333333c313827646573633a696d706f72742d6f626a656374352b3e5d66663e` | `BAD_FIELD_TYPE` |  | to-desc of the wrong kind |
| MF66 | opFromSyrup | `3c3130276f703a64656c69766572302b5b3132276465706f7369742d6769667433323a33333333333333333333333333333333333333333333333333333333333333333c313827646573633a696d706f72742d6f626a656374352b3e5d66663e` | `BAD_FIELD_TYPE` |  | bare position |
| MF67 | opFromSyrup | `3c3130276f703a64656c697665723c313122646573633a6578706f7274302b3e5b3132276465706f7369742d6769667433323a33333333333333333333333333333333333333333333333333333333333333333c313827646573633a696d706f72742d6f626a656374352b3e5d66663e` | `BAD_FIELD_TYPE` |  | String-labelled descriptor |
| MF68 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274312d3e5b3132276465706f7369742d6769667433323a33333333333333333333333333333333333333333333333333333333333333333c313827646573633a696d706f72742d6f626a656374352b3e5d66663e` | `OUT_OF_RANGE` |  | nested error propagates |
| MF69 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f72743e5b3132276465706f7369742d6769667433323a33333333333333333333333333333333333333333333333333333333333333333c313827646573633a696d706f72742d6f626a656374352b3e5d66663e` | `WRONG_ARITY` |  | nested error propagates |
| MF70 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e7b7d66663e` | `BAD_FIELD_TYPE` |  | args as a struct |
| MF71 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e3c313127646573633a6578706f7274312b3e66663e` | `BAD_FIELD_TYPE` |  | args not a List |
| MF72 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b3c313127646573633a6578706f7274312d3e5d66663e` | accepted |  | args contents are not validated: accepted |
| MF73 | opFromSyrup | `3c3130276f703a64656c697665723c313927646573633a696d706f72742d70726f6d697365302b3e5b35276665746368333a6162635d332b3c313827646573633a696d706f72742d6f626a656374352b3e3e` | `BAD_FIELD_TYPE` |  |  |
| MF74 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e303a332b3c313827646573633a696d706f72742d6f626a656374352b3e3e` | `BAD_FIELD_TYPE` |  |  |
| MF75 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d743c313827646573633a696d706f72742d6f626a656374352b3e3e` | `BAD_FIELD_TYPE` |  | answer-pos `t` |
| MF76 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d312d3c313827646573633a696d706f72742d6f626a656374352b3e3e` | `OUT_OF_RANGE` |  |  |
| MF77 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d393030373139393235343734303939322b3c313827646573633a696d706f72742d6f626a656374352b3e3e` | `OUT_OF_RANGE` |  | MAX_POSITION + 1 |
| MF78 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d4440080000000000003c313827646573633a696d706f72742d6f626a656374352b3e3e` | `BAD_FIELD_TYPE` |  | Float64 3.0 |
| MF79 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b743e` | `BAD_FIELD_TYPE` |  | resolve-me `t` |
| MF80 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3c313127646573633a6578706f7274352b3e3e` | `BAD_FIELD_TYPE` |  |  |
| MF81 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3c313827646573633a696d706f72742d6f626a656374352b362b3e3e` | `WRONG_ARITY` |  |  |
| MF82 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3c313127646573633a616e73776572352b3e3e` | `BAD_FIELD_TYPE` |  | a resolver must be an import |
| MF83 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3c313927646573633a696d706f72742d70726f6d697365312d3e3e` | `OUT_OF_RANGE` |  |  |
| MF84 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3122663e` | `BAD_FIELD_TYPE` |  | a String, not `f` |
| MF85 | opFromSyrup | `3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b35276665746368333a6162635d332b3c313927646573633a696d706f72742d6f626a65637473352b3e3e` | `BAD_FIELD_TYPE` |  | resolver label checked (Endo does not) |
| MF86 | opFromSyrup | `3c3130276f703a64656c69766572312b5b35276665746368333a6162635d312d3c313827646573633a696d706f72742d6f626a656374352b3e3e` | `BAD_FIELD_TYPE` |  | first faulty field wins |
| MF87 | opFromSyrup | `3c38276f703a61626f72743627636c6f7365643e` | `BAD_FIELD_TYPE` |  |  |
| MF88 | opFromSyrup | `3c38276f703a61626f7274313a783e` | `BAD_FIELD_TYPE` |  |  |
| MF89 | opFromSyrup | `3c39276f703a6c697374656e3c313827646573633a696d706f72742d6f626a656374312b3e3c313827646573633a696d706f72742d6f626a656374322b3e663e` | `BAD_FIELD_TYPE` |  |  |
| MF90 | opFromSyrup | `3c39276f703a6c697374656e3c313127646573633a6578706f7274312b3e3c313127646573633a616e73776572322b3e663e` | `BAD_FIELD_TYPE` |  |  |
| MF91 | opFromSyrup | `3c39276f703a6c697374656e3c313127646573633a6578706f7274312b3e66663e` | `BAD_FIELD_TYPE` |  |  |
| MF92 | opFromSyrup | `3c39276f703a6c697374656e3c313127646573633a6578706f7274312b3e3c313827646573633a696d706f72742d6f626a656374322b3e302b3e` | `BAD_FIELD_TYPE` |  | wants-partial as an Integer (Nov 2026 listen-mode) |
| MF93 | opFromSyrup | `3c39276f703a6c697374656e3c313127646573633a6578706f7274312b3e3c313827646573633a696d706f72742d6f626a656374322b3e352266616c73653e` | `BAD_FIELD_TYPE` |  |  |
| MF94 | opFromSyrup | `3c39276f703a6c697374656e3c313127646573633a6578706f7274312b3e663e` | `BAD_FIELD_TYPE` |  | two-field form, fields still checked |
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
| MF113 | descFromSyrup | `3c313727646573633a68616e646f66662d6769766533323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a{LOC_T}33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e` | `BAD_CRYPTO` | `MALFORMED_STRUCTURE` | raw receiver-key |
| MF114 | descFromSyrup | `3c313727646573633a68616e646f66662d676976655b3130277075626c69632d6b65795b33276563635b352763757276653727456432353531395d5b3527666c616773352765646473615d5b31277133313ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707515d5d5d{LOC_T}33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e` | `BAD_CRYPTO` | `MALFORMED_STRUCTURE` |  |
| MF115 | descFromSyrup | `3c313727646573633a68616e646f66662d67697665{PK_B}3231226f6361706e3a2f2f6d616368696e652d632e666f6f33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e` | `BAD_LOCATOR` | `NOT_RECORD` | URI string |
| MF116 | descFromSyrup | `3c313727646573633a68616e646f66662d67697665{PK_B}3c3130276f6361706e2d7065657233277463703122623e33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e` | `BAD_LOCATOR` | `WRONG_ARITY` |  |
| MF117 | descFromSyrup | `3c313727646573633a68616e646f66662d67697665{PK_B}{LOC_T}33333a00000000000000000000000000000000000000000000000000000000000000000033323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e` | `BAD_LENGTH` |  |  |
| MF118 | descFromSyrup | `3c313727646573633a68616e646f66662d67697665{PK_B}{LOC_T}34227365737333323a222222222222222222222222222222222222222222222222222222222222222233323a33333333333333333333333333333333333333333333333333333333333333333e` | `BAD_FIELD_TYPE` |  |  |
| MF119 | descFromSyrup | `3c313727646573633a68616e646f66662d67697665{PK_B}{LOC_T}33323a1111111111111111111111111111111111111111111111111111111111111111303a33323a33333333333333333333333333333333333333333333333333333333333333333e` | `BAD_LENGTH` |  |  |
| MF120 | descFromSyrup | `3c313727646573633a68616e646f66662d67697665{PK_B}{LOC_T}33323a111111111111111111111111111111111111111111111111111111111111111133323a222222222222222222222222222222222222222222222222222222222222222237226d792d676966743e` | `BAD_FIELD_TYPE` |  | String gift-id |
| MF121 | descFromSyrup | `3c313727646573633a68616e646f66662d67697665{PK_B}{LOC_T}33323a111111111111111111111111111111111111111111111111111111111111111133323a2222222222222222222222222222222222222222222222222222222222222222313032353a00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000003e` | `BAD_LENGTH` |  | gift-id over MAX_GIFT_ID_LENGTH |
| MF122 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766531363a0000000000000000000000000000000033323a5555555555555555555555555555555555555555555555555555555555555555302b{DE19}3e` | `BAD_LENGTH` |  |  |
| MF123 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444466302b{DE19}3e` | `BAD_FIELD_TYPE` |  |  |
| MF124 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555312d{DE19}3e` | `OUT_OF_RANGE` |  |  |
| MF125 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555393030373139393235343734303939322b{DE19}3e` | `OUT_OF_RANGE` |  |  |
| MF126 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a555555555555555555555555555555555555555555555555555555555555555534227a65726f{DE19}3e` | `BAD_FIELD_TYPE` |  |  |
| MF127 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555302b{DE13}3e` | `BAD_FIELD_TYPE` |  | a bare give, not enveloped |
| MF128 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555302b{DE20}3e` | `BAD_FIELD_TYPE` |  | envelope over a receive |
| MF129 | descFromSyrup | `3c323027646573633a68616e646f66662d7265636569766533323a444444444444444444444444444444444444444444444444444444444444444433323a5555555555555555555555555555555555555555555555555555555555555555302b3c313727646573633a7369672d656e76656c6f7065{DE13}5b37277369672d76616c5b352765646473615b31277233323a00000000000000000000000000000000000000000000000000000000000000005d5b31277333313a000000000000000000000000000000000000000000000000000000000000005d5d5d3e3e` | `BAD_CRYPTO` | `MALFORMED_STRUCTURE` | nested signature |
| MF130 | descFromSyrup | `3c313727646573633a7369672d656e76656c6f70653c313127646573633a6578706f7274312b3e5b37277369672d76616c5b352765646473615b31277233323aa450d4f8a7973f34823ef2e9e0292e4e8a8b9b6ac67f642080e0d6e5eb9b89265d5b31277333323ab7f0d105512f9becdfd198d5e3813de20c10a99d0d6076f7dd9aa8d70276ac055d5d5d3e` | `BAD_FIELD_TYPE` |  | only give / receive may be signed |
| MF131 | descFromSyrup | `3c313727646573633a7369672d656e76656c6f70653239363a{DE13}5b37277369672d76616c5b352765646473615b31277233323aa450d4f8a7973f34823ef2e9e0292e4e8a8b9b6ac67f642080e0d6e5eb9b89265d5b31277333323ab7f0d105512f9becdfd198d5e3813de20c10a99d0d6076f7dd9aa8d70276ac055d5d5d3e` | `BAD_FIELD_TYPE` |  | signed bytes instead of the record |
| MF132 | descFromSyrup | `3c313727646573633a7369672d656e76656c6f7065{DE19}5b37277369672d76616c5b352765646473615b31277233323aa450d4f8a7973f34823ef2e9e0292e4e8a8b9b6ac67f642080e0d6e5eb9b89265d5b31277333323ab7f0d105512f9becdfd198d5e3813de20c10a99d0d6076f7dd9aa8d70276ac055d5d5d3e` | `BAD_FIELD_TYPE` |  | envelope inside envelope |
| MF133 | descFromSyrup | `3c313727646573633a7369672d656e76656c6f7065{DE13}36343aa450d4f8a7973f34823ef2e9e0292e4e8a8b9b6ac67f642080e0d6e5eb9b8926b7f0d105512f9becdfd198d5e3813de20c10a99d0d6076f7dd9aa8d70276ac053e` | `BAD_CRYPTO` | `MALFORMED_STRUCTURE` | raw 64-byte signature (the Nov 2026 form) |
| MF134 | descFromSyrup | `3c313727646573633a7369672d656e76656c6f7065{DE13}5b37277369672d76616c5b3727656432353531395b31277233323a00000000000000000000000000000000000000000000000000000000000000005d5b31277333323a00000000000000000000000000000000000000000000000000000000000000005d5d5d3e` | `BAD_CRYPTO` | `MALFORMED_STRUCTURE` |  |
| MF135 | descFromSyrup | `3c313727646573633a7369672d656e76656c6f70653c313727646573633a68616e646f66662d67697665{PK_B}{LOC_T}33323a111111111111111111111111111111111111111111111111111111111111111133323a2222222222222222222222222222222222222222222222222222222222222222313032353a00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000003e5b37277369672d76616c5b352765646473615b31277233323aa450d4f8a7973f34823ef2e9e0292e4e8a8b9b6ac67f642080e0d6e5eb9b89265d5b31277333323ab7f0d105512f9becdfd198d5e3813de20c10a99d0d6076f7dd9aa8d70276ac055d5d5d3e` | `BAD_LENGTH` |  | nested give error propagates |
| MF136 | descFromSyrup | `3c313727646573633a7369672d656e76656c6f7065{DE13}5b37277369672d76616c5b352765646473615b31277233323a00000000000000000000000000000000000000000000000000000000000000005d5b31277333323a00000000000000000000000000000000000000000000000000000000000000005d5d5d3e` | accepted |  | signature bytes are not verified: accepted |
| MF137 | opFromSyrup | `3c3135276f703a64656c697665722d6f6e6c793c313127646573633a6578706f7274302b3e5b5d3e` | `UNKNOWN_OP` |  | not in this draft |
| MF138 | opFromSyrup | `3c36276f703a6765743c313127646573633a616e73776572312b3e312278302b3e` | `OUT_OF_RANGE` |  | new-answer-pos 0 |
| MF139 | opFromSyrup | `3c36276f703a6765743c313127646573633a616e73776572312b3e312778322b3e` | `BAD_FIELD_TYPE` |  | field-name as a Symbol |
| MF140 | opFromSyrup | `3c36276f703a6765743c313827646573633a696d706f72742d6f626a656374312b3e312278322b3e` | `BAD_FIELD_TYPE` |  |  |
| MF141 | opFromSyrup | `3c36276f703a6765743c313127646573633a616e73776572312b3e312278663e` | `BAD_FIELD_TYPE` |  |  |
| MF142 | opFromSyrup | `3c38276f703a696e6465783c313127646573633a616e73776572312b3e312d322b3e` | `OUT_OF_RANGE` |  | negative index |
| MF143 | opFromSyrup | `3c38276f703a696e6465783c313127646573633a616e73776572312b3e440000000000000000322b3e` | `BAD_FIELD_TYPE` |  |  |
| MF144 | opFromSyrup | `3c38276f703a696e6465783c313127646573633a616e73776572312b3e302b393030373139393235343734303939322b3e` | `OUT_OF_RANGE` |  |  |
| MF145 | opFromSyrup | `3c38276f703a696e6465783c313127646573633a616e73776572312b3e302b322b663e` | `WRONG_ARITY` |  |  |
| MF146 | opFromSyrup | `3c38276f703a756e7461673c313127646573633a616e73776572312b3e313a78322b3e` | `BAD_FIELD_TYPE` |  | tag as a ByteArray |
| MF147 | opFromSyrup | `3c38276f703a756e7461673c313127646573633a616e73776572312b3e3122783e` | `WRONG_ARITY` |  |  |
| MF148 | opFromSyrup | `3c38276f703a756e7461673c313127646573633a6578706f7274312b3e312278302b3e` | `OUT_OF_RANGE` |  |  |
| MF149 | opFromSyrup | `3c38276f703a666c7573683c313127646573633a6578706f7274312b3e3e` | `WRONG_ARITY` |  | op:flush minus last field (OP30; MSG-DEC-1 step 3) |
| MF150 | opFromSyrup | `3c38276f703a666c7573683c313127646573633a6578706f7274312b3e3c313827646573633a696d706f72742d6f626a656374322b3e663e` | `WRONG_ARITY` |  | op:flush plus `f` (OP30; MSG-DEC-3) |
| MF151 | opFromSyrup | `3c38276f703a666c7573683c313127646573633a616e73776572312b3e3c313827646573633a696d706f72742d6f626a656374322b3e3e` | `BAD_FIELD_TYPE` |  | `to` must be a `desc:export`, not an answer (MSG-REC-1) |
| MF152 | opFromSyrup | `3c38276f703a666c7573683c313127646573633a6578706f7274312b3e663e` | `BAD_FIELD_TYPE` |  | `confirm` `f`: desc, not desc-or-false (MSG-REC-2) |
| MF153 | opFromSyrup | `3c38276f703a666c757368342b3c313827646573633a696d706f72742d6f626a65637431322b3e3e` | `BAD_FIELD_TYPE` |  | the Endo draft's `<op:flush position resolve-me-desc>` (MSG-DEC-3, D22) |
| MF154 | opFromSyrup | `3c38276f703a666c7573683c313127646573633a6578706f7274312b3e3c313127646573633a6578706f7274322b3e3e` | `BAD_FIELD_TYPE` |  | `confirm` must be an import (MSG-REC-1) |
| MF155 | opFromSyrup | `3c38276f703a666c7573683c313127646573633a6578706f7274312b3e3c313827646573633a696d706f72742d6f626a656374312d3e3e` | `OUT_OF_RANGE` |  | `confirm` position checked (MSG-REC-2, MSG-TYPE-2) |

### TE — invalid typed values (`opToSyrup` / `descToSyrup` throw `MessageError`)

| # | call | argument | code | cause code |
|---|---|---|---|---|
| TE4 | descToSyrup | `{ type: 'desc:export', position: -1 }` | `OUT_OF_RANGE` |  |
| TE5 | descToSyrup | `{ type: 'desc:export', position: 1.5 }` | `OUT_OF_RANGE` |  |
| TE6 | descToSyrup | `{ type: 'desc:export', position: NaN }` | `OUT_OF_RANGE` |  |
| TE7 | descToSyrup | `{ type: 'desc:answer', position: 9007199254740992 }` | `OUT_OF_RANGE` |  |
| TE8 | descToSyrup | `{ type: 'desc:import-object', position: Infinity }` | `OUT_OF_RANGE` |  |
| TE12 | opToSyrup | `{ type: 'op:deliver', to: { type: 'desc:export', position: 1 }, args: [], answerPos: -1, resolveMe: { type: 'desc:import-object', position: 2 } }` | `OUT_OF_RANGE` |  |
| TE14 | opToSyrup | `{ type: 'op:gc-exports', exportPositions: [1, 2], wireDeltas: [1] }` | `LIST_LENGTH_MISMATCH` |  |
| TE15 | opToSyrup | `{ type: 'op:gc-exports', exportPositions: [1], wireDeltas: [0] }` | `OUT_OF_RANGE` |  |
| TE16 | opToSyrup | `{ type: 'op:gc-answers', answerPositions: [1, -1] }` | `OUT_OF_RANGE` |  |
| TE17 | opToSyrup | `{ type: 'op:start-session', captpVersion: '1.1', sessionPubkey: kp(A).publicKey, acceptableLocation: peerLocator('tcp', 'a'), acceptableLocationSig: hex('00'.repeat(64)) }` | `UNSUPPORTED_VERSION` |  |
| TE18 | opToSyrup | `{ type: 'op:start-session', captpVersion: '1.0', sessionPubkey: hex('00'.repeat(31)), acceptableLocation: peerLocator('tcp', 'a'), acceptableLocationSig: hex('00'.repeat(64)) }` | `BAD_LENGTH` |  |
| TE19 | opToSyrup | `{ type: 'op:start-session', captpVersion: '1.0', sessionPubkey: kp(A).publicKey, acceptableLocation: { kind: 'peer', transport: 'tcp', designator: 'a', hints: [['h', '1'], ['h', '2']] }, acceptableLocationSig: hex('00'.repeat(64)) }` | `BAD_LOCATOR` | `DUPLICATE_HINT` |
| TE21 | descToSyrup | `{ ...DE13, giftId: hex('00'.repeat(1025)) }` | `BAD_LENGTH` |  |
| TE22 | opToSyrup | `{ type: 'op:get', receiver: { type: 'desc:answer', position: 1 }, fieldName: 'x', newAnswerPos: 0 }` | `OUT_OF_RANGE` |  |
| TE23 | opToSyrup | `{ type: 'op:index', receiver: { type: 'desc:answer', position: 1 }, index: -1, newAnswerPos: 2 }` | `OUT_OF_RANGE` |  |
| TE24 | opToSyrup | `{ type: 'op:start-session', captpVersion: '1.0', sessionPubkey: kp(A).publicKey, acceptableLocation: peerLocator('tcp', 'a'), acceptableLocationSig: hex('00'.repeat(63)) }` | `BAD_LENGTH` |  |
| TE25 | descToSyrup | `{ ...DE13, session: hex('00'.repeat(31)) }` | `BAD_LENGTH` |  |
| TE26 | opToSyrup | `{ type: 'op:deliver', to: { type: 'desc:export', position: 1 }, args: [], answerPos: 1.5, resolveMe: false }` | `OUT_OF_RANGE` |  |
| TE27 | opToSyrup | `{ type: 'op:untag', receiver: { type: 'desc:export', position: 1 }, tag: 't', newAnswerPos: 2 ** 53 }` | `OUT_OF_RANGE` |  |
| TE28 | descToSyrup | `{ ...DE13, receiverKey: hex('00'.repeat(33)) }` | `BAD_LENGTH` |  |
| TE29 | opToSyrup | `{ type: 'op:flush', to: { type: 'desc:export', position: 1 }, confirm: { type: 'desc:import-object', position: -1 } }` | `OUT_OF_RANGE` |  |

### FR — frame decoder

Unless a row says otherwise, the decoder is `d = createFrameDecoder(onOp, options)` (no `options` when the cell is empty) with an `onOp` that appends its argument to a log and returns `undefined`. Chunks are hex; "empty" is a zero-length `Uint8Array`. Column "delivered" lists the operations appended to the log during each push. Column "push" says how each push ends: "–" means it returned `undefined`; a code means it threw that `MessageError`; "same" means it threw the identical object (`===`) the decoder threw before.

| # | options | chunks pushed, in order | delivered | push | `pending` after each | note |
|---|---|---|---|---|---|---|
| FR1 |  | `32393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e` | `[OP10]` | – | 0 | one frame (OP10) in one chunk |
| FR2 |  | `32393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e32363a3c3133276f703a67632d6578706f7274735b312b5d5b312b5d3e` | `[OP10, OP16]` | – | 0 | two frames in one chunk |
| FR3 |  | `32`, `393a`, `3c38276f703a61626f7274313422736573`, `73696f6e20636c6f7365643e3236`, `3a3c3133276f703a67632d6578706f7274735b312b5d5b312b5d3e` | `[]`, `[]`, `[]`, `[OP10]`, `[OP16]` | –, –, –, –, – | 1, 3, 20, 2, 0 | split inside the header, inside the payload, and across frames |
| FR4 |  | empty | `[]` | – | 0 | empty chunk |
| FR5 |  | `303a` | `[]` | `SYRUP` (cause `TRUNCATED`) | 2 | `0:`, empty payload |
| FR6 |  | `30` | `[]` | – | 1 | `0` alone is still a valid header prefix |
| FR7 |  | `3031` | `[]` | `FRAME_SYNTAX` | 2 | `01`: leading zero |
| FR8 |  | `3a` | `[]` | `FRAME_SYNTAX` | 1 | `:` with no digits |
| FR9 |  | `78` | `[]` | `FRAME_SYNTAX` | 1 | `x` |
| FR10 |  | `2032393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e` | `[]` | `FRAME_SYNTAX` | 33 | leading space |
| FR11 |  | `352b` | `[]` | `FRAME_SYNTAX` | 2 | `5+`: a Syrup integer, not a ByteArray |
| FR12 |  | `313a74` | `[]` | `NOT_RECORD` | 3 | `1:t`: payload is not a record |
| FR13 |  | `33303a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e74` | `[]` | `SYRUP` (cause `TRAILING_BYTES`) | 33 | payload with a trailing byte after the record |
| FR14 |  | `32393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e31383a3c313127646573633a6578706f7274312b3e` | `[OP10]` | `UNKNOWN_OP` | 21 | a good frame, then a descriptor as a message, in one chunk: OP10 is delivered, then the push throws |
| FR15 |  | `32393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e`, `31383a3c313127646573633a6578706f7274312b3e` | `[OP10]`, `[]` | –, `UNKNOWN_OP` | 0, 21 | FR14 split between the frames |
| FR16 |  | `78`, `74`, `null` (through `unknown`) | `[]`, `[]`, `[]` | `FRAME_SYNTAX`, same, same | 1, 1, 1 | a failed decoder rethrows the same object |
| FR17 |  | `3239`, `'29:'` (through `unknown`), `3a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e` | `[]`, `[]`, `[OP10]` | –, `TypeError`, – | 2, 2, 0 | non-`Uint8Array` chunk on a live decoder |
| FR18 | `{ maxFrameBytes: 28 }` | `32`, `39` | `[]`, `[]` | –, `FRAME_TOO_LARGE` | 1, 2 | OP10 has a 29-byte payload |
| FR19 | `{ maxFrameBytes: 29 }` | `32393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e` | `[OP10]` | – | 0 |  |
| FR20 |  | `323638343335343537` | `[]` | `FRAME_TOO_LARGE` | 9 | `268435457` exceeds the default maximum |
| FR21 |  | `323638343335343536` | `[]` | – | 9 | `268435456` (256 MiB) is allowed |
| FR22 | `{ maxDepth: 3 }` | `3130303a3c3130276f703a64656c697665723c313127646573633a6578706f7274372b3e5b31332777697468647261772d67696674312278443ff8000000000000747b31226b5b312b5d7d5d302b3c313827646573633a696d706f72742d6f626a656374302b3e3e` | `[]` | `SYRUP` (cause `LIMIT_DEPTH`) | 104 | OP9 nests 4 containers |
| FR23 | `{ maxDepth: 4 }` | `3130303a3c3130276f703a64656c697665723c313127646573633a6578706f7274372b3e5b31332777697468647261772d67696674312278443ff8000000000000747b31226b5b312b5d7d5d302b3c313827646573633a696d706f72742d6f626a656374302b3e3e` | `[OP9]` | – | 0 |  |
| FR24 | `{ maxIntegerDigits: 15 }` | `37323a3c39276f703a6c697374656e3c313127646573633a6578706f7274302b3e3c313827646573633a696d706f72742d6f626a656374393030373139393235343734303939312b3e663e` | `[]` | `SYRUP` (cause `LIMIT_DIGITS`) | 75 | OP15 holds a 16-digit integer |
| FR25 |  | FR2's 61 bytes, one byte per push | `[]` ×31, `[OP10]`, `[]` ×28, `[OP16]` | – ×61 | 1, 2, …, 31, 0, 1, 2, …, 28, 0 | split independence |
| FR26 |  | `32393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e78` | `[OP10]` | `FRAME_SYNTAX` | 1 | a good frame, then a bad header byte, in one chunk |
| FR27 |  | `32393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e`, `78` | `[OP10]`, `[]` | –, `FRAME_SYNTAX` | 0, 1 | FR26 split after the frame |
| FR28 |  | `31303733373431383234` | `[]` | `FRAME_TOO_LARGE` | 10 | 2^30 exceeds the default maximum |
| FR29 | `{ maxFrameBytes: 1073741824 }` | `313037333734313832343a` | `[]` | – | 11 | the largest header: 11 bytes |

### R — frame decoder memory (MSG-FRAME-7)

Measured as the syrup contract's Resources prose says ("How checks measure memory"), with default options and an `onOp` that discards its argument.

| # | setup (10 live decoders) | `pending` of each | retained growth | what a faulty decoder would retain |
|---|---|---|---|---|
| R1 | each fed the 10 bytes `268435456:` | 10 | < 64 MiB | a payload buffer allocated from the declared length: 2.5 GiB |
| R2 | each fed one chunk: the header `16777216:`, then `74`, then 16777215 bytes `00` (a 16 MiB payload, `SYRUP` cause `TRAILING_BYTES` at its last byte) | 16777225 (failed) | < 16 MiB | a failed decoder that keeps its buffer: 160 MiB |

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
| TR8 | `[decode(hexOf('DE19')), symbol('x')]` |  | `[DE19]` | `[0n, symbol('x')]` |
| TR9 | `[decode(hexOf('DE13')), decode(hexOf('DE16'))]` |  | `[DE13, DE16]` | `[0n, 1n]` |
| TR10 | `[record(symbol('desc:export'), [1n]), record(symbol('desc:export'), [-1n])]` |  | throws `OUT_OF_RANGE` | throws `OUT_OF_RANGE` |
| TR11 | `[record(symbol('desc:export'), [])]` |  | throws `WRONG_ARITY` | throws `WRONG_ARITY` |
| TR12 | `[record(symbol('desc:sig-envelope'), [record(symbol('desc:export'), [1n]), decode(hexOf('SIG_AB'))])]` |  | throws `BAD_FIELD_TYPE` | throws `BAD_FIELD_TYPE` |
| TR13 | `[[record(symbol('desc:export'), [1n])]]` | `{ maxDepth: 2 }` | throws `TOO_DEEP` | throws `TOO_DEEP` |
| TR14 | `[[record(symbol('desc:export'), [1n])]]` | `{ maxDepth: 3 }` | `[{ type: 'desc:export', position: 1 }]` | `[[0n]]` |
| TR15 | `1n` | `{ maxDepth: 0 }` | `[]` | `1n` |
| TR16 | `[]` | `{ maxDepth: 0 }` | throws `TOO_DEEP` | throws `TOO_DEEP` |
| TR17 | `[[[]], record(symbol('desc:export'), [-1n])]` | `{ maxDepth: 2 }` | throws `TOO_DEEP` | throws `TOO_DEEP` |
| TR18 | `[hex('00'), 'x', symbol('desc:export'), 1.5, false]` |  | `[]` | `[hex('00'), 'x', symbol('desc:export'), 1.5, false]` |
| TR19 | `[record(symbol('desc:handoff-give'), [hex('00'.repeat(32)), decode(hexOf('LOC_T')), hex('11'.repeat(32)), hex('22'.repeat(32)), hex('')])]` |  | throws `BAD_CRYPTO` | throws `BAD_CRYPTO` |

### SG — signing

| # | call | key | signed bytes (hex) | signature (hex) | result |
|---|---|---|---|---|---|
| SG1 | `buildStartSession(kp(A).privateKey, LOC_T)` | A | `3c3131276d792d6c6f636174696f6e{LOC_T}3e` | `bcc04bf8dd652508d525ac7f2dcc42160bc7b985f8766e5988dca3e8bcaa848588b3634f0c9f180ebecc983a8a3fa0ab78146a07b51aefb663aae8a8a27af703` | OP3 |
| SG2 | `buildStartSession(kp(B).privateKey, LOC_T)` | B | `3c3131276d792d6c6f636174696f6e{LOC_T}3e` | `ec36ec26635508466ff35297ce4f151a5917987368964767ce129e4a839842c867df98fe6ad27d314469449b8a349c49d19581d19584d969d8029bba0ec2fd02` | `3c3136276f703a73746172742d73657373696f6e3322312e30{PK_B}{LOC_T}5b37277369672d76616c5b352765646473615b31277233323aec36ec26635508466ff35297ce4f151a5917987368964767ce129e4a839842c85d5b31277333323a67df98fe6ad27d314469449b8a349c49d19581d19584d969d8029bba0ec2fd025d5d5d3e` |
| SG3 | `signEnvelope(kp(A).privateKey, DE13)` | A | `{DE13}` | `a450d4f8a7973f34823ef2e9e0292e4e8a8b9b6ac67f642080e0d6e5eb9b8926b7f0d105512f9becdfd198d5e3813de20c10a99d0d6076f7dd9aa8d70276ac05` | DE19 |
| SG4 | `signEnvelope(kp(B).privateKey, DE16)` | B | `{DE16}` | `84e389f385b49cff9beac43372bd4d00e6a97f5890ba724545d7148642644969ce2de5909484b6ce7795537879f113a7ca96c5b7ddedde33c784ec61fc232903` | DE20 |
| SG5 | `signEnvelope(kp(B).privateKey, DE15)` | B | `{DE15}` | `c3f732a1384da1c69573466ae0195c71c1dd7eedcf1b382a7b1c930af3e628af30c3c8896c6b46523d7a4c0984bd706852cd08494b691df8ac122716a523c805` | DE21 |
| SG6 | `signEnvelope(kp(A).privateKey, DE14)` | A | `{DE14}` | `d3a610dd2e2ec42984edfd56745df90f1873dee38ac38a2ce637cebcd1b2c2c3196529ad612ac866f38f5601cdd9fa16d5042e7ec9132139d33f0767fe6d4904` | DE22 |

### SV — signature verification

| # | call | result |
|---|---|---|
| SV1 | `verifyStartSession(OP3)` | `true` |
| SV2 | `verifyStartSession(OP1)` | `false` |
| SV3 | `verifyStartSession({ ...OP3, acceptableLocation: peerLocator('tcp-testing-only', 'a1b2c3') })` | `false` |
| SV4 | `verifyStartSession({ ...OP3, sessionPubkey: kp(B).publicKey })` | `false` |
| SV5 | `verifyStartSession(SG2)` | `true` |
| SV6 | `verifyEnvelope(kp(A).publicKey, DE19)` | `true` |
| SV7 | `verifyEnvelope(kp(B).publicKey, DE19)` | `false` |
| SV8 | `verifyEnvelope(kp(A).publicKey, { ...DE19, signed: { ...DE13, giftId: hex('00') } })` | `false` |
| SV9 | `verifyEnvelope(kp(B).publicKey, DE20)` | `true` |
| SV10 | `verifyEnvelope(kp(A).publicKey, DE20)` | `false` |
| SV11 | `verifyEnvelope(kp(A).publicKey, DE20.signed.signedGive)` | `true` |
| SV12 | `verifyEnvelope(kp(B).publicKey, DE21)` | `true` |
| SV13 | `verifyStartSession({ ...OP3, sessionPubkey: hex('26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05'), acceptableLocationSig: hex('8e200c3bff94f623eb427ecabd2e4825b14128db44cb34d72e0bb10cb826c5bf2e1f361312891e437bfcf2e0368fdc4ae62982a563b38e33c5e61badcd522107') })` | `false` |
| SV14 | `verifyStartSession({ ...OP3, sessionPubkey: hex('c6e2cb790d0e8833a455b24cc304bf11cc0e2d0b6625c64663aa9ee64506188d'), acceptableLocationSig: hex('64570a0bf6849c97677a3c87b836d311a986b840a58c3611041abc6bf5ef4bcda01fad82d0f0b04ee47153bfda490f287a3cf26b070792ddc80e16582659fc0d') })` | `false` |
| SV15 | `verifyValue(hex('c6e2cb790d0e8833a455b24cc304bf11cc0e2d0b6625c64663aa9ee64506188d'), myLocationRecord(LOC_T), hex('64570a0bf6849c97677a3c87b836d311a986b840a58c3611041abc6bf5ef4bcda01fad82d0f0b04ee47153bfda490f287a3cf26b070792ddc80e16582659fc0d'))` | `true` |
| SV16 | `verifyEnvelope(hex('c6e2cb790d0e8833a455b24cc304bf11cc0e2d0b6625c64663aa9ee64506188d'), { ...DE19, signature: hex('7a84ef3f0f15adda9000448678498f98f40504a35136cb4c9e89c56e3d9498a4ba8f495b876aad22b105000f6e67463e38d791dfde4bd0513e853fa4b758f001') })` | `true` |

### O — other behaviour

| # | expression | result | note |
|---|---|---|---|
| O1 | `decodeOp(hex('74'))` | throws `NOT_RECORD` |  |
| O2 | `decodeOp(hex('7474'))` | throws `SYRUP`, cause `TRAILING_BYTES` |  |
| O3 | `(() => { try { decodeOp(hex('7474')); } catch (e) { return e.cause instanceof SyrupError; } })()` | `true` |  |
| O4 | `decodeOp([0x74])` | `TypeError` | through `unknown` |
| O6 | `decodeOp(hexOf('OP9'), { maxDepth: 3 })` | throws `SYRUP`, cause `LIMIT_DEPTH` |  |
| O7 | `encodeOp({ type: 'op:abort', reason: '\uD800' })` | throws `SYRUP`, cause `LONE_SURROGATE` |  |
| O8 | `frame({ type: 'op:abort', reason: '\uD800' })` | throws `SYRUP`, cause `LONE_SURROGATE` |  |
| O9 | `opToSyrup({ type: 'op:abort', reason: '\uD800' }).fields[0]` | `'\uD800'` | text is not validated before `encode` |
| O10 | `(() => { const v = decode(hexOf('OP7')); return opFromSyrup(v).args === v.fields[1]; })()` | `true` |  |
| O11 | `(() => { const r = opToSyrup(OP7); return r.fields[1] === OP7.args; })()` | `true` |  |
| O14 | `(() => { const o = opFromSyrup(decode(hexOf('OP18'))); return [Object.isFrozen(o), Object.isFrozen(o.exportPositions), Object.getPrototypeOf(o) === Object.prototype]; })()` | `[true, true, true]` |  |
| O15 | `(() => { const d = descFromSyrup(decode(hexOf('DE19'))); return [Object.isFrozen(d.signed), Object.getPrototypeOf(d.signature) === Uint8Array.prototype, d.signature.byteOffset, d.signature.buffer.byteLength]; })()` | `[true, true, 0, 64]` |  |
| O16 | `toHex(encode(descToSyrup({ type: 'desc:export', position: -0 })))` | `'3c313127646573633a6578706f7274302b3e'` | `-0` is emitted as `0+` |
| O17 | `Object.is(descFromSyrup(descToSyrup({ type: 'desc:export', position: -0 })).position, 0)` | `true` |  |
| O18 | `opToSyrup({ type: 'op:abort', reason: 'x', extra: 1 })` | `record(symbol('op:abort'), ['x'])` | extra properties ignored |
| O19 | `(() => { const r = descToSyrup(DE13); return [r.fields[2] !== DE13.session, r.fields[2].buffer !== DE13.session.buffer]; })()` | `[true, true]` |  |
| O20 | `toHex(descFromSyrup(descToSyrup({ ...DE13, giftId: hex('00ff00').subarray(1, 2) })).giftId)` | `'ff'` | only the bytes in the view |
| O21 | `(() => { const e = new MessageError('TOO_DEEP', 'm'); return [e.name, e.code, e.message, e.cause, e instanceof Error]; })()` | `['MessageError', 'TOO_DEEP', 'm', undefined, true]` |  |
| O22 | `(() => { const c = new Error('c'); return new MessageError('SYRUP', 'm', c).cause === c; })()` | `true` |  |
| O23 | `(() => { try { opFromSyrup(decode(hexOf('MF59'))); } catch (e) { return e.cause instanceof LocatorError; } })()` | `true` |  |
| O25 | `signEnvelope(kp(A).privateKey, { ...DE13, giftId: hex('00'.repeat(1025)) })` | throws `BAD_LENGTH` |  |
| O26 | `verifyEnvelope(hex('00'), DE19)` | `CryptoError` `PUBLIC_KEY_LENGTH` | the envelope is valid; the key is checked by `verifyValue` |
| O28 | `verifyEnvelope(kp(A).publicKey, { ...DE19, signature: hex('00') })` | throws `BAD_LENGTH` |  |
| O30 | `buildStartSession(kp(A).privateKey, { kind: 'peer', transport: 'tcp', designator: 'a', hints: [['h', '1'], ['h', '2']] })` | throws `BAD_LOCATOR`, cause `DUPLICATE_HINT` |  |
| O31 | `verifyStartSession({ ...OP3, acceptableLocationSig: hex('00') })` | throws `BAD_LENGTH` |  |
| O32 | `verifyStartSession({ ...OP3, captpVersion: '1.1' })` | throws `UNSUPPORTED_VERSION` |  |
| O33 | `toHex(encode(myLocationRecord(peerLocator('tcp', 'd'))))` | `'3c3131276d792d6c6f636174696f6e3c3130276f6361706e2d706565723327746370312264663e3e'` |  |
| O34 | `myLocationRecord({ kind: 'peer', transport: 'tcp', designator: 'x'.repeat(1025), hints: false })` | throws `BAD_LOCATOR`, cause `BAD_DESIGNATOR` |  |
| O35 | `collectDescriptors(1n, { maxDepth: -1 })` | `RangeError` |  |
| O36 | `collectDescriptors(1n, { maxDepth: 1001 })` | `RangeError` |  |
| O38 | `collectDescriptors([record(symbol('desc:export'), [-1n])], { maxDepth: 1.5 })` | `RangeError` | options before the walk |
| O40 | `collectDescriptors([], { maxDepth: undefined })` | `[]` |  |
| O41 | `(() => { let v = []; for (let i = 1; i < 1000; i++) v = [v]; return collectDescriptors(v, { maxDepth: 1000 }); })()` | `[]` | 1000 nested lists |
| O42 | `(() => { let v = []; for (let i = 1; i < 1001; i++) v = [v]; return collectDescriptors(v, { maxDepth: 1000 }); })()` | throws `TOO_DEEP` | 1001 nested lists |
| O43 | `Object.isFrozen(collectDescriptors([]))` | `true` |  |
| O44 | `(() => { const b = hex('00'); const s = symbol('s'); const v = [b, s]; const r = mapDescriptors(v, () => 0n); return [r !== v, r[0] === b, r[1] === s, Object.isFrozen(r)]; })()` | `[true, true, true, true]` |  |
| O45 | `(() => { let n = 0; try { mapDescriptors([record(symbol('desc:export'), [1n]), record(symbol('desc:export'), [2n]), record(symbol('desc:export'), [3n])], (d, i) => { n++; if (i === 1) throw new Error('x'); return 0n; }); } catch (e) { return [n, e.message]; } })()` | `[2, 'x']` |  |
| O46 | `(() => { const seen = []; mapDescriptors([record(symbol('desc:export'), [7n])], (d, i) => { seen.push(d, i); return 0n; }); return seen; })()` | `[{ type: 'desc:export', position: 7 }, 0]` |  |
| O47 | `mapDescriptors(struct([['b', 1n], ['a', 1n], ['b', 2n]]), () => 0n).entries` | `[['b', 1n], ['a', 1n], ['b', 2n]]` | entry order kept, not sorted, duplicates kept |
| O48 | `mapDescriptors([record(symbol('desc:export'), [1n]), record(symbol('desc:export'), [2n])], () => 'same')` | `['same', 'same']` | `fn` results are not validated |
| O49 | `createFrameDecoder(() => {}, { maxFrameBytes: 0 })` | `RangeError` |  |
| O50 | `createFrameDecoder(() => {}, { maxFrameBytes: 1073741825 })` | `RangeError` |  |
| O51 | `createFrameDecoder(() => {}, { maxFrameBytes: 1.5 })` | `RangeError` |  |
| O54 | `createFrameDecoder(() => {}, { maxDepth: 1001 })` | `RangeError` |  |
| O55 | `createFrameDecoder(() => {}, { maxIntegerDigits: 0 })` | `RangeError` |  |
| O56 | `createFrameDecoder(() => {}, { maxFrameBytes: 1073741824, maxDepth: 1000, maxIntegerDigits: 100000 }).pending` | `0` |  |
| O57 | `(() => { const o = { maxFrameBytes: 28 }; const d = createFrameDecoder(() => {}, o); o.maxFrameBytes = 100; try { d.push(frame(OP10)); } catch (e) { return e.code; } })()` | `'FRAME_TOO_LARGE'` | options read once, at creation |
| O58 | `toHex(frame(OP10))` | `'32393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e'` | = FR1 |
| O59 | `(() => { const log = []; createFrameDecoder((op) => log.push(op)).push(hex('00' + toHex(frame(OP10))).subarray(1)); return log; })()` | `[OP10]` | a view |
| O60 | `(() => { const log = []; const c = frame(OP10); const d = createFrameDecoder((op) => log.push(op)); d.push(c.subarray(0, 10)); c.fill(0); d.push(frame(OP10).subarray(10)); return log; })()` | `[OP10]` | chunks are not retained |
| O61 | `frame(OP10, { maxOutputBytes: 28 })` | throws `SYRUP`, cause `LIMIT_SIZE` | OP10 encodes to 29 bytes |
| O62 | `toHex(frame(OP10, { maxOutputBytes: 29 }))` | `'32393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e'` |  |
| O63 | `decodeOp(encodeOp({ ...OP8, args: nest(126) })).type` | `'op:deliver'` | innermost list at depth 128 |
| O64 | `encodeOp({ ...OP8, args: nest(127) })` | throws `SYRUP`, cause `LIMIT_DEPTH` |  |
| O65 | `decodeOp(encodeOp({ ...OP8, args: nest(127) }, { maxDepth: 129 }))` | throws `SYRUP`, cause `LIMIT_DEPTH` |  |
| O66 | `decodeOp(encodeOp({ ...OP8, args: nest(127) }, { maxDepth: 129 }), { maxDepth: 129 }).type` | `'op:deliver'` |  |
| O67 | `decodeOp(hex('3c39276f703a6c697374656e3c313127646573633a6578706f7274312b3e3c313827646573633a696d706f72742d6f626a656374322b3e3e'))` | `OP13` | the two-field `op:listen` of the draft |
| O68 | `toHex(encodeOp(decodeOp(hex('3c39276f703a6c697374656e3c313127646573633a6578706f7274312b3e3c313827646573633a696d706f72742d6f626a656374322b3e3e'))))` | `toHex(hexOf('OP13'))` | re-encoded with three fields |
| O69 | `(() => { const log = []; const X = new Error('stop'); const d = createFrameDecoder((op) => { log.push(op); if (log.length === 1) throw X; }); let r1 = false; try { d.push(hexOf('FR2')); } catch (e) { r1 = e === X; } const p1 = d.pending; d.push(new Uint8Array(0)); return [r1, p1, log, d.pending]; })()` | `[true, 29, [OP10, OP16], 0]` | `onOp` throws: propagated, decoder stays usable |
| O70 | `(() => { const seen = []; const d = createFrameDecoder(() => { try { d.push(new Uint8Array(0)); } catch (e) { seen.push(e instanceof TypeError, d.pending); } }); d.push(hexOf('FR2')); return [seen, d.pending]; })()` | `[[true, 29, true, 0], 0]` | re-entrant `push` |
| O71 | `createFrameDecoder(5)` | `TypeError` | through `unknown` |
| O72 | `createFrameDecoder(5, { maxDepth: -1 })` | `RangeError` | through `unknown`; options first |
| O73 | `decodeOp([0x74], { maxDepth: 1001 })` | `RangeError` | through `unknown`; options first (syrup) |
| O74 | `(() => { const X = new MessageError('SYRUP', 'cb'); const log = []; const d = createFrameDecoder((op) => { log.push(op); if (log.length === 1) throw X; }); const r = []; try { d.push(hexOf('FR2')); } catch (e) { r.push(e === X); } d.push(hex('')); return [r, log.length]; })()` | `[[true], 2]` | a `MessageError` from `onOp` does not fail the decoder |
| O75 | `decodeOp(encodeOp({ ...OP8, args: [10n ** 1024n] }))` | throws `SYRUP`, cause `LIMIT_DIGITS` | a 1025-digit Integer in `args` encodes |
| O76 | `decodeOp(encodeOp({ ...OP8, args: [10n ** 1024n] }), { maxIntegerDigits: 1025 }).args` | `[10n ** 1024n]` |  |

## Decisions

Citations: `CapTP:n` is a line of `draft-specifications/CapTP Specification.md`
at the pinned commit d05fd19; "item n" is an entry of
`spec/upstream-divergences.md`; "Endo" is `packages/ocapn/src/codecs/` at
04974c8; "the suite" is `ocapn-test-suite` `utils/captp_types.py` at 31f0b80.

- **D1: The d05fd19 draft's shapes, exactly (decided:
  `target-pre-september-drafts`, `exact-record-shapes`).** 4-field
  `op:start-session` (CapTP:496-499), 4-field `op:deliver` with an optional
  resolver (CapTP:575-578), `op:listen` (CapTP:672-673, see D2), `op:get`,
  `op:index` and `op:untag` (CapTP:712-714, 754-756, 795-797), plural GC
  operations (CapTP:850-851, 867) and the seven descriptors (CapTP:886-1017).
  There is no `op:deliver-only` and no listen-mode; the November 2026 draft
  shapes are malformed (MSG-DEC-3). Endo's codecs (`operations.js`,
  `descriptors.js`) and the suite have the same shapes. The one operation
  added beyond d05fd19 is `op:flush` (D22). This supersedes
  `follow-nov-2026-drafts`, and makes `no-legacy-shape-decoding`,
  `no-test-suite-profile` and `crypto-version-strings` void or moot (their
  final Rulings).
- **D2: `op:listen` has three fields on emit, two or three on decode
  (decided: `op-listen-third-field-optional`).**
  CapTP:672-673 has two fields; Endo (`OpListenCodec`, `wantsPartial:
  'boolean'`) and the suite (`OpListen`, `len(record.args) == 3`) send and
  require a third, a Boolean `wants-partial`. We emit three so that they
  accept our messages and accept two so that a peer following the draft text
  is understood (MSG-DEC-1 step 3, MSG-RT-1, O67-O68).
- **D3: `captp-version` must be the String `"1.0"` exactly** (CapTP:515,
  534). A mismatch has its own code, `UNSUPPORTED_VERSION`, so the session can
  abort with a precise reason.
- **D4: Keys and signatures use the gcrypt-style structures (decided:
  `target-pre-september-drafts`).** `['public-key ['ecc ['curve 'Ed25519]
  ['flags 'eddsa] ['q …]]]` and `['sig-val ['eddsa ['r …] ['s …]]]`
  (CapTP:264, 295), parsed and built only by the crypto contract; a malformed
  structure is `BAD_CRYPTO` with the `CryptoError` as cause, as a bad peer is
  `BAD_LOCATOR`. The typed values keep raw 32- and 64-byte arrays. Session
  IDs and Public Identifiers are ByteArray(32) (CapTP:272, 280); any other
  length is `BAD_LENGTH`. Endo (`'bytestring'`) and the suite accept any
  length there; the draft states the length, so we follow it.
- **D5: The location signature covers `<my-location LOC>` (decided:
  `location-sig-my-location`)**, with LOC the `ocapn-peer` record. CapTP:524-525
  says "the serialized `acceptable-location`"; Endo (`OcapnMyLocationCodec`)
  and the suite (`OpStartSession.valid`) wrap it.
- **D6: GC operations (decided: `gc-ops-plural-equal-lists`,
  `reject-zero-wire-delta`).** Plural labels only; the singular
  `op:gc-answer` that CapTP:611, 638 mention is unknown (item 23). The two
  `op:gc-exports` lists must have equal length; duplicate positions are kept
  in order (item 33). A wire-delta of 0 is `OUT_OF_RANGE` (CapTP:851
  "positive integers"; Endo's `PositiveIntegerListCodec`). Empty lists are
  valid.
- **D7: Positions are safe-integer `number`s in 0..2⁵³−1 (decided:
  `positions-safe-integer-numbers`, `positions-allow-zero`).** CapTP says
  "positive integer" but reserves 0 for bootstrap (CapTP:889, 421) and uses
  answer-pos 1 with "Non-negative integer (>=0)" (CapTP:481); Endo reads every
  descriptor position, answer-pos, index and export or answer position with
  `NonNegativeIntegerCodec`. A larger wire value is `OUT_OF_RANGE`, never
  rounded. Handoff-counts (CapTP:1016) use the same bound. `answerPos` is a
  position or `false` (CapTP:577); `true` is `BAD_FIELD_TYPE`.
- **D8: `new-answer-pos` of `op:get`, `op:index` and `op:untag` is at least 1
  (`target-pre-september-drafts`: the implementations decide where the draft
  is ambiguous).** CapTP:714, 756, 797 say "Positive Integer", and Endo reads
  it with `PositiveIntegerCodec`, which rejects 0. This departs from
  `positions-allow-zero` ("0 in every position field"), which predates these
  operations. `index` is zero-indexed (CapTP:771), so it may be 0. See Q2.
- **D9: gift-id is any ByteArray of 0 to 1024 bytes (decided:
  `gift-id-length-range`, `empty-gift-id-allowed`).** CapTP:981-982 asks for
  32 random bytes, the suite sends 7, Endo 16 (item 53). Generating 32 bytes
  is the handoff layer's job (crypto `generateGiftId`).
- **D10: Shape, not policy (convention: `codec-shape-not-policy`).** This unit
  checks labels, arities, types, ranges and lengths only. Whether a message is
  allowed now, whether a position exists, whether a key or location is the
  expected one, and what to do on a bad signature belong to the session and
  handoff layers. The verify helpers return booleans. The one key check made
  here is `isValidPublicKey` on a received `op:start-session`'s key (decided:
  `reject-small-order-keys`, final Ruling: run it once when a key is first
  received); the same check on a handoff's `receiverKey` belongs to the
  handoff layer (MSG-SIG-5).
- **D11: Unknown labels are `UNKNOWN_OP` / `UNKNOWN_DESC` (convention:
  `unknown-label-codes`),** distinct from shape errors, so a session can tell
  a peer speaking another dialect from a corrupt message. A descriptor is
  never a top-level message.
- **D12: Locations are peer locators (decided:
  `locations-are-peer-locators`).** `acceptable-location` (CapTP:498 says
  "Reference type", CapTP:521 Locator; item 16) and `exporter-location`
  (CapTP:970) are `ocapn-peer` records, decoded by the locators contract. A
  sturdyref record or a URI string is `BAD_LOCATOR` (item 26).
- **D13: Only gives and receives are signed (decided:
  `only-handoffs-signed`).** CapTP:941 says the signed field is a
  "captp-object", but CapTP uses envelopes only around `desc:handoff-give`
  (CapTP:984) and `desc:handoff-receive` (CapTP:1026); a receive's
  `signed-give` is an envelope over a give (CapTP:1017). Endo's
  `DescSigEnvelopeReadCodec` does the same. This keeps descriptor nesting
  constant.
- **D14: The resolver label is checked.** CapTP:578 allows
  `desc:import-object | desc:import-promise | false`; Endo's
  `ResolveMeDescCodec` reads any record label there and only the position.
  We check the label (MF82, MF85), as for every other descriptor field.
- **D15: The abort reason must be a String (convention:
  `abort-reason-string`)** (CapTP:653). Anything else is `BAD_FIELD_TYPE`.
- **D16: `args` stays raw (convention: `args-stay-raw`).** Its contents are
  neither validated nor copied; passable-value encoding is a later node's
  concern (decision `unattested-passable-encodings` is that node's, not
  this one's). Only `mapDescriptors` and `collectDescriptors` look inside, on
  request.
- **D17: Traversal semantics (decided: `descriptor-traversal`).** Every
  descriptor-labelled record anywhere in the value (including record labels
  and struct keys, so nothing can hide a reference) is an occurrence. A
  malformed one fails the whole call rather than passing as data. Envelope
  contents are not walked: the session translates the whole envelope (a
  handoff) as one reference. `mapDescriptors` validates everything before the
  first `fn` call, so a session never half-applies reference-count changes
  for a message it then rejects.
- **D18: Framing (decided: `frame-as-syrup-bytearray`, `frame-size-default`;
  convention: `stream-failure-semantics` as amended by hole `shared-0008`).**
  The frame is a Syrup ByteArray per message (`netlayers/base.py:84-96`;
  Endo's `@endo/syrup-frame`). A dedicated header parser makes
  `FRAME_SYNTAX` and `FRAME_TOO_LARGE` exact and rejects an oversized length
  after at most 11 bytes; Endo's leniencies (leading zeros, several records
  per payload) are not copied. The default maximum is 256 MiB, equal to the
  syrup size defaults so one large message passes end to end; the cap 2³⁰
  keeps buffers allocatable. The decoder delivers every operation completed
  before a fault and then throws in the same call, as Endo dispatches every
  message before a bad one; the failed state and its identical error mirror
  syrup's stream decoder.
- **D19: One error class (convention: `error-classes-and-codes`).**
  `MessageError` wraps `LocatorError`, `CryptoError` and `SyrupError` as
  `cause` so that a session catches one type and still sees the underlying
  fault. Check order is fixed (convention: `fixed-check-order`).
- **D20: `toSyrup` validates by the same rules as `fromSyrup` (convention:
  `validate-at-every-entry-point`),** with the value-level checks a well-typed
  caller can trip, so code built from untrusted inputs cannot emit typed
  fields our own decoder would reject. `decodeOp` and the frame decoder check
  runtime argument kinds (convention: `runtime-argument-checks`); the other
  functions rely on the closed-world rule (decided:
  `closed-world-contracts`).
- **D21: Signatures cover the canonical encoding (decided:
  `sign-canonical-encoding`; also `strict-syrup-decoding`,
  `reject-noncanonical-nan`, `reject-syrup-whitespace`)**, so MSG-SIG-6 holds.
- **D22: `op:flush` is PR #277's `<op:flush to-desc confirm-desc>` (decided:
  `op-flush-pr277`).** An extension beyond d05fd19, taken from ocapn/ocapn PR
  #277 at 054a400 (its `op:flush` section). The owner chose it over the Endo
  draft's `<op:flush position resolve-me-desc>`, which is malformed here
  (MF153). `to` is a `desc:export` ("MUST be a `desc:export`"), so
  `desc:answer` is `BAD_FIELD_TYPE` (MF151); `confirm` is either import
  descriptor, as the PR's grammar comment lists (OP31). The field names `to`
  and `confirm` (the PR's `to-desc` and `confirm-desc` without the suffix, as
  for `op:deliver`'s `to`) are the coordinator's convention, recorded in the
  same decision. Whether `to` names a resolver exported on
  the session, whether `confirm` is a resolver, and which import descriptor a
  sender emits are the session layer's concern (D10).

## Open questions

- **Q1: `op:listen` arity.** Settled by the owner (decision
  `op-listen-third-field-optional`, hole `messages-0012`); D2 states it.
- **Q2 (owner): `new-answer-pos` 0.** D8 follows Endo and rejects 0, against
  the letter of `positions-allow-zero`. Accepting it changes the `positive`
  kind of three MSG-REC-1 rows and vectors OP24, MF138, MF148 and TE22.
- **Q3: Session-ID and Public-ID lengths.** D4 requires 32 bytes, as the draft
  states; Endo and the suite accept any length. Relaxing it changes MSG-REC-1
  (`session`, `gifterSide`, `receivingSession`, `receivingSide`) and vectors
  MF117, MF119, MF122 and TE25.
