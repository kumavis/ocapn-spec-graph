---
id: crypto
kind: behaviour
depends: [syrup]
upstream:
  - ocapn:draft-specifications/CapTP Specification.md
  - ocapn-test-suite:utils/captp.py
  - ocapn-test-suite:utils/captp_types.py
randomness: true   # systemRandom is the only caller of the CSPRNG (CRYPTO-RAND-1)
---
# Crypto: Ed25519 keys and signatures, Public Identifiers, Session IDs, gift IDs

This unit provides the cryptographic primitives that CapTP needs, and nothing
about sessions, messages or records. It covers Ed25519 per-session key pairs
(RFC 8032, pure Ed25519) and their byte representations: a public key is 32 raw
bytes and a signature is 64 raw bytes, R‖S. It signs and verifies byte strings,
and Syrup values through their canonical encoding. It computes the Public
Identifier of a public key, the Session ID of two Public Identifiers, and the
byte order of Public Identifiers that crossed-hellos resolution uses. It also
generates 32-byte random gift IDs. Every function except `systemRandom` is
deterministic given its arguments. Randomness enters only through an explicit `RandomSource` argument,
whose default is `systemRandom`, the one function that reads the system CSPRNG.
Later nodes (session, handoff) decide *what* is signed, compared or generated,
and when.

## Contract

```ts
import type { SyrupValue, EncodeOptions } from '../syrup/index.ts';

// ---------- Sizes (bytes) ----------

export declare const PUBLIC_KEY_LENGTH: 32;
export declare const SIGNATURE_LENGTH: 64;
export declare const SEED_LENGTH: 32;
export declare const PUBLIC_ID_LENGTH: 32;
export declare const SESSION_ID_LENGTH: 32;
export declare const GIFT_ID_LENGTH: 32;

// ---------- Errors ----------

export type CryptoErrorCode =
  | 'PUBLIC_KEY_LENGTH'   // a public key argument is not 32 bytes
  | 'SIGNATURE_LENGTH'    // a signature argument is not 64 bytes
  | 'SEED_LENGTH'         // a seed argument is not 32 bytes
  | 'PUBLIC_ID_LENGTH'    // a Public Identifier argument is not 32 bytes
  | 'RANDOM_SOURCE'       // a RandomSource returned something other than the bytes asked for
  | 'PRIVATE_KEY_EXPORT'; // an attempt to serialise a PrivateKey (toJSON)

export declare class CryptoError extends Error {
  readonly name: 'CryptoError';
  readonly code: CryptoErrorCode;
  constructor(code: CryptoErrorCode, message: string);
}

// ---------- Randomness ----------

/** Returns `length` random bytes. Called by this unit only with length 32. */
export type RandomSource = (length: number) => Uint8Array;

/** The system CSPRNG. The only function in this unit that reads randomness. */
export declare const systemRandom: RandomSource;

// ---------- Keys ----------

/** An Ed25519 private key. Opaque: it holds its key material in state that
 *  no property, reflection, serialisation or inspection exposes. Only
 *  keyPairFromSeed and generateKeyPair create instances. */
export declare class PrivateKey {
  private constructor();
  /** Always throws CryptoError 'PRIVATE_KEY_EXPORT'. */
  toJSON(): never;
}

export interface KeyPair {
  /** 32 bytes, RFC 8032 encoding of the public point. */
  readonly publicKey: Uint8Array;
  readonly privateKey: PrivateKey;
}

/** RFC 8032 section 5.1.5 key derivation from a 32-byte seed (the RFC's "private key"). */
export declare function keyPairFromSeed(seed: Uint8Array): KeyPair;

/** keyPairFromSeed(random(32)). */
export declare function generateKeyPair(random?: RandomSource): KeyPair;

/** The 32-byte public key that belongs to `privateKey`. */
export declare function publicKeyOf(privateKey: PrivateKey): Uint8Array;

// ---------- Signatures ----------

/** RFC 8032 Ed25519 signature (pure, no context, no prehash): 64 bytes R‖S. */
export declare function sign(privateKey: PrivateKey, message: Uint8Array): Uint8Array;

/** Strict RFC 8032 verification, cofactorless (CRYPTO-VER-1). */
export declare function verify(publicKey: Uint8Array, message: Uint8Array, signature: Uint8Array): boolean;

/** sign(privateKey, encode(value, options)). */
export declare function signValue(privateKey: PrivateKey, value: SyrupValue, options?: EncodeOptions): Uint8Array;

/** verify(publicKey, encode(value, options), signature). */
export declare function verifyValue(
  publicKey: Uint8Array,
  value: SyrupValue,
  signature: Uint8Array,
  options?: EncodeOptions,
): boolean;

// ---------- Identifiers ----------

/** SHA-256(SHA-256(encode(publicKey))): the 35 bytes 33 32 3a ("32:") then the key. */
export declare function publicId(publicKey: Uint8Array): Uint8Array;

/** SHA-256(SHA-256("prot0" ‖ lower ‖ higher)), the two IDs ordered by compareBytes. */
export declare function sessionId(publicIdA: Uint8Array, publicIdB: Uint8Array): Uint8Array;

/** compareBytes(a, b) on two 32-byte Public Identifiers. */
export declare function comparePublicIds(a: Uint8Array, b: Uint8Array): -1 | 0 | 1;

/** A fresh copy of random(32). */
export declare function generateGiftId(random?: RandomSource): Uint8Array;
```

Observable behaviour that the types do not show:

- **Throws.** This rule covers every function above (including `systemRandom`
  and `PrivateKey.prototype.toJSON`) except the `CryptoError` constructor,
  called with *any* arguments, whatever their runtime types. A function throws
  only these:
  - `TypeError` for an argument of the wrong runtime kind: a `Uint8Array`
    parameter that is not `instanceof Uint8Array`, a `privateKey` that is not
    a genuine `PrivateKey` (CRYPTO-PRIV-1), or a `random` argument that is
    neither `undefined` nor a function (CRYPTO-RAND-2). `new PrivateKey()`
    also throws `TypeError`.
  - `CryptoError` with the codes listed above. It is thrown for a
    `Uint8Array` of the wrong length, for a bad `RandomSource` result, and by
    `toJSON`.
  - `RangeError` from `systemRandom` for a bad length (CRYPTO-RAND-1).
  - Whatever `encode` throws, unchanged, from `signValue` and `verifyValue`.
    That is `RangeError` for invalid `options` and `SyrupError` for an
    unencodable value (syrup contract).
  - Whatever a caller-supplied `RandomSource` throws, unchanged.

  `message` texts are not part of the contract. `verify` and `verifyValue`
  never throw for arguments of the right kind and length, whatever their bytes
  (CRYPTO-VER-3). In particular, they never throw because the platform rejects
  a key or signature.
- **Validation order.** Arguments are checked one at a time, in parameter
  order. Each one is checked completely (kind, then length) before the next.
  The first failure is thrown. The single exception is `verifyValue`. It checks
  `publicKey`, then `signature`, and only then calls `encode(value, options)`
  (CRYPTO-VER-4). Nothing else is computed, and no `RandomSource` is called,
  before validation succeeds.
- **Views.** A `Uint8Array` argument means exactly the bytes in the view, from
  `byteOffset` for `byteLength` bytes. A `Buffer` or any other subclass is
  accepted.
- **Results.** Each `Uint8Array` a function returns (`publicKey` in a
  `KeyPair` included) is a new plain `Uint8Array`
  (`Object.getPrototypeOf(x) === Uint8Array.prototype`, never a `Buffer`). It
  owns its `ArrayBuffer` exclusively (`byteOffset === 0`,
  `byteLength === buffer.byteLength`), and it shares memory with no argument
  and no other result.
- **No mutation, no retention.** No function mutates its arguments. No
  function or object keeps a reference to a caller's `Uint8Array`, or to the
  array a `RandomSource` returned. Mutating such an array after the call
  returns changes no later result.
- **Private keys** cannot be read back. A `PrivateKey` has no own properties,
  is frozen, throws on `JSON.stringify`, and inspects as
  `PrivateKey <redacted>` (CRYPTO-PRIV-2 to CRYPTO-PRIV-5). The contract has no
  function that exports a seed or a private scalar.
- **Randomness and determinism.** `systemRandom` is the only source of
  randomness, and the only code in this unit that reaches the platform CSPRNG.
  `generateKeyPair` and `generateGiftId` use randomness only through their
  `random` argument, which defaults to `systemRandom`. Every other function,
  and those two when given a deterministic `random`, returns byte-identical
  results for the same arguments (CRYPTO-DET-1). Signing is deterministic, as
  RFC 8032 specifies.
- **Timing.** The contract makes no timing guarantees, and checks must not
  measure timing except for the NQ-1 scaling test. Signing is done by
  `node:crypto` (OpenSSL), whose Ed25519 signing does not branch on the
  secret. This unit's own code never reads private key material except to
  hand it to `node:crypto`. `verify`, `publicId`, `sessionId` and
  `comparePublicIds` handle only public data and are not constant-time.
- **Resources (the NQ-1 bound).** Inputs are fixed-size, except the `message`
  of `sign` and `verify` and the `value` of `signValue` and `verifyValue`.
  `sign` and `verify` cost O(n) time and O(n) memory in the message length n.
  `signValue` and `verifyValue` cost what `encode` costs (syrup contract,
  O(n log n) for fixed options) plus O(n) in the encoded length.
  `systemRandom(n)` costs O(n), with n ≤ 65536. Every other function costs
  O(1). The only recursion is inside `encode`, bounded by
  `maxDepth` (NQ-2).
- **Outside the contract.** Behaviour is unspecified, and checks must not
  exercise it, for:
  - `Uint8Array` arguments whose `ArrayBuffer` is detached, or is a
    `SharedArrayBuffer` that is modified during the call;
  - accessor properties or `Proxy` objects in arguments or `options` (as in
    the syrup contract);
  - subclasses of `PrivateKey`;
  - code that modifies `PrivateKey.prototype`, `node:crypto` or other globals;
  - timing;
  - calling the `CryptoError` constructor with arguments that violate its
    parameter types.

  The **Throws** rule applies to everything else.

## Requirements

### Constants and errors

- **CRYPTO-CONST-1** `PUBLIC_KEY_LENGTH`, `SIGNATURE_LENGTH`, `SEED_LENGTH`,
  `PUBLIC_ID_LENGTH`, `SESSION_ID_LENGTH` and `GIFT_ID_LENGTH` are the
  `number`s 32, 64, 32, 32, 32 and 32.
- **CRYPTO-ERR-1** `CryptoError` is a subclass of `Error`. Its `name` is
  `'CryptoError'`. Its `code` and `message` are the constructor arguments.
- **CRYPTO-ERR-2** Each failure throws the error class and code that the
  requirement describing it names. The contract's **Throws** rule lists every
  error that can be thrown. When several arguments are faulty, the first one in
  the contract's validation order is reported.

### Key pairs

- **CRYPTO-KEY-1** `keyPairFromSeed(seed)` derives the key pair from the 32
  seed bytes as RFC 8032 section 5.1.5 specifies:
  - h = SHA-512(seed);
  - the scalar s is the first 32 bytes of h, with bits 0–2 cleared, bit 255
    cleared and bit 254 set, read little-endian;
  - `publicKey` is the 32-byte encoding of [s]B.
  
  Every 32-byte seed is valid. Vectors R1–R5 and I6–I8.
- **CRYPTO-KEY-2** `keyPairFromSeed(seed)` throws `TypeError` if `seed` is not
  `instanceof Uint8Array`, and `CryptoError` `SEED_LENGTH` if its
  `byteLength` is not 32.
- **CRYPTO-KEY-3** A `KeyPair` result is a new frozen object with prototype
  `Object.prototype` and exactly the own enumerable properties `publicKey` and
  `privateKey`, in that order. `publicKey` is a 32-byte plain `Uint8Array` as
  in the contract's **Results**, and it is not frozen. `privateKey` is a
  genuine `PrivateKey`.
- **CRYPTO-KEY-4** A `PrivateKey` holds its own copy of everything it needs.
  Mutating the seed passed to `keyPairFromSeed`, or the `publicKey` of the
  returned `KeyPair`, after the call does not change what that `privateKey`
  signs or what `publicKeyOf` returns for it.
- **CRYPTO-KEY-5** `publicKeyOf(privateKey)` returns a new 32-byte array whose
  bytes equal the `publicKey` of the `KeyPair` that created `privateKey`. It
  throws `TypeError` if `privateKey` is not a genuine `PrivateKey`.
- **CRYPTO-KEY-6** `generateKeyPair(random)` validates `random` as in
  CRYPTO-RAND-2 and obtains 32 bytes from it as in CRYPTO-RAND-3. Its result
  is indistinguishable from `keyPairFromSeed` applied to those bytes: the
  `publicKey` bytes are equal, and the private key gives byte-identical
  `sign` results for every message. `generateKeyPair()` and
  `generateKeyPair(undefined)` use `systemRandom`.

### Private key representation

- **CRYPTO-PRIV-1** A *genuine* `PrivateKey` is an object that
  `keyPairFromSeed` or `generateKeyPair` returned as `privateKey`. Every
  genuine key satisfies `instanceof PrivateKey`. `sign`, `signValue` and
  `publicKeyOf` throw `TypeError` for any other value in the `privateKey`
  position. That includes `{}`, `null`, `Object.create(PrivateKey.prototype)`
  and `structuredClone(k)` of a genuine key `k`. Calling the constructor
  (for example `Reflect.construct(PrivateKey, [])`) throws `TypeError`.
- **CRYPTO-PRIV-2** A genuine key `k` satisfies all of these:
  - `Reflect.ownKeys(k)` is empty;
  - `Object.isFrozen(k)` is true;
  - `Object.getPrototypeOf(k) === PrivateKey.prototype`;
  - `Reflect.ownKeys(PrivateKey.prototype)` holds exactly `'constructor'`,
    `'toJSON'`, `Symbol.toStringTag` and
    `Symbol.for('nodejs.util.inspect.custom')`, in any order;
  - `Reflect.ownKeys(PrivateKey)` holds exactly `'length'`, `'name'` and
    `'prototype'`, in any order.
  
  `structuredClone(k)` therefore yields an empty plain object.
- **CRYPTO-PRIV-3** `k.toJSON()` throws `CryptoError` `PRIVATE_KEY_EXPORT`.
  So `JSON.stringify(k)`, and `JSON.stringify` of any value that contains `k`,
  throws that error.
- **CRYPTO-PRIV-4** `Object.prototype.toString.call(k)`, `String(k)` and
  `` `${k}` `` are each `'[object PrivateKey]'`. `util.inspect(k)` (from
  `node:util`) is exactly `'PrivateKey <redacted>'`, and
  `util.inspect({ k })` is exactly `'{ k: PrivateKey <redacted> }'`.
- **CRYPTO-PRIV-5** A `PrivateKey` has no `kind` property, own or inherited.
  So syrup `encode(k)` (through `unknown`) throws `SyrupError`
  `INVALID_VALUE`, and a key cannot be sent as data by accident.

### Signing

- **CRYPTO-SIGN-1** `sign(privateKey, message)` returns the 64-byte Ed25519
  signature of the message bytes that RFC 8032 section 5.1.6 defines. Its
  first 32 bytes are the encoding of R and its last 32 bytes are S,
  little-endian. This is pure Ed25519: no context string and no prehash. It is
  deterministic. A message of any length, including 0, may be signed. Vectors
  R1–R5.
- **CRYPTO-SIGN-2** `sign` throws `TypeError` if `privateKey` is not genuine
  (checked first) or `message` is not `instanceof Uint8Array`.
- **CRYPTO-SIGN-3** `signValue(privateKey, value, options)` first checks
  `privateKey` as `sign` does. It then calls syrup `encode(value, options)`
  and lets anything that throws propagate unchanged. Finally it returns
  `sign(privateKey, thoseBytes)`. Because `encode` is canonical, the entry
  order of a struct in `value` does not affect the signature (vectors SV4,
  SV5).

### Verification

Notation for CRYPTO-VER-1: p = 2^255 − 19; L = 2^252 +
27742317777372353535851937790883648493; d = −121665/121666 mod p; B is the
RFC 8032 base point. `R` = `signature[0..32)`, `Sb` = `signature[32..64)`, and
`A` = the 32 `publicKey` bytes, each exactly as given.

- **CRYPTO-VER-1** For a 32-byte `publicKey` and a 64-byte `signature`,
  `verify(publicKey, message, signature)` returns `true` if and only if all
  three conditions hold, and `false` otherwise.
  1. S, the little-endian integer of `Sb`, satisfies S < L.
  2. `A` decodes to a point A′ by RFC 8032 section 5.1.3, strictly. Let y be
     the little-endian integer of `A` with bit 255 cleared, and x₀ bit 255.
     Decoding fails if y ≥ p, if (y² − 1)/(d·y² + 1) has no square root mod p,
     or if that root is x = 0 and x₀ = 1. Otherwise A′ = (x, y), where x is
     the root with x mod 2 = x₀.
  3. Let k = SHA-512(`R` ‖ `A` ‖ `message`), read as a little-endian integer,
     mod L. The 32-byte RFC 8032 encoding of the point [S]B − [k]A′ equals
     `R` byte for byte. This is the *cofactorless* equation. It is equivalent
     to "`R` decodes strictly to a point R′ and [S]B = R′ + [k]A′".
  
  No other check is made. In particular, there is no check that A′ or R′ has
  prime order, so a small-order or mixed-order key verifies whenever the
  equation holds (vectors P1–P5).
- **CRYPTO-VER-2** CRYPTO-VER-1 implies the following, and each item is a
  checked property (vectors N1–N25, P1–P5). `verify` returns `false`:
  - when S ≥ L, including S + L, S + 8L and 2^256 − 1 for a valid S;
  - when `R` is not the canonical encoding of the computed point, including
    non-canonical encodings of the right point;
  - for an off-curve key;
  - for a signature that satisfies only the cofactored equation
    [8][S]B = [8]R′ + [8][k]A′;
  - for the 40 non-canonical public key encodings, even when the equation
    would hold for the point they decode to under a lenient decoder. As a
    byte test, these are exactly the keys for which either of these holds:
    - `(A[31] & 0x7f) === 0x7f`, `A[1]` to `A[30]` are all `0xff`, and
      `A[0] >= 0xed` (y ≥ p, 38 encodings);
    - `A` is `01 00…00 80` or `ec ff…ff ff` (x = 0 with x₀ = 1).
  
  Platform note, normative for implementers: on Node 22, `node:crypto`
  Ed25519 verification (OpenSSL) enforces S < L and condition 3, but decodes
  `A` leniently. It reduces y mod p and ignores x₀ when x = 0. So the
  implementation must apply the byte test above before calling `node:crypto`
  and return `false` when it matches. `node:crypto` does all the rest.
- **CRYPTO-VER-3** `verify` throws, in this order:
  - `TypeError` if `publicKey` is not `instanceof Uint8Array`;
  - `CryptoError` `PUBLIC_KEY_LENGTH` if its `byteLength` is not 32;
  - `TypeError` if `message` is not `instanceof Uint8Array`;
  - `TypeError` if `signature` is not `instanceof Uint8Array`;
  - `CryptoError` `SIGNATURE_LENGTH` if its `byteLength` is not 64.
  
  For arguments that pass these checks it never throws. If the platform
  throws while importing the key or verifying, `verify` returns `false`.
- **CRYPTO-VER-4** `verifyValue(publicKey, value, signature, options)` checks
  `publicKey` as `verify` does (`TypeError`, then `PUBLIC_KEY_LENGTH`). It
  then checks `signature` (`TypeError`, then `SIGNATURE_LENGTH`). Next it calls
  syrup `encode(value, options)` and lets anything that throws propagate
  unchanged. Finally it returns `verify(publicKey, thoseBytes, signature)`.
  It verifies the canonical re-encoding of `value`, never bytes that were
  received.
- **CRYPTO-VER-5** For every genuine key `k`, with `pk = publicKeyOf(k)`, and
  every message `m`, `verify(pk, m, sign(k, m))` is `true`. For every value
  `v` that `encode` accepts, `verifyValue(pk, v, signValue(k, v))` is `true`.
  If `b` is accepted by syrup `decode(b)` with default options, then
  `verifyValue(pk, decode(b), s)` equals `verify(pk, b, s)` for every 64-byte
  `s` (by SYRUP-DEC-17).

### Identifiers

- **CRYPTO-ID-1** `publicId(publicKey)` is SHA-256(SHA-256(P)), where P is
  the 35 bytes `33 32 3a` (ASCII `32:`) followed by the 32 key bytes. P is
  syrup `encode(publicKey)`, the Syrup ByteArray encoding of the key. The
  result has 32 bytes. Vectors I1–I8.
- **CRYPTO-ID-2** `publicId` throws `TypeError` if `publicKey` is not
  `instanceof Uint8Array`, and `CryptoError` `PUBLIC_KEY_LENGTH` if its
  `byteLength` is not 32. It does not check that the bytes are a valid or
  canonical point. Every 32-byte string has a Public Identifier (vector I9).
- **CRYPTO-SID-1** `sessionId(a, b)` is SHA-256(SHA-256(Q)), where Q is the
  69 bytes `70 72 6f 74 30` (ASCII `prot0`, no length prefix), then the lower
  of `a` and `b`, then the higher. Lower and higher are by syrup
  `compareBytes` (unsigned, bytewise). The result has 32 bytes. Vectors D1–D8.
- **CRYPTO-SID-2** `sessionId(a, b)` and `sessionId(b, a)` are byte-identical.
  When `a` and `b` have equal bytes, Q is `prot0` followed by those bytes
  twice. That case is not an error (vector D8).
- **CRYPTO-SID-3** `sessionId` checks `a`, then `b`. For each it throws
  `TypeError` if it is not `instanceof Uint8Array`, and `CryptoError`
  `PUBLIC_ID_LENGTH` if its `byteLength` is not 32.
- **CRYPTO-CMP-1** `comparePublicIds(a, b)` checks `a`, then `b`, as
  `sessionId` does. It then returns syrup `compareBytes(a, b)`: -1, 0 or 1.
  For two 32-byte arrays this equals `compareBytes(encode(a), encode(b))`,
  the bytewise comparison of their Syrup serializations that CapTP
  crossed-hellos resolution specifies. Vectors C1–C4.

### Randomness and gift IDs

- **CRYPTO-RAND-1** `systemRandom(n)` takes a `number` n for which
  `Number.isInteger(n)` holds and 0 ≤ n ≤ 65536 (`-0` counts as 0). It
  returns a new plain `Uint8Array` of n bytes from the platform CSPRNG
  (`node:crypto`). For any other argument, including a `bigint`, a numeric
  string, `NaN`, `1.5`, `-1` and `65537`, it throws `RangeError`.
- **CRYPTO-RAND-2** In `generateKeyPair(random)` and `generateGiftId(random)`,
  `random` is `systemRandom` when it is omitted or `undefined`. It is used as
  given when `typeof random === 'function'`. Anything else throws `TypeError`
  before any randomness is requested.
- **CRYPTO-RAND-3** *Obtaining 32 bytes from `random`*:
  1. call `random` exactly once, as a plain function (`this` is `undefined`),
     with the single argument 32;
  2. if that call throws, propagate the exception unchanged;
  3. if the result is not `instanceof Uint8Array`, or its `byteLength` is not
     32, throw `CryptoError` `RANDOM_SOURCE`;
  4. otherwise copy the 32 bytes in its view immediately, and never refer to
     the returned array again.
  
  A `Buffer` or a 32-byte view into a larger buffer is accepted.
- **CRYPTO-GIFT-1** `generateGiftId(random)` validates `random`
  (CRYPTO-RAND-2) and obtains 32 bytes as in CRYPTO-RAND-3. It returns them as
  a new plain `Uint8Array`, never the array `random` returned. With the
  default source, two calls return different bytes, except with probability
  2^-256.
- **CRYPTO-DET-1** Calling `keyPairFromSeed`, `publicKeyOf`, `sign`,
  `signValue`, `verify`, `verifyValue`, `publicId`, `sessionId` or
  `comparePublicIds` twice with the same argument bytes and values gives
  byte-identical (or equal boolean or number) results. Calling
  `generateKeyPair` or `generateGiftId` twice with sources that return the
  same bytes does the same. Only `systemRandom` reads the platform's
  randomness. No function of this unit reads the clock.

### Results and arguments

- **CRYPTO-OUT-1** Every `Uint8Array` returned, including `KeyPair.publicKey`,
  satisfies the contract's **Results** rule:
  - its prototype is `Uint8Array.prototype`;
  - `byteOffset === 0` and `byteLength === buffer.byteLength`;
  - it is a new object on every call;
  - it shares no memory with any argument, with the array a `RandomSource`
    returned, or with any other result.
- **CRYPTO-OUT-2** Only the bytes inside each argument view count, and a
  `Buffer` or other `Uint8Array` subclass is accepted wherever a `Uint8Array`
  is. For example, a 64-byte `subarray` of a larger buffer is a valid
  signature argument.
- **CRYPTO-OUT-3** No function mutates any argument. Mutating an argument
  after a call returns does not change that call's result or any later result
  (see also CRYPTO-KEY-4).

## Vectors

Notation:

- `hex('…')` is a test-side helper that returns a plain `Uint8Array` from hex
  digits;
- `symbol`, `struct`, `record`, `encode`, `decode` and `compareBytes` are
  from the syrup contract;
- `00{31}` means the byte `00` repeated 31 times, and `ff{30}` the byte `ff`
  repeated 30 times;
- `R2.publicKey`, `R1.seed`, `R2.signature`, `I1.publicId`, `SV1.signature`,
  `SV3.encoded` and similar mean the hex string in that row and column of
  these tables. For example, `hex(R2.publicKey + '00')` is R2's public key
  followed by one zero byte.

All byte columns are hex. Every vector is self-contained. How they were
checked: every vector was produced or checked by scripts run on Node v22.23.5
(bundled OpenSSL 3.5.9) using only `node:crypto`. Signatures, public keys and
`verify` results were checked twice. Once against `node:crypto` with the
CRYPTO-VER-2 byte test in front of it. Once against an independent BigInt
transcription of RFC 8032 sections 5.1.3–5.1.7, strict decoding,
cofactorless. The two agreed on every row. They also agreed on 4536 further
special-encoding cases, all 198 64-byte Wycheproof `ed25519_test.json` cases
and 900 random and mutated signatures. Syrup encodings were checked against a
hand encoder and against the generated syrup unit.

### R — RFC 8032 section 7.1 test vectors

For each row: `keyPairFromSeed(hex(seed)).publicKey` equals `public key`;
`sign(privateKey, hex(message))` equals `signature`; and
`verify(hex(public key), hex(message), hex(signature))` is `true`.

| # | RFC name | seed (RFC "SECRET KEY") | public key | message | signature |
|---|---|---|---|---|---|
| R1 | TEST 1 | `9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60` | `d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a` | `` (empty) | `e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b` |
| R2 | TEST 2 | `4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb` | `3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c` | `72` | `92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00` |
| R3 | TEST 3 | `c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7` | `fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025` | `af82` | `6291d657deec24024827e69c3abe01a30ce548a284743a445e3680d7db5ac3ac18ff9b538d16f290ae67f760984dc6594a7c15e9716ed28dc027beceea1ec40a` |
| R4 | TEST 1024 | `f5e5767cf153319517630f226876b86c8160cc583bc013744c6bf255f5cc0ee5` | `278117fc144c72340f67d0f2316e8386ceffbf2b2428c9c51fef7c597f1d426e` | the 1023 bytes below | `0aab4c900501b3e24d7cdf4663326a3a87df5e4843b2cbdb67cbf6e460fec350aa5371b1508f9f4528ecea23c436d94b5e8fcd4f681e30a6ac00a9704a188a03` |
| R5 | TEST SHA(abc) | `833fe62409237b9d62ec77587520911e9a759cec1d19755b7da901b96dca3d42` | `ec172b93ad5e563bf4932c70e1245034c35467ef2efd4d64ebf819683467e2bf` | `ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f` (= SHA-512 of ASCII `abc`) | `dc2a4459e7369633a52b1bf277839a00201009a3efbf3ecb69bea2186c26b58909351fc9ac90b3ecfdfbc7c66431e0303dca179c138ac17ad9bef1177331a704` |

R4's message is 1023 bytes. Join the 16 lines below with no separator:

```
08b8b2b733424243760fe426a4b54908632110a66c2f6591eabd3345e3e4eb98fa6e264bf09efe12ee50f8f54e9f77b1e355f6c50544e23fb1433ddf73be84d8
79de7c0046dc4996d9e773f4bc9efe5738829adb26c81b37c93a1b270b20329d658675fc6ea534e0810a4432826bf58c941efb65d57a338bbd2e26640f89ffbc
1a858efcb8550ee3a5e1998bd177e93a7363c344fe6b199ee5d02e82d522c4feba15452f80288a821a579116ec6dad2b3b310da903401aa62100ab5d1a36553e
06203b33890cc9b832f79ef80560ccb9a39ce767967ed628c6ad573cb116dbefefd75499da96bd68a8a97b928a8bbc103b6621fcde2beca1231d206be6cd9ec7
aff6f6c94fcd7204ed3455c68c83f4a41da4af2b74ef5c53f1d8ac70bdcb7ed185ce81bd84359d44254d95629e9855a94a7c1958d1f8ada5d0532ed8a5aa3fb2
d17ba70eb6248e594e1a2297acbbb39d502f1a8c6eb6f1ce22b3de1a1f40cc24554119a831a9aad6079cad88425de6bde1a9187ebb6092cf67bf2b13fd65f270
88d78b7e883c8759d2c4f5c65adb7553878ad575f9fad878e80a0c9ba63bcbcc2732e69485bbc9c90bfbd62481d9089beccf80cfe2df16a2cf65bd92dd597b07
07e0917af48bbb75fed413d238f5555a7a569d80c3414a8d0859dc65a46128bab27af87a71314f318c782b23ebfe808b82b0ce26401d2e22f04d83d1255dc51a
ddd3b75a2b1ae0784504df543af8969be3ea7082ff7fc9888c144da2af58429ec96031dbcad3dad9af0dcbaaaf268cb8fcffead94f3c7ca495e056a9b47acdb7
51fb73e666c6c655ade8297297d07ad1ba5e43f1bca32301651339e22904cc8c42f58c30c04aafdb038dda0847dd988dcda6f3bfd15c4b4c4525004aa06eeff8
ca61783aacec57fb3d1f92b0fe2fd1a85f6724517b65e614ad6808d6f6ee34dff7310fdc82aebfd904b01e1dc54b2927094b2db68d6f903b68401adebf5a7e08
d78ff4ef5d63653a65040cf9bfd4aca7984a74d37145986780fc0b16ac451649de6188a7dbdf191f64b5fc5e2ab47b57f7f7276cd419c17a3ca8e1b939ae49e4
88acba6b965610b5480109c8b17b80e1b7b750dfc7598d5d5011fd2dcc5600a32ef5b52a1ecc820e308aa342721aac0943bf6686b64b2579376504ccc493d97e
6aed3fb0f9cd71a43dd497f01f17c0e2cb3797aa2a2f256656168e6c496afc5fb93246f6b1116398a346f1a641f3b041e989f7914f90cc2c7fff357876e506b5
0d334ba77c225bc307ba537152f3f1610e4eafe595f6d9d90d11faa933a15ef1369546868a7f3a45a96768d40fd9d03412c091c6315cf4fde7cb68606937380d
b2eaaa707b4c4185c32eddcdd306705e4dc1ffc872eeee475a64dfac86aba41c0618983f8741c5ef68d3a101e8a3b8cac60c905c15fc910840b94c00a0b9d0
```

### I — Public Identifiers

`publicKey` = `keyPairFromSeed(hex(seed)).publicKey`. `inner` =
SHA-256(`33323a` ‖ `publicKey`), the 35-byte Syrup encoding of the key.
`publicId(publicKey)` equals `publicId`. Seeds I1–I5 are R1–R5.

| # | seed | publicKey | inner | publicId |
|---|---|---|---|---|
| I1 | `9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60` | `d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a` | `9b366b629639066f9993d1187b177aa44deb0e3fd5969485575bee151458fe16` | `51a54b65d5447aaab9bc99d31ed408d7c3d7db3a861ea14b1d42cc38362a0487` |
| I2 | `4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb` | `3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c` | `5bb967db2e92b7fde993461812eff10563fe822339438b28debbe25d422d8a26` | `0a3c065c8ff70a264ad3b319f04f8e25afc6f5ceb63a2655c389577eb2d96609` |
| I3 | `c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7` | `fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025` | `577a3d39dfb3d64433f678bb69ae540faad55e7683055e1224d53165c6f5b0a6` | `9022a02f34e2921a496e98a15457cf84ea611532c98e1b7b40be33e32ce7151c` |
| I4 | `f5e5767cf153319517630f226876b86c8160cc583bc013744c6bf255f5cc0ee5` | `278117fc144c72340f67d0f2316e8386ceffbf2b2428c9c51fef7c597f1d426e` | `2481aab966fb68b979acc6430786ab105f340966a970794708bf7bd1d25ed5dc` | `76056ff50ffac65e662ebd98c796a9c9e93728d667a69fbb1c662698c0cc260f` |
| I5 | `833fe62409237b9d62ec77587520911e9a759cec1d19755b7da901b96dca3d42` | `ec172b93ad5e563bf4932c70e1245034c35467ef2efd4d64ebf819683467e2bf` | `05109f84710d43b39f261cbef3d5893a6ead9c5544662a19b3e26bdf22275667` | `e845ba21d685fe683511c3e1950392ccd2994879c2e54e6b16627a59baa80572` |
| I6 | `0000000000000000000000000000000000000000000000000000000000000000` | `3b6a27bcceb6a42d62a3a8d02a6f0d73653215771de243a63ac048a18b59da29` | `3e3add588a32939d249eced34373ebdc2af1743c22c2c307508a87609d3d4953` | `ddf108202d501e4a86dff1b0e5bf95ab4dfe1a2a7f4835242b508b38bda7dee0` |
| I7 | `0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20` | `79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad049664` | `0aaba576ca077556fdce9366ba4906fd9196e93943950f329cac7bc4d02c6edb` | `ddcab291e843f64ab05bf79f0deef1ab80600109ea3b63c19e4cff3c4e7c0cf3` |
| I8 | `ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff` | `76a1592044a6e4f511265bca73a604d90b0529d1df602be30a19a9257660d1f5` | `9c2264fd7c2bffba7c89640203fffd5eee90a84f459cf7a45ea1a32f2d17ccea` | `1d5f8f8be11e44e7b2804b702b2edd11ce1d9888d326da999fc067a1f395264d` |

I9 (CRYPTO-ID-2): `publicId(hex('02' + '00'.repeat(31)))`, where the key is
an off-curve point, does not throw. The inner hash, SHA-256(`33323a02`
‖ `00{31}`), is
`a7f3ed5881e58b1c7d980eb75922e421c97237601e7199ba5b5d1499f5e025f4`. The
result is `d4ca39dc408afecdfd1b8a5e5f6c6bc7aab45593023a37899ad405502e4750bb`.

For Q1 only, not normative: hashing the raw 32 key bytes instead,
SHA-256(SHA-256(`publicKey`)), would give
`88d25bd4c15a334e9e34745730612a0c010eed4ab239e2b5fbca02c959c958be` for I1.

### D — Session IDs

`a` and `b` are the `publicId` values of the named I rows. `cmp` is
`comparePublicIds(a, b)`. `Q` is the 69-byte preimage (`70726f7430` = `prot0`,
then lower, then higher). `inner` = SHA-256(Q). `sessionId(a, b)` equals
`sessionId`.

| # | a | b | cmp | Q | inner | sessionId |
|---|---|---|---|---|---|---|
| D1 | I1 | I2 | 1 | `70726f74300a3c065c8ff70a264ad3b319f04f8e25afc6f5ceb63a2655c389577eb2d9660951a54b65d5447aaab9bc99d31ed408d7c3d7db3a861ea14b1d42cc38362a0487` | `fdaa65d6972b69ab707a3093ebe8ce7a51fcb98ca512e155477a524068da17ea` | `b27d1dbcd7c1a12807c0b5e198e746cd6c43b59a67564d744023653090cbe527` |
| D2 | I2 | I1 | -1 | same as D1 | same as D1 | `b27d1dbcd7c1a12807c0b5e198e746cd6c43b59a67564d744023653090cbe527` |
| D3 | I1 | I3 | -1 | `70726f743051a54b65d5447aaab9bc99d31ed408d7c3d7db3a861ea14b1d42cc38362a04879022a02f34e2921a496e98a15457cf84ea611532c98e1b7b40be33e32ce7151c` | `72fdafe82f98cb6a06c9219f2ab64898569ecacb264b3a2af1db879d30d2e621` | `013219f8bf3893758dcf5a186bd3a57f6fc5958ee935a956576e863ae190430b` |
| D4 | I2 | I3 | -1 | `70726f74300a3c065c8ff70a264ad3b319f04f8e25afc6f5ceb63a2655c389577eb2d966099022a02f34e2921a496e98a15457cf84ea611532c98e1b7b40be33e32ce7151c` | `9f66920b936151c7fcad3aa5d8184e56488dd6ac3338750f5d85e33a74e5e8ce` | `09599e851f2fe924ef391530aa4f5b1eaaadfc01e5a8793b8cefff96268bc4a3` |
| D5 | I4 | I5 | -1 | `70726f743076056ff50ffac65e662ebd98c796a9c9e93728d667a69fbb1c662698c0cc260fe845ba21d685fe683511c3e1950392ccd2994879c2e54e6b16627a59baa80572` | `b32422b4873fc599e78f8aa66cc4d7ca4c500c1f69bf8e982b20b167e2c041a0` | `1303ce441a5a7ef1f1b003b1de364bb4ad3504122a3d94588690fe82a5d62602` |
| D6 | I6 | I7 | 1 | `70726f7430ddcab291e843f64ab05bf79f0deef1ab80600109ea3b63c19e4cff3c4e7c0cf3ddf108202d501e4a86dff1b0e5bf95ab4dfe1a2a7f4835242b508b38bda7dee0` | `6afcf0941eddd88d452ee8bb8a7bd1b3b3d846911834323ee84867bc3e962ca3` | `84300ff198f620411b7e8c388987e82132379ee66745cd9d700d3a254839998b` |
| D7 | I7 | I8 | 1 | `70726f74301d5f8f8be11e44e7b2804b702b2edd11ce1d9888d326da999fc067a1f395264dddcab291e843f64ab05bf79f0deef1ab80600109ea3b63c19e4cff3c4e7c0cf3` | `8ab2ca013d0012afbb30a58a52aee0159c3a13f9fd78b97c235a5e5cfd2b40c5` | `e070a7a9356dd1826e2898e3eb6bb52d4247e9ff23d1b6562f997e7b486c12ff` |
| D8 | I1 | I1 | 0 | `70726f743051a54b65d5447aaab9bc99d31ed408d7c3d7db3a861ea14b1d42cc38362a048751a54b65d5447aaab9bc99d31ed408d7c3d7db3a861ea14b1d42cc38362a0487` | `ba2039067ffc2453e1705412842a484e127a503a5a66a9045219f245607531f1` | `b7b93abaf37bea66d66eecd20a93eba0db9a2734afc1a913935148aa909c3a38` |

D6 shows that the order depends on the IDs and not on the seeds: I6's seed
sorts below I7's, but I6's ID sorts above I7's.

### C — comparePublicIds

| # | call | result |
|---|---|---|
| C1 | `comparePublicIds(hex(I1.publicId), hex(I2.publicId))` | `1` (first bytes `51` > `0a`) |
| C2 | `comparePublicIds(hex(I2.publicId), hex(I1.publicId))` | `-1` |
| C3 | `comparePublicIds(hex(I3.publicId), hex(I3.publicId))` | `0` |
| C4 | `comparePublicIds(hex('80' + '00'.repeat(31)), hex('7f' + 'ff'.repeat(31)))` | `1` (unsigned) |

For C1–C4, `compareBytes(encode(a), encode(b))` gives the same result.

### SV — signValue / verifyValue

Key: `k = keyPairFromSeed(hex(R1.seed)).privateKey`, `pk` = R1's public key.
For each row:
- `encode(value)` equals `encoded`;
- `signValue(k, value)` and `sign(k, hex(encoded))` both equal `signature`;
- `verifyValue(pk, value, hex(signature))` is `true`;
- `verifyValue(hex(R2.publicKey), value, hex(signature))` is `false`.

Here `loc` stands for
`record(symbol("ocapn-peer"), [symbol("tcp-testing-only"), "a1b2c3", struct([["port", "4000"], ["host", "127.0.0.1"]])])`.

| # | value | encoded | signature |
|---|---|---|---|
| SV1 | `"hello"` | `352268656c6c6f` (`5"hello`) | `a3627446889d4ab22b950b8312ade0d58a7ac4abe33cc43eecbe27f50485749d2be64f440adf66a0843a5ff038b4c2d4789edfd6b6642bd7121db729528ec403` |
| SV2 | `[1n, 2n, 3n]` | `5b312b322b332b5d` (`[1+2+3+]`) | `d3048fbf6369b5ef846ea7c609b5776770c08f323ebfb13be26e284ba42e148b38ca0754b5949e47eda109a03a02770a29ddba3322dd13189709ffa128258c08` |
| SV3 | `record(symbol("my-location"), [loc])` | `3c3131276d792d6c6f636174696f6e3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e3e` (`<11'my-location<10'ocapn-peer16'tcp-testing-only6"a1b2c3{4"host9"127.0.0.14"port4"4000}>>`) | `ec36ec26635508466ff35297ce4f151a5917987368964767ce129e4a839842c867df98fe6ad27d314469449b8a349c49d19581d19584d969d8029bba0ec2fd02` |
| SV4 | `struct([[symbol("b"), true], [symbol("a"), hex('00ff')]])` | `7b312761323a00ff312762747d` | `57c911874090e2623230bf58aad69bea8f662235050ec4f9becee33235440941058d1dabd87386fcda5ab5df208dba6764d87ef0dffcba2bfdda4e78a1ef490f` |
| SV5 | `struct([[symbol("a"), hex('00ff')], [symbol("b"), true]])` | same as SV4 | same as SV4 |
| SV6 | `record(symbol("desc:handoff-give"), [hex(R2.publicKey), loc, hex('11'.repeat(32)), hex(I1.publicId), hex('22'.repeat(32))])` | `3c313727646573633a68616e646f66662d6769766533323a3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a51a54b65d5447aaab9bc99d31ed408d7c3d7db3a861ea14b1d42cc38362a048733323a22222222222222222222222222222222222222222222222222222222222222223e` (235 bytes) | `72b53fba174205df4f35d4bcd0df944f034214b12f5b108a62a460830c31f5b5ebc75e86d94e669fd820a42915879d61f9e8909022fb504b4f7ef89e50b2870a` |
| SV7 | `hex('')` | `303a` (`0:`) | `4a904702ac65e623520fa0f9c69f6c78788199b0e75bd0938bdf3c763bd4e1b37e6e61afbec24ed068cec75332a88059f3e063a80931f9371b06bc60512fe00c` |

SV-E1 (CRYPTO-VER-5): `verifyValue(pk, decode(hex(SV3.encoded)), hex(SV3.signature))` is `true`.

SV-E2 (CRYPTO-SIGN-3 and CRYPTO-VER-4, errors propagate):
- `signValue(k, undefined)` (through `unknown`) throws `SyrupError`
  `INVALID_VALUE`;
- `signValue(k, [[]], { maxDepth: 1 })` throws `SyrupError` `LIMIT_DEPTH`;
- `signValue(k, "x", null)` (through `unknown`) throws `RangeError`;
- `verifyValue(pk, undefined, hex(SV1.signature))` (through `unknown`)
  throws `SyrupError` `INVALID_VALUE`.

SV-E3 (CRYPTO-VER-4 order): `verifyValue(hex('00'), undefined,
hex(SV1.signature))` (through `unknown`) throws `CryptoError`
`PUBLIC_KEY_LENGTH`. `verifyValue(pk, undefined, hex('00'))` throws
`CryptoError` `SIGNATURE_LENGTH`, not `SyrupError`.

### N — verify returns false

Each row: `verify(hex(publicKey), hex(message), hex(signature))` is `false`,
and it does not throw. Rows N1–N16 modify R2 (key `3d40…660c`, message `72`,
signature `92a0…0c00`). The "node:crypto alone" column is what
`crypto.verify(null, …)` returns without the CRYPTO-VER-2 byte test. It is
given for implementers and is not itself checked.

| # | case | publicKey | message | signature | node:crypto alone |
|---|---|---|---|---|---|
| N1 | message bit flipped | `3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c` | `73` | `92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00` | false |
| N2 | message extended | `3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c` | `7200` | `92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00` | false |
| N3 | message empty | `3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c` | `` | `92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00` | false |
| N4 | R byte 0 bit 0 flipped | `3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c` | `72` | `93a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00` | false |
| N5 | R byte 31 bit 7 (x sign) flipped | `3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c` | `72` | `92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb695a085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00` | false |
| N6 | S byte 0 bit 0 flipped | `3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c` | `72` | `92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da095ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00` | false |
| N7 | S byte 31 bit 7 set (S ≥ 2^255) | `3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c` | `72` | `92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c80` | false |
| N8 | S replaced by S + L (same scalar mod L) | `3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c` | `72` | `92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69daf52db7415978abc61b2c2eb6aeebfca0387b2eaeb4302aeeb00d291612bb0c10` | false |
| N9 | S replaced by S + 8L | `3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c` | `72` | `92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da70f96fcc112e2c2ff875f32ac5c01533397b2eaeb4302aeeb00d291612bb0c80` | false |
| N10 | S replaced by L | `3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c` | `72` | `92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69daedd3f55c1a631258d69cf7a2def9de1400000000000000000000000000000010` | false |
| N11 | S replaced by 2^256 − 1 | `3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c` | `72` | `92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69daffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff` | false |
| N12 | key byte 0 bit 0 flipped (still on the curve) | `3c4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c` | `72` | `92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00` | false |
| N13 | key byte 31 bit 7 (x sign) flipped (on the curve) | `3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4668c` | `72` | `92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00` | false |
| N14 | wrong key (R1's key, R2's message and signature) | `d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a` | `72` | `92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00` | false |
| N15 | signature all zero | `3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c` | `72` | `00{64}` | false |
| N16 | R and S swapped | `3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c` | `72` | `085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c0092a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da` | false |
| N17 | key off the curve (y = 2) | `02` `00{31}` | `72` | `01` `00{63}` | false |
| N18 | key = identity, R = identity, S = L | `01` `00{31}` | `72` | `01` `00{31}` `edd3f55c1a631258d69cf7a2def9de1400000000000000000000000000000010` | false |
| N19 | key = identity encoded non-canonically (y = p + 1) | `ee` `ff{30}` `7f` | `72` | `01` `00{63}` | **true** |
| N20 | key = identity with x₀ = 1 | `01` `00{30}` `80` | `72` | `01` `00{63}` | **true** |
| N21 | key = order-2 point (y = p − 1) with x₀ = 1 | `ec` `ff{31}` | `6d31` | `01` `00{63}` | **true** |
| N22 | key = order-4 point encoded non-canonically (y = p) | `ed` `ff{30}` `7f` | `6e30` | `01` `00{63}` | **true** |
| N23 | R = identity encoded non-canonically (y = p + 1); key = identity, S = 0 | `01` `00{31}` | `72` | `ee` `ff{30}` `7f` `00{32}` | false |
| N24 | R = identity with x₀ = 1; key = identity, S = 0 | `01` `00{31}` | `72` | `01` `00{30}` `80` `00{32}` | false |
| N25 | mixed-order key, signature valid only under the cofactored equation (k ≡ 6 mod 8) | `9158312a9a8d6e3b34c891d6d61444f8b8211c5117ebad15bdb0bd68b07e0245` | `7130` | `2c7a9b7149d718607b35164e1cdc3fb4c326eb37e20e9723b50b00f6724ddc5d71c46dc991405fb93119adf471912eb65421c919c8183847dcb4b87e0482b100` | false |

In N17–N24, juxtaposed hex parts are concatenated: `01` `00{63}` is 64 bytes,
the identity encoding followed by S = 0. N19–N22 are the cases where the
CRYPTO-VER-2 byte test changes the platform's answer. N25's key is
[s]B + T, where s is R1's scalar and T is the order-8 point
`c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a`. Its
signature was made with s over that key's bytes.

### P — verify returns true (edge classes, CRYPTO-VER-1 "no other check")

| # | case | publicKey | message | signature |
|---|---|---|---|---|
| P1 | key = identity (small order), R = identity, S = 0 | `01` `00{31}` | `` | `01` `00{63}` |
| P2 | same, another message (any message verifies) | `01` `00{31}` | `72` | `01` `00{63}` |
| P3 | key = order-4 point `00{32}` (k ≡ 0 mod 4) | `00{32}` | `6e35` | `01` `00{63}` |
| P4 | key = order-2 point `ec ff{30} 7f` (k even) | `ec` `ff{30}` `7f` | `6d31` | `01` `00{63}` |
| P5 | mixed-order key (as N25), k ≡ 0 mod 8 | `9158312a9a8d6e3b34c891d6d61444f8b8211c5117ebad15bdb0bd68b07e0245` | `713131` | `31aed49828d2be86d024fab9f84cd3a3fd47106c4cff24580943e5133debfc02e4b3a461967b95eb1ef8660b020e175ba9fa5adda4f5dd4a685f5ea0c57cc90b` |

### T — argument errors

`pk2`, `m2` and `s2` are R2's public key, message and signature. `k` is R1's
private key.

| # | call | result |
|---|---|---|
| T1 | `verify(pk2.subarray(0, 31), m2, s2)` | `CryptoError` `PUBLIC_KEY_LENGTH` |
| T2 | `verify(hex(R2.publicKey + '00'), m2, s2)` (33 bytes) | `CryptoError` `PUBLIC_KEY_LENGTH` |
| T3 | `verify(hex(''), m2, s2)` | `CryptoError` `PUBLIC_KEY_LENGTH` |
| T4 | `verify(pk2, m2, s2.subarray(0, 63))` | `CryptoError` `SIGNATURE_LENGTH` (`node:crypto` alone returns `false`) |
| T5 | `verify(pk2, m2, hex(R2.signature + '00'))` (65 bytes) | `CryptoError` `SIGNATURE_LENGTH` |
| T6 | `verify(pk2, m2, hex(''))` | `CryptoError` `SIGNATURE_LENGTH` |
| T7 | `verify(hex('00'), m2, hex('00'))` | `CryptoError` `PUBLIC_KEY_LENGTH` (key checked first) |
| T8 | `verify(pk2, 'r', s2)` (through `unknown`) | `TypeError` |
| T9 | `verify(Array.from(pk2), m2, hex('00'))` (through `unknown`) | `TypeError` (key kind before signature length) |
| T10 | `verify(pk2, null, hex('00'))` (through `unknown`) | `TypeError` (message before signature length) |
| T11 | `verify(pk2, m2, 0n)` (through `unknown`) | `TypeError` |
| T12 | `keyPairFromSeed(new Uint8Array(31))`, `keyPairFromSeed(new Uint8Array(33))` | `CryptoError` `SEED_LENGTH` |
| T13 | `keyPairFromSeed('00'.repeat(32))` (through `unknown`) | `TypeError` |
| T14 | `publicId(new Uint8Array(33))`, `publicId(new Uint8Array(0))` | `CryptoError` `PUBLIC_KEY_LENGTH` |
| T15 | `sessionId(new Uint8Array(31), new Uint8Array(32))`, `sessionId(new Uint8Array(32), new Uint8Array(64))` | `CryptoError` `PUBLIC_ID_LENGTH` |
| T16 | `sessionId(new Uint8Array(31), 5)` (through `unknown`) | `CryptoError` `PUBLIC_ID_LENGTH` (first argument checked first) |
| T17 | `comparePublicIds(new Uint8Array(32), new Uint8Array(33))` | `CryptoError` `PUBLIC_ID_LENGTH` |
| T18 | `sign({}, m2)`, `sign(Object.create(PrivateKey.prototype), m2)`, `sign(structuredClone(k), m2)`, `publicKeyOf(null)` (through `unknown`) | `TypeError` |
| T19 | `sign(k, [0x72])` (through `unknown`) | `TypeError` |
| T20 | `signValue({}, undefined)` (through `unknown`) | `TypeError` (key checked before encoding) |
| T21 | `Reflect.construct(PrivateKey, [])` | `TypeError` |
| T22 | `verify(pk2, Buffer.from('r'), Buffer.from(s2))` | `true` (Buffers accepted) |
| T23 | `verify(hex('00' + R2.publicKey + '00').subarray(1, 33), hex('007200').subarray(1, 2), s2)` | `true` (views) |

### G — randomness, key generation and gift IDs

`fixed(h)` is a test-side `RandomSource` that records its calls (`this` and
the arguments) and returns `hex(h)`. `seedR1` is R1's seed.

| # | call | result |
|---|---|---|
| G1 | `generateKeyPair(fixed(seedR1))` | `publicKey` equals R1's public key; `sign(privateKey, hex(''))` equals R1's signature; the source was called once, with `this === undefined` and arguments `[32]` |
| G2 | `generateKeyPair(fixed('00'.repeat(31)))`, `generateKeyPair(fixed('00'.repeat(33)))` | `CryptoError` `RANDOM_SOURCE` |
| G3 | `generateKeyPair(() => [1, 2])`, `generateKeyPair(() => undefined)` (through `unknown`) | `CryptoError` `RANDOM_SOURCE` |
| G4 | `generateKeyPair(() => { throw e })` for some `e = new Error('x')` | throws `e` itself (`===`) |
| G5 | `generateKeyPair(5)`, `generateKeyPair(null)` (through `unknown`) | `TypeError` |
| G6 | `generateGiftId(fixed('07'.repeat(32)))` | 32 bytes `07`; the result is not the array the source returned; mutating that array afterwards does not change the result |
| G7 | `generateGiftId(() => hex('aa' + '07'.repeat(32) + 'bb').subarray(1, 33))` | 32 bytes `07` (view accepted) |
| G8 | `generateGiftId(() => Buffer.alloc(32, 9))` | 32 bytes `09`, with prototype `Uint8Array.prototype` |
| G9 | `generateGiftId(fixed('07'.repeat(16)))` | `CryptoError` `RANDOM_SOURCE` |
| G10 | `generateGiftId()`, twice | two 32-byte plain arrays with different bytes |
| G11 | `generateKeyPair()` | a `KeyPair`; `verify(kp.publicKey, m, sign(kp.privateKey, m))` is `true` for `m = hex('72')` |
| G12 | `systemRandom(0)`, `systemRandom(-0)`, `systemRandom(32)`, `systemRandom(65536)` | plain `Uint8Array`s of lengths 0, 0, 32 and 65536 |
| G13 | `systemRandom(-1)`, `systemRandom(1.5)`, `systemRandom(65537)`, `systemRandom(NaN)`, `systemRandom(32n)`, `systemRandom('32')` (through `unknown` where needed) | `RangeError` |

### K — private key representation

`kp = keyPairFromSeed(hex(seedR1))`, `k = kp.privateKey`.

| # | expression | result |
|---|---|---|
| K1 | `Reflect.ownKeys(k)`, `Object.isFrozen(k)`, `k instanceof PrivateKey` | `[]`, `true`, `true` |
| K2 | `JSON.stringify(k)`, `JSON.stringify({ a: [k] })` | each throws `CryptoError` `PRIVATE_KEY_EXPORT` |
| K3 | `util.inspect(k)`, `util.inspect({ k })` | `'PrivateKey <redacted>'`, `'{ k: PrivateKey <redacted> }'` |
| K4 | `String(k)`, `Object.prototype.toString.call(k)` | `'[object PrivateKey]'` each |
| K5 | `encode(k)` (through `unknown`) | throws `SyrupError` `INVALID_VALUE` |
| K6 | `structuredClone(k)` | an object with no own properties; `sign` of it throws `TypeError` |
| K7 | `Object.keys(kp)`, `Object.isFrozen(kp)`, `Object.getPrototypeOf(kp)` | `['publicKey', 'privateKey']`, `true`, `Object.prototype` |
| K8 | `const s = hex(seedR1); const kp2 = keyPairFromSeed(s); s.fill(0); kp2.publicKey.fill(0);` then `sign(kp2.privateKey, hex(''))` and `publicKeyOf(kp2.privateKey)` | R1's signature and R1's public key |
| K9 | `publicKeyOf(k) !== publicKeyOf(k)`, and both equal R1's public key | `true` |

## Decisions

- **D1: Follow the Nov 2026 drafts. There is no test-suite compatibility
  profile (owner).** The older ocapn-test-suite uses gcrypt s-expression lists
  for keys and signatures, and hashes those lists for IDs
  (`utils/captp_types.py`, `utils/captp.py`). We do not follow it.
  (upstream-divergences items 37, 38, 58.)
- **D2: A public key is the raw 32 bytes and a signature is the raw 64 bytes
  R‖S (owner).** This is RFC 8032 pure Ed25519, with no context and no
  prehash. Source: CapTP §Public Key and §Signature.
- **D3: Verification is strict RFC 8032, cofactorless.** It enforces S < L,
  decodes the public key strictly per §5.1.3, and checks R by its canonical
  encoding. The cofactorless equation and the S check are what Node 22's
  `node:crypto` (OpenSSL) does. Strict key decoding is not. OpenSSL decodes
  keys leniently, so the spec adds a byte test (CRYPTO-VER-2) that needs no
  point arithmetic and no dependency. There is no prime-order or small-order
  check: RFC 8032 does not require one, and the platform does not do one
  (see Q3). The drafts are silent on strictness (divergences item 38).
  Strictness gives each key point exactly one accepted encoding. That matters
  because the Public Identifier hashes the key bytes.
- **D4: Public Identifier = SHA-256(SHA-256(Syrup ByteArray encoding of the
  key)) (owner).** The preimage is the 35 bytes `32:`‖key. (Divergences item
  39 says "34 bytes", which is a miscount: 3 + 32 = 35.) The draft's
  "serialize" is ambiguous (Q1).
- **D5: Session ID = SHA-256(SHA-256(ASCII "prot0" ‖ lower ‖ higher))
  (owner).** The order is ascending unsigned bytewise (`compareBytes`), and
  "prot0" is 5 raw bytes, not a Syrup string. This agrees with the test suite
  (divergences item 40). Equal IDs are computed, not rejected. Whether a peer
  that presents our own key is an error is a decision for the session node.
- **D6: The crossed-hellos comparison is `comparePublicIds`.** CapTP compares
  the two Public Identifiers "in their syrup serialization" bytewise. Both
  serializations start with the same `32:`, so this equals comparing the raw
  IDs, and the helper adds length validation. Which two IDs are compared, and
  which session is aborted, belongs to the session node (divergences item 41).
- **D7: A wrong length throws. Wrong content returns `false`.** Key and
  signature lengths are fixed by the wire format, and later nodes must check
  them when they parse messages (divergences item 37: abort). A wrong length
  is a malformed message, not a failed verification. One rule covers every
  function that takes a key, ID or signature, including `publicId`, which has
  no boolean to return. Once lengths are right, `verify` never throws, so a
  forged or garbage signature can never become an exception.
- **D8: A private key is an opaque class instance whose key material lives in
  `#private` state.** Raw seed bytes were rejected. A seed in a `Uint8Array`
  is indistinguishable from data: it would be logged, `JSON.stringify`d
  (as `{"0":…}`), Syrup-encoded as a ByteArray and sent. The class has no own
  properties, its `toJSON` throws, `util.inspect` shows only
  `PrivateKey <redacted>`, `structuredClone` loses it, and syrup `encode`
  rejects it. Node does not show `#private` fields even with `showHidden`
  (checked on Node 22). Nothing exports the key. Per-session keys are
  ephemeral, and tests that need known keys derive them from known seeds. The
  brand check (CRYPTO-PRIV-1) makes forged look-alikes fail loudly.
- **D9: Randomness is injected through `RandomSource`, and key generation is
  derivation from a seed.** `generateKeyPair(random)` is
  `keyPairFromSeed(random(32))`, so key generation is deterministic under
  test (DET-2). The unit never calls platform key generation
  (`generateKeyPairSync`). `systemRandom` is the only CSPRNG call, which is
  why the frontmatter says `randomness: true`. Later nodes that need
  randomness should take a `RandomSource` and default it to `systemRandom`.
- **D10: Signing a value means signing `encode(value)`, and verifying a value
  means re-encoding it.** This follows CapTP §desc:sig-envelope ("The OCapN
  encoding provides canonicalization") and divergences item 6. By
  SYRUP-DEC-17, the re-encoding of a decoded value equals the received bytes.
  `EncodeOptions` pass through, so a caller that decodes deeper than the
  default can re-encode just as deep. What is signed in each protocol
  position (for example `<my-location …>`, item 17) is decided by later nodes.
- **D11: Arguments are validated at runtime even though the types already
  say so.** Later nodes pass fields of decoded messages (`SyrupValue`), so a
  missed type check upstream must fail as a `TypeError` here, not as a
  platform exception or a wrong hash.
- **D12: Gift IDs are always generated as exactly 32 bytes** (CapTP
  §Depositing the gift, §desc:handoff-give). Which lengths are accepted when
  a gift ID is received (divergences item 53) is for the handoff node.
- **D13: No timing guarantees in the contract.** Signing relies on OpenSSL's
  constant-time Ed25519. Everything else handles public data. Timing cannot
  be checked reliably in this framework.
- **D14: Results are plain, fresh `Uint8Array`s,** as in the syrup contract,
  even though `node:crypto` returns `Buffer`s. Callers can then compare
  results, freeze them and pass them to syrup uniformly.
- **D15: Out of scope here:** the `crypto-version` string (divergences item
  14), what signatures cover, and session or handoff validation. Those belong
  to the session and handoff nodes.

## Open questions

- **Q1: Public Identifier preimage.** CapTP §Public Identifier says
  "serialize the per session public key", then hash twice. We hash the Syrup
  encoding `32:`‖key (owner decision, D4). The other plausible reading hashes
  the raw 32 bytes. For I1 that would give `88d25bd4…c958be` instead of
  `51a54b65…2a0487`. This must be confirmed with upstream and other
  implementations (Goblins, Endo). A change affects CRYPTO-ID-1, all of table
  I, and through the IDs all of table D, C1–C3 and SV6.
- **Q2: Verification strictness and interoperability.** We verify strictly
  (RFC 8032 cofactorless, strict key decoding, S < L). Other OCapN
  implementations may use other rules, such as cofactored verification,
  ZIP-215 or lenient key decoding. Their verification libraries were not
  surveyed for this node. With those rules, a signature that one peer accepts
  could be rejected by another. Only adversarially constructed signatures are
  affected, never honestly generated ones. Should OCapN pin one rule? A
  change affects CRYPTO-VER-1 and CRYPTO-VER-2, vectors N19–N22 and N25, and
  possibly P1–P5.
- **Q3: Small-order and mixed-order public keys.** `verify` accepts them
  whenever the cofactorless equation holds (P1–P5). With the identity key,
  `01 00…00`, the signature R = identity, S = 0 verifies every message.
  Honest key generation never produces such keys. A peer that uses one only
  makes its own signatures forgeable, for example the `desc:handoff-receive`
  that its `receiver-key` authorises. Should this node reject small-order keys
  in `verify`, or should the session node reject them at `op:start-session`?
  If this node rejects them, the rejection needs an order-8 multiplication
  test, which `node:crypto` does not offer. The test could be done with
  BigInt arithmetic or by comparing against the 8 known small-order
  encodings. Mixed-order keys would need a full scalar multiplication by L.
  A change affects CRYPTO-VER-1 and CRYPTO-VER-2, and vectors P1–P5.

### Pending corrections (found by generation 1; apply at the next revision)

Defects in this node, not owner decisions. Parked here so the locked unit
stays fresh.

- **CRYPTO-ERR-1:** unpinned whether `name` and `code` are own enumerable
  properties. (Same gap in `syrup` and `locators`; settle once for all nodes.)
- **CRYPTO-PRIV-2:** unpinned whether `Symbol.toStringTag` is a getter or a
  data property, whether `PrivateKey` and its prototype are frozen, and the
  constructor's `length`.
- **`toJSON` with a non-genuine receiver:** say explicitly that it throws
  `PRIVATE_KEY_EXPORT` for any `this`.
- **CRYPTO-KEY-3:** silent on non-enumerable own properties of a `KeyPair`.
- **CRYPTO-PRIV-4:** exact `util.inspect` output is pinned for two forms only;
  other options are covered only by "no seed bytes appear".
- **Throws rule:** an object that passes `instanceof Uint8Array` without being
  a real typed array is neither covered nor declared outside the contract.
- **CRYPTO-RAND-1:** list `Infinity`, `undefined` and symbols explicitly.
- **Intro:** "every function except `systemRandom` is deterministic given its
  arguments" contradicts the defaulted `generateKeyPair()` / `generateGiftId()`;
  the Contract and CRYPTO-DET-1 have it right.
- **Not observable within the contract:** CRYPTO-DET-1 (no clock, only
  `systemRandom` reads randomness), CRYPTO-RAND-2 ordering, CRYPTO-RAND-3
  "copy immediately", CRYPTO-VER-3 "platform throws → false". Either restate
  them in observable terms or mark them as design rules outside Requirements.
