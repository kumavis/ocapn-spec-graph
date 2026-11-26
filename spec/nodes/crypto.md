---
id: crypto
kind: behaviour
depends: [syrup]
upstream:
  - ocapn:draft-specifications/CapTP Specification.md
  - ocapn-test-suite:utils/captp.py
  - ocapn-test-suite:utils/captp_types.py
randomness: true   # systemRandom is the only caller of the CSPRNG (D9)
---
# Crypto: Ed25519 keys and signatures, their wire forms, Public Identifiers, Session IDs, gift IDs

This unit provides the cryptographic primitives that CapTP needs, and nothing
about sessions, messages or records. It covers Ed25519 per-session key pairs
(RFC 8032, pure Ed25519). In this API a public key is 32 raw bytes and a
signature is 64 raw bytes, R‖S; on the wire both are the gcrypt-style Syrup
lists of the pinned CapTP draft, and this unit converts between the two. It
signs and verifies byte strings, and Syrup values through their canonical
encoding, and fully validates a received public key. It computes the Public
Identifier of a public key, the Session ID of two Public Identifiers, and the
byte order of Public Identifiers that crossed-hellos resolution uses. It also
generates 32-byte random gift IDs. Every function is deterministic given its
arguments, except `systemRandom` and `generateKeyPair` / `generateGiftId`
called without a `random` (they then use `systemRandom`). Later nodes
(session, handoff) decide *what* is signed, compared, validated or generated,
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
  | 'PUBLIC_KEY_LENGTH'    // a public key argument is not 32 bytes
  | 'SIGNATURE_LENGTH'     // a signature argument is not 64 bytes
  | 'SEED_LENGTH'          // a seed argument is not 32 bytes
  | 'PUBLIC_ID_LENGTH'     // a Public Identifier argument is not 32 bytes
  | 'RANDOM_SOURCE'        // a RandomSource returned something other than 32 bytes
  | 'PRIVATE_KEY_EXPORT'   // an attempt to serialise a PrivateKey (toJSON)
  | 'MALFORMED_STRUCTURE'; // publicKeyFromSyrup / signatureFromSyrup: not the exact wire structure

export declare class CryptoError extends Error {
  readonly name: 'CryptoError';
  readonly code: CryptoErrorCode;
  constructor(code: CryptoErrorCode, message: string);
}

// ---------- Randomness ----------

/** Returns `length` random bytes. Called by this unit only with length 32. */
export type RandomSource = (length: number) => Uint8Array;

/** The system CSPRNG. */
export declare const systemRandom: RandomSource;

// ---------- Keys ----------

/** An Ed25519 private key. Opaque: its key material cannot be read back
 *  (CRYPTO-PRIV-2 to CRYPTO-PRIV-5). Only keyPairFromSeed and
 *  generateKeyPair create instances. */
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

/** Full validation of a received public key: canonical encoding of a curve
 *  point in the prime-order subgroup, not the identity (CRYPTO-PKV-1).
 *  Costs one scalar multiplication: call it once per received key. */
export declare function isValidPublicKey(publicKey: Uint8Array): boolean;

// ---------- Signatures ----------

/** RFC 8032 Ed25519 signature (pure, no context, no prehash): 64 bytes R‖S. */
export declare function sign(privateKey: PrivateKey, message: Uint8Array): Uint8Array;

/** Strict RFC 8032 verification, cofactorless, small-order keys rejected (CRYPTO-VER-1). */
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

// ---------- Wire representations (CRYPTO-WIRE-1 to CRYPTO-WIRE-5) ----------

/** ['public-key ['ecc ['curve 'Ed25519] ['flags 'eddsa] ['q <32 bytes>]]] */
export declare function publicKeyToSyrup(publicKey: Uint8Array): SyrupValue;

/** The 32 q bytes of exactly that structure; anything else throws MALFORMED_STRUCTURE. */
export declare function publicKeyFromSyrup(value: SyrupValue): Uint8Array;

/** ['sig-val ['eddsa ['r <first 32 bytes>] ['s <last 32 bytes>]]] */
export declare function signatureToSyrup(signature: Uint8Array): SyrupValue;

/** r ‖ s (64 bytes) of exactly that structure; anything else throws MALFORMED_STRUCTURE. */
export declare function signatureFromSyrup(value: SyrupValue): Uint8Array;

// ---------- Identifiers ----------

/** SHA-256(SHA-256(encode(publicKeyToSyrup(publicKey)))): a 96-byte preimage. */
export declare function publicId(publicKey: Uint8Array): Uint8Array;

/** SHA-256(SHA-256("prot0" ‖ lower ‖ higher)), the two IDs ordered by compareBytes. */
export declare function sessionId(publicIdA: Uint8Array, publicIdB: Uint8Array): Uint8Array;

/** compareBytes(a, b) on two 32-byte Public Identifiers. */
export declare function comparePublicIds(a: Uint8Array, b: Uint8Array): -1 | 0 | 1;

/** A fresh copy of random(32). */
export declare function generateGiftId(random?: RandomSource): Uint8Array;
```

Observable behaviour that the types do not show:

- **Closed world.** What this Contract and the Requirements do not state is
  outside the contract (decision `closed-world-contracts`). Arguments are
  assumed to be genuine values of their declared types. The honest mistakes
  this unit does detect are listed under Throws.
- **Throws.** A function throws only these:
  - `TypeError` for a `Uint8Array` parameter whose argument is not
    `instanceof Uint8Array`, a `privateKey` that is not a genuine `PrivateKey`
    (CRYPTO-PRIV-1), or a `random` argument that is neither `undefined` nor a
    function (CRYPTO-RAND-2);
  - `CryptoError` with the codes listed above: for a `Uint8Array` of the wrong
    length, a bad `RandomSource` result, from `toJSON`, and from the two
    `…FromSyrup` functions;
  - `RangeError` from `systemRandom` for a bad length (CRYPTO-RAND-1);
  - from `signValue` and `verifyValue`, whatever syrup `encode` throws,
    unchanged (`RangeError` for invalid `options`, `SyrupError` for an
    unencodable value or a size or depth limit);
  - whatever a caller-supplied `RandomSource` throws, unchanged.

  `message` texts are not part of the contract. `verify` and
  `isValidPublicKey` never throw for arguments of the right kind and length,
  whatever their bytes, and `verifyValue` throws for such arguments only what
  `encode` throws.
- **Validation order.** Arguments are checked one at a time, in parameter
  order, each completely (kind, then length) before the next, and the first
  failure is thrown. `verifyValue` checks `publicKey`, then `signature`, and
  only then calls `encode(value, options)` (CRYPTO-VER-4). No `RandomSource`
  is called before validation succeeds.
- **Views.** A `Uint8Array` argument, or a byte array inside a `SyrupValue`
  argument, means exactly the bytes in its view, from `byteOffset` for
  `byteLength` bytes. A `Buffer` or any other subclass is accepted.
- **Results.** Each `Uint8Array` a function returns (the `publicKey` of a
  `KeyPair` and the byte arrays inside the lists that `publicKeyToSyrup` and
  `signatureToSyrup` return included) is a new plain `Uint8Array`
  (`Object.getPrototypeOf(x) === Uint8Array.prototype`, never a `Buffer`). It
  owns its `ArrayBuffer` exclusively (`byteOffset === 0`,
  `byteLength === buffer.byteLength`) and shares memory with no argument and
  no other result. Every list returned by `…ToSyrup`, inner lists included,
  is a new frozen array; a `KeyPair` is a new frozen object.
- **No mutation, no retention.** No function mutates its arguments. Mutating
  an argument, or the array a `RandomSource` returned, after the call returns
  changes neither that call's result nor any later result.
- **Private keys** cannot be read back: no property, no `JSON.stringify`, no
  `structuredClone`, no `util.inspect` rendering and no syrup `encode` yields
  the key material (CRYPTO-PRIV-2 to CRYPTO-PRIV-5). No function exports a
  seed or a private scalar.
- **Determinism.** Same arguments, same results; for `generateKeyPair` and
  `generateGiftId`, sources that return the same bytes (CRYPTO-DET-1).
- **Timing.** The contract makes no timing guarantees, and checks must not
  measure timing except for the NQ-1 scaling test (D13).
- **Resources (the NQ-1 bound).** Inputs are fixed-size, except the `message`
  of `sign` and `verify` and the `value` of `signValue`, `verifyValue`,
  `publicKeyFromSyrup` and `signatureFromSyrup`. `sign` and `verify` cost O(n)
  time and memory in the message length n. `signValue` and `verifyValue` cost
  what `encode` costs (syrup contract) plus O(n) in the encoded length.
  `publicKeyFromSyrup` and `signatureFromSyrup` look only at the fixed
  structure (lengths first), so they cost O(1) whatever the size of
  `value`. `systemRandom(n)` costs O(n), with n ≤ 65536. Every other function costs O(1); `isValidPublicKey` is the most
  expensive of these (CRYPTO-PKV-3). The only recursion is inside `encode`,
  bounded by `maxDepth` (NQ-2).
- **Outside the contract**, besides what the closed-world rule excludes:
  `Uint8Array` arguments whose `ArrayBuffer` is detached, or is a
  `SharedArrayBuffer` modified during the call.

## Requirements

### Constants and errors

- **CRYPTO-CONST-1** `PUBLIC_KEY_LENGTH`, `SIGNATURE_LENGTH`, `SEED_LENGTH`,
  `PUBLIC_ID_LENGTH`, `SESSION_ID_LENGTH` and `GIFT_ID_LENGTH` are the
  `number`s 32, 64, 32, 32, 32 and 32.
- **CRYPTO-ERR-1** `CryptoError` is a subclass of `Error`. Its `name` is
  `'CryptoError'`. Its `code` and `message` are the constructor arguments.
- **CRYPTO-ERR-2** Each failure throws the error class and code that the
  requirement describing it names. When several arguments are faulty, the
  first one in the contract's validation order is reported.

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
- **CRYPTO-KEY-3** A `KeyPair` result is a new frozen object whose own
  properties (`Reflect.ownKeys`) are exactly `publicKey` and `privateKey`, in
  any order. `publicKey` is a 32-byte plain `Uint8Array` as in the contract's
  **Results**. `privateKey` is a genuine `PrivateKey`.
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
  `keyPairFromSeed` or `generateKeyPair` returned as `privateKey`; it
  satisfies `instanceof PrivateKey`. `sign`, `signValue` and `publicKeyOf`
  throw `TypeError` for any other value in the `privateKey` position, for
  example `{}`, `null`, or `structuredClone(k)` of a genuine key `k`.
- **CRYPTO-PRIV-2** A genuine key `k` has no own properties
  (`Reflect.ownKeys(k)` is empty), and `structuredClone(k)` returns an object
  with no own properties.
- **CRYPTO-PRIV-3** `k.toJSON()` throws `CryptoError` `PRIVATE_KEY_EXPORT`.
  So `JSON.stringify(k)`, and `JSON.stringify` of any value that contains `k`,
  throws that error.
- **CRYPTO-PRIV-4** No rendering of a genuine key contains its key material.
  Check, for `k = keyPairFromSeed(hex(R1.seed)).privateKey`: each of
  `util.inspect(k)`, `util.inspect(k, { showHidden: true, depth: Infinity,
  getters: true })`, `util.inspect({ k })`, `util.format('%o', k)` and
  `String(k)` (`util` from `node:util`) returns a string that, after every
  whitespace character is removed, contains none of the 12 strings of vector
  K3. They are the first 8 bytes of the seed, of h[0..32), of h[32..64) and of
  the clamped scalar s (CRYPTO-KEY-1), each written as lowercase hex, as
  decimal numbers joined by `,`, and as the first 8 characters of the base64
  encoding of the whole 32 bytes.
- **CRYPTO-PRIV-5** Syrup `encode(k)` (through `unknown`) throws `SyrupError`
  `INVALID_VALUE`, so a key cannot be sent as data by accident.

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
  and lets anything that throws propagate unchanged, `LIMIT_SIZE` from
  `maxOutputBytes` included. Finally it returns `sign(privateKey,
  thoseBytes)`. Because `encode` is canonical, the entry order of a struct in
  `value` does not affect the signature (vectors SV4, SV5).

### Verification

Notation for CRYPTO-VER-1 and CRYPTO-PKV-1: p = 2^255 − 19; L = 2^252 +
27742317777372353535851937790883648493; d = −121665/121666 mod p; B is the
RFC 8032 base point; the identity point is (0, 1). `R` = `signature[0..32)`,
`Sb` = `signature[32..64)`, and `A` = the 32 `publicKey` bytes, each exactly
as given.

The **small-order encodings** Z1–Z8 are the canonical encodings of the 8
points of order dividing 8 (order in brackets):

| # | encoding | order |
|---|---|---|
| Z1 | `01` `00{31}` (the identity) | 1 |
| Z2 | `ec` `ff{30}` `7f` | 2 |
| Z3 | `00{32}` | 4 |
| Z4 | `00{31}` `80` | 4 |
| Z5 | `26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05` | 8 |
| Z6 | `26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc85` | 8 |
| Z7 | `c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a` | 8 |
| Z8 | `c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac03fa` | 8 |

These points also have 6 non-canonical encodings: `ed` `ff{30}` `7f`,
`ed` `ff{31}`, `ee` `ff{30}` `7f`, `ee` `ff{31}`, `01` `00{30}` `80` and
`ec` `ff{31}`. All 6 already fail strict decoding (condition 2 below), so
`verify` compares only against Z1–Z8.

- **CRYPTO-VER-1** For a 32-byte `publicKey` and a 64-byte `signature`,
  `verify(publicKey, message, signature)` returns `true` if and only if all
  four conditions hold, and `false` otherwise.
  1. `A` is none of Z1–Z8, compared byte for byte.
  2. S, the little-endian integer of `Sb`, satisfies S < L.
  3. `A` decodes to a point A′ by RFC 8032 section 5.1.3, strictly. Let y be
     the little-endian integer of `A` with bit 255 cleared, and x₀ bit 255.
     Decoding fails if y ≥ p, if (y² − 1)/(d·y² + 1) has no square root mod p,
     or if that root is x = 0 and x₀ = 1. Otherwise A′ = (x, y), where x is
     the root with x mod 2 = x₀.
  4. Let k = SHA-512(`R` ‖ `A` ‖ `message`), read as a little-endian integer,
     mod L. The 32-byte RFC 8032 encoding of the point [S]B − [k]A′ equals
     `R` byte for byte. This is the *cofactorless* equation. It is equivalent
     to "`R` decodes strictly to a point R′ and [S]B = R′ + [k]A′".

  No other check is made. In particular a mixed-order key (a prime-order
  point plus a small-order point) passes `verify` whenever the equation
  holds (vector P5), although `isValidPublicKey` rejects it (vector V14).
  Callers that must exclude such keys call `isValidPublicKey` once when the
  key is received.
- **CRYPTO-VER-2** CRYPTO-VER-1 implies the following, and each item is a
  checked property (vectors N1–N25, P1–P10). `verify` returns `false`:
  - for each of Z1–Z8, even when the equation holds (P1–P4, P6–P10);
  - when S ≥ L, including S + L, S + 8L and 2^256 − 1 for a valid S;
  - when `R` is not the canonical encoding of the computed point, including
    non-canonical encodings of the right point (N23, N24);
  - for an off-curve key;
  - for a signature that satisfies only the cofactored equation
    [8][S]B = [8]R′ + [8][k]A′ (N25);
  - for the 40 non-canonical public key encodings, even when the equation
    would hold for the point they decode to under a lenient decoder
    (N19–N22). As a byte test, these are exactly the keys for which either of
    these holds:
    - `(A[31] & 0x7f) === 0x7f`, `A[1]` to `A[30]` are all `0xff`, and
      `A[0] >= 0xed` (y ≥ p, 38 encodings);
    - `A` is `01 00…00 80` or `ec ff…ff ff` (x = 0 with x₀ = 1).

  D3 says how this maps onto `node:crypto`.
- **CRYPTO-VER-3** `verify` throws, in this order:
  - `TypeError` if `publicKey` is not `instanceof Uint8Array`;
  - `CryptoError` `PUBLIC_KEY_LENGTH` if its `byteLength` is not 32;
  - `TypeError` if `message` is not `instanceof Uint8Array`;
  - `TypeError` if `signature` is not `instanceof Uint8Array`;
  - `CryptoError` `SIGNATURE_LENGTH` if its `byteLength` is not 64.

  For arguments that pass these checks it never throws: every byte string
  gives `true` or `false` (vectors N, P).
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

### Public key validation

- **CRYPTO-PKV-1** For a 32-byte `publicKey`, `isValidPublicKey(publicKey)`
  returns `true` if and only if
  1. `A` decodes strictly to a point A′ (CRYPTO-VER-1 condition 3);
  2. A′ is not the identity; and
  3. [L]A′ is the identity.

  So it returns `false` for Z1–Z8, for mixed-order keys, for off-curve
  encodings and for the 40 non-canonical encodings (vectors V1–V25). An
  implementation needs point arithmetic that `node:crypto` does not expose;
  with `bigint`, all mod p:
  - *Decoding* (RFC 8032 §5.1.3): with u = y² − 1 and v = d·y² + 1, let
    x = u·v³·(u·v⁷)^((p−5)/8). If v·x² = u, keep x; if v·x² = −u, set
    x = x·2^((p−1)/4); otherwise decoding fails. Then fail if x = 0 and
    x₀ = 1, and replace x by p − x if x mod 2 ≠ x₀.
  - *Points* are on −x² + y² = 1 + d·x²·y². Use extended coordinates
    (X, Y, Z, T) with x = X/Z, y = Y/Z, x·y = T/Z; A′ is (x, y, 1, x·y) and
    the identity (0, 1, 1, 0).
  - *Addition* (RFC 8032 §5.1.4, complete, also used for doubling):
    A = (Y1−X1)(Y2−X2), B = (Y1+X1)(Y2+X2), C = 2d·T1·T2, D = 2·Z1·Z2,
    E = B−A, F = D−C, G = D+C, H = B+A; the sum is
    (E·F, G·H, F·G, E·H).
  - *[L]A′*: double-and-add over the bits of L from bit 252 down to bit 0,
    starting from the identity.
  - *Identity test* without inversion: X ≡ 0 and Y ≡ Z (mod p).
- **CRYPTO-PKV-2** For every 32-byte `seed`,
  `isValidPublicKey(keyPairFromSeed(seed).publicKey)` is `true` (vectors
  V26–V33, G11; V34 is the base point). If `isValidPublicKey(A)` is `true`, `A` passes conditions 1
  and 3 of CRYPTO-VER-1, so `verify` with that key depends only on S < L and
  the equation.
- **CRYPTO-PKV-3** `isValidPublicKey` throws `TypeError` if `publicKey` is not
  `instanceof Uint8Array`, and `CryptoError` `PUBLIC_KEY_LENGTH` if its
  `byteLength` is not 32. Its cost is one decoding and one scalar
  multiplication by L (about 253 doublings and 130 additions; about 1.5 ms
  with the formulas above on Node 22). It is meant to be called once, when a
  key is first received (the session key at session start, a
  `receiver-key` in a handoff), not once per signature. It handles only
  public data and is not constant-time.

### Wire representations

Notation: `sym(n)` is `Symbol.for(n)` (syrup `symbol(n)`). A *list* is a value
for which `Array.isArray` is true. "Is `sym(n)`" means `===`.

- **CRYPTO-WIRE-1** `publicKeyToSyrup(publicKey)` returns the list
  `[sym('public-key'), [sym('ecc'), [sym('curve'), sym('Ed25519')],
  [sym('flags'), sym('eddsa')], [sym('q'), q]]]`, where `q` is a new plain
  `Uint8Array` holding the 32 key bytes. Every list in it is new and frozen.
  It does not check that the bytes are a valid point. Its syrup `encode` is
  the 96 bytes
  `[10'public-key[3'ecc[5'curve7'Ed25519][5'flags5'eddsa][1'q32:` ‖ key ‖
  `]]]` (vector W1). It throws `TypeError` if `publicKey` is not `instanceof
  Uint8Array`, and `CryptoError` `PUBLIC_KEY_LENGTH` if its `byteLength` is
  not 32.
- **CRYPTO-WIRE-2** `publicKeyFromSyrup(value)` returns a new plain 32-byte
  `Uint8Array` with the bytes of `q` if all of these hold, and throws
  `CryptoError` `MALFORMED_STRUCTURE` otherwise:
  - `value` is a list of length 2, and `value[0]` is `sym('public-key')`;
  - `e = value[1]` is a list of length 4, and `e[0]` is `sym('ecc')`;
  - `e[1]` is a list of length 2 whose elements are, in order, `sym('curve')` and
    `sym('Ed25519')`;
  - `e[2]` is a list of length 2 whose elements are, in order, `sym('flags')` and
    `sym('eddsa')`;
  - `e[3]` is a list of length 2 whose first element is `sym('q')` and whose
    second, `q`, is `instanceof Uint8Array` with `byteLength` 32.

  Nothing else is checked: `q` need not be a valid point (callers use
  `isValidPublicKey`), and frozen and unfrozen lists are treated alike.
  Vectors W2, W3, W6.
- **CRYPTO-WIRE-3** `signatureToSyrup(signature)` returns the list
  `[sym('sig-val'), [sym('eddsa'), [sym('r'), r], [sym('s'), s]]]`, where `r`
  and `s` are new plain `Uint8Array`s holding bytes 0–31 and 32–63 of
  `signature`. Every list in it is new and frozen. Its syrup `encode` is the
  100 bytes `[7'sig-val[5'eddsa[1'r32:` ‖ r ‖ `][1's32:` ‖ s ‖ `]]]` (vector
  W4). It throws `TypeError` if `signature` is not `instanceof Uint8Array`,
  and `CryptoError` `SIGNATURE_LENGTH` if its `byteLength` is not 64.
- **CRYPTO-WIRE-4** `signatureFromSyrup(value)` returns a new plain 64-byte
  `Uint8Array`, `r` followed by `s`, if all of these hold, and throws
  `CryptoError` `MALFORMED_STRUCTURE` otherwise:
  - `value` is a list of length 2, and `value[0]` is `sym('sig-val')`;
  - `e = value[1]` is a list of length 3, and `e[0]` is `sym('eddsa')`;
  - `e[1]` is a list of length 2 whose first element is `sym('r')` and whose
    second, `r`, is `instanceof Uint8Array` with `byteLength` 32;
  - `e[2]` is the same with `sym('s')` and `s`.

  The bytes are not checked (S ≥ L is `verify`'s concern). Vectors W5, W7.
- **CRYPTO-WIRE-5** For every 32-byte `pk` and 64-byte `sig`,
  `publicKeyFromSyrup(publicKeyToSyrup(pk))` equals `pk` and
  `signatureFromSyrup(signatureToSyrup(sig))` equals `sig`; the same holds
  after a round trip through syrup `encode` and `decode`.

### Identifiers

- **CRYPTO-ID-1** `publicId(publicKey)` is SHA-256(SHA-256(P)), where P is
  syrup `encode(publicKeyToSyrup(publicKey))`, the 96 bytes of
  CRYPTO-WIRE-1. The result has 32 bytes. Vectors I1–I8.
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

- **CRYPTO-RAND-1** `systemRandom(n)`, for a `number` n with
  `Number.isInteger(n)` and 0 ≤ n ≤ 65536 (`-0` counts as 0), returns a new
  plain `Uint8Array` of n bytes from the platform CSPRNG (`node:crypto`). For
  any other `number`, including `NaN`, `Infinity`, `-Infinity`, `1.5`, `-1`
  and `65537`, it throws `RangeError`.
- **CRYPTO-RAND-2** In `generateKeyPair(random)` and `generateGiftId(random)`,
  `random` is `systemRandom` when it is omitted or `undefined`. It is used as
  given when `typeof random === 'function'`. Anything else throws `TypeError`.
- **CRYPTO-RAND-3** *Obtaining 32 bytes from `random`*:
  1. call `random` exactly once, with the single argument 32;
  2. if that call throws, propagate the exception unchanged;
  3. if the result is not `instanceof Uint8Array`, or its `byteLength` is not
     32, throw `CryptoError` `RANDOM_SOURCE`;
  4. otherwise use the 32 bytes in its view. Mutating the returned array
     after the call returns has no effect on the result or on later results.

  A `Buffer` or a 32-byte view into a larger buffer is accepted.
- **CRYPTO-GIFT-1** `generateGiftId(random)` validates `random`
  (CRYPTO-RAND-2) and obtains 32 bytes as in CRYPTO-RAND-3. It returns them as
  a new plain `Uint8Array`, never the array `random` returned. With the
  default source, two calls return different bytes, except with probability
  2^-256.
- **CRYPTO-DET-1** Calling `keyPairFromSeed`, `publicKeyOf`,
  `isValidPublicKey`, `sign`, `signValue`, `verify`, `verifyValue`, the four
  wire functions, `publicId`, `sessionId` or `comparePublicIds` twice with
  the same argument bytes and values gives byte-identical (or equal boolean
  or number) results. Calling `generateKeyPair` or `generateGiftId` twice
  with sources that return the same bytes does the same.

### Results and arguments

- **CRYPTO-OUT-1** Every `Uint8Array` returned satisfies the contract's
  **Results** rule: prototype `Uint8Array.prototype`, `byteOffset === 0`,
  `byteLength === buffer.byteLength`, a new object on every call, and no
  memory shared with any argument (byte arrays inside a `SyrupValue`
  argument included), with the array a `RandomSource` returned, or with any
  other result.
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
  from the syrup contract; `symbol(n)` is `Symbol.for(n)`;
- `00{31}` means the byte `00` repeated 31 times, and `ff{30}` the byte `ff`
  repeated 30 times; juxtaposed hex parts are concatenated, so `01` `00{63}`
  is 64 bytes;
- `R2.publicKey`, `R1.seed`, `R2.signature`, `I1.publicId`, `SV1.signature`,
  `W1.encoded`, `Z3` and similar mean the hex string in that row and column
  of these tables. For example, `hex(R2.publicKey + '00')` is R2's public key
  followed by one zero byte.

All byte columns are hex. How they were checked: every vector was produced
or checked by scripts run on Node v22.23.5 (bundled OpenSSL 3.5.9) with
`node:crypto`, and on Python 3 with `cryptography` and the ocapn-test-suite
Syrup encoder (`contrib/syrup.py`). Signatures, public keys and `verify`
results were checked twice: against `node:crypto` with the Z1–Z8 comparison
and the CRYPTO-VER-2 byte test in front of it, and against an independent
BigInt transcription of RFC 8032 sections 5.1.3–5.1.7 (strict decoding,
cofactorless). `isValidPublicKey` results were checked by two independent
BigInt implementations (affine and extended coordinates). Syrup encodings
were checked against the test suite's encoder (and, for public keys, its
`CapTPPublicKey.to_syrup`) and a separate JS encoder that uses
`Symbol.for` symbols, and against the generated syrup unit (generation 3), whose `maxOutputBytes`
check gives SV-E4. The structures were compared by reading Endo's
`packages/ocapn/src/codecs/components.js` and `cryptography.js` (04974c8),
and I1's Public Identifier equals the value derived for Endo in decision
`public-id-preimage-syrup`.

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

### W — wire representations

| # | call | result |
|---|---|---|
| W1 | `encode(publicKeyToSyrup(hex(R1.publicKey)))` | `5b3130277075626c69632d6b65795b33276563635b352763757276653727456432353531395d5b3527666c616773352765646473615d5b31277133323ad75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a5d5d5d` (96 bytes) |
| W2 | `publicKeyFromSyrup(decode(hex(W1.encoded)))` | R1's public key |
| W3 | `publicKeyFromSyrup(publicKeyToSyrup(hex('02' + '00'.repeat(31))))` (off-curve) | `02` `00{31}` (no point check) |
| W4 | `encode(signatureToSyrup(hex(R1.signature)))` | `5b37277369672d76616c5b352765646473615b31277233323ae5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555d5b31277333323a5fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b5d5d5d` (100 bytes) |
| W5 | `signatureFromSyrup(decode(hex(W4.encoded)))` | R1's signature |
| W8 | `publicKeyToSyrup(new Uint8Array(31))`, `publicKeyToSyrup(new Uint8Array(33))` | `CryptoError` `PUBLIC_KEY_LENGTH` |
| W9 | `signatureToSyrup(new Uint8Array(63))`, `signatureToSyrup(new Uint8Array(65))` | `CryptoError` `SIGNATURE_LENGTH` |
| W10 | `publicKeyToSyrup('00'.repeat(32))`, `signatureToSyrup([0])` (through `unknown`) | `TypeError` |
| W11 | `const v = publicKeyToSyrup(hex(R1.publicKey))`: `Object.isFrozen(v)`, `Object.isFrozen(v[1])`, `Object.isFrozen(v[1][3])`, `v[0] === Symbol.for('public-key')`, `v[1][3][1]` is a plain `Uint8Array` | `true` each |
| W12 | `const q = Buffer.from(hex(R1.publicKey))`; `publicKeyFromSyrup([symbol('public-key'), [symbol('ecc'), [symbol('curve'), symbol('Ed25519')], [symbol('flags'), symbol('eddsa')], [symbol('q'), q]]])` (plain, unfrozen arrays) | a plain `Uint8Array` equal to R1's public key, not `q`; `q.fill(0)` afterwards leaves it unchanged |

W6 — each of these throws `CryptoError` `MALFORMED_STRUCTURE` from
`publicKeyFromSyrup`. `q = hex(R1.publicKey)`, `C = [symbol('curve'),
symbol('Ed25519')]`, `F = [symbol('flags'), symbol('eddsa')]`,
`Q = [symbol('q'), q]`, `E = [symbol('ecc'), C, F, Q]`:

- `q` itself (raw bytes, not the structure);
- `[symbol('public-key')]`; `[symbol('public-key'), E, true]`;
- `[symbol('public_key'), E]`; `['public-key', E]`;
  `[Symbol('public-key'), E]` (not registered);
- `record(symbol('public-key'), [E])`;
- `[symbol('public-key'), [symbol('ecc'), C, F]]`;
  `[symbol('public-key'), [symbol('ecc'), C, F, Q, Q]]`;
- `[symbol('public-key'), [symbol('ecc'), F, C, Q]]` (order);
- `[symbol('public-key'), [symbol('ecc'), [symbol('curve'), symbol('ed25519')], F, Q]]`;
- `[symbol('public-key'), [symbol('ecc'), C, F, [symbol('q'), q.subarray(0, 31)]]]`;
  the same with `hex(R1.publicKey + '00')`;
- `[symbol('public-key'), [symbol('ecc'), C, F, [symbol('q'), R1.publicKey]]]`
  (a string);
- `[symbol('public-key'), [symbol('ecc'), C, F, [symbol('q'), q, q]]]`.

W7 — each of these throws `CryptoError` `MALFORMED_STRUCTURE` from
`signatureFromSyrup`. `r` and `s` are the first and last 32 bytes of
`hex(R1.signature)`:

- `hex(R1.signature)` itself;
- `[symbol('sig-val'), [symbol('eddsa'), [symbol('r'), r]]]` (no `s`);
- `[symbol('sig-val'), [symbol('eddsa'), [symbol('s'), s], [symbol('r'), r]]]` (order);
- `[symbol('sig-val'), [symbol('ed25519'), [symbol('r'), r], [symbol('s'), s]]]`;
- `[symbol('sig-val'), [symbol('eddsa'), [symbol('r'), r.subarray(0, 31)], [symbol('s'), s]]]`;
- `[symbol('sig-val'), [symbol('eddsa'), [symbol('r'), r], [symbol('s'), s]], true]`.

### I — Public Identifiers

`publicKey` = `keyPairFromSeed(hex(seed)).publicKey`. P is
`5b3130277075626c69632d6b65795b33276563635b352763757276653727456432353531395d5b3527666c616773352765646473615d5b31277133323a`
(61 bytes) ‖ `publicKey` ‖ `5d5d5d`, the 96 bytes of W1's form. `inner` =
SHA-256(P). `publicId(publicKey)` equals `publicId`. Seeds I1–I5 are R1–R5.

| # | seed | publicKey | inner | publicId |
|---|---|---|---|---|
| I1 | `9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60` | `d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a` | `21e25209f73804a113d7f6b8db56651fa631f89ffc6ac28e344b4c36c6529214` | `1759110845e57d2058d531c139077e9cac59b03f118a42f7e83dd2259ec3038c` |
| I2 | `4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb` | `3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c` | `e7c8a49e349bdebedc9958b80c4bb7af95010cf847e8e56517e9a3daeb351e3c` | `12ce5287a57bb3ab1aded4cff62fc2cbb0a329181d0e21c720b318a63674c07e` |
| I3 | `c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7` | `fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025` | `58e362d52aeb8b97181c2d3a75b0c80b1aaee8bd7ece6f226fd70e95943a98b0` | `e6f7a2503c250740784f413565048c4fe00988d76413e9c8e29a3b1f06ea4817` |
| I4 | `f5e5767cf153319517630f226876b86c8160cc583bc013744c6bf255f5cc0ee5` | `278117fc144c72340f67d0f2316e8386ceffbf2b2428c9c51fef7c597f1d426e` | `47a18b23800eb7ccb5357948e6933f63440d575ac933d7c13689eab5dd07b169` | `41b0ba24b63464c576203630b713164998e3dc0daa58cc9c2366d7848a98d19e` |
| I5 | `833fe62409237b9d62ec77587520911e9a759cec1d19755b7da901b96dca3d42` | `ec172b93ad5e563bf4932c70e1245034c35467ef2efd4d64ebf819683467e2bf` | `3944b743d390429e5bd43052068aa0605c46f63a481d60b27039bda6152eb5cc` | `838052a73a81d494352d7890cb3744270b3ba1de857a0a7acfaadd6a2b54cfda` |
| I6 | `0000000000000000000000000000000000000000000000000000000000000000` | `3b6a27bcceb6a42d62a3a8d02a6f0d73653215771de243a63ac048a18b59da29` | `ca4608c44dc656ee2956cf8b2d9b6ec85e2b64f4b358d22c6d98afbd3c8eddac` | `739d8b53677170739304a8b4feb6eb98f4ed24845059afb375981734e4a36e8b` |
| I7 | `0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20` | `79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad049664` | `d8f90e25d79dd8ba383fbe9c74ccdf31e56a0557b841637ff1b3e33ca05e4432` | `8fce07f9027e4dde5f34013c7455949969fcc329fcf51c0c7645734f5cc1108d` |
| I8 | `ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff` | `76a1592044a6e4f511265bca73a604d90b0529d1df602be30a19a9257660d1f5` | `9aac7376e47fb86c8ff1aeea732d99fa99ae03dfe9c60eb9dfde4a2a3f2f75c5` | `b64adabaa330d943f4cd6e24d0150a92667fbb22b0a63052ee3bd404f267c006` |

I9 (CRYPTO-ID-2): `publicId(hex('02' + '00'.repeat(31)))`, where the key is
an off-curve point, does not throw. The inner hash is
`1882970afa5cfb96142028ccffb179886541af10eabef46c5ca29824b3b620de`. The result is `4fcaffa11feec442906b48a0fec6d5e0e5223880a79caab280973d0d1180424e`.

Not normative, for implementers: the readings this node does not use give
other IDs for I1. SHA-256(SHA-256(`publicKey`)) is
`88d25bd4c15a334e9e34745730612a0c010eed4ab239e2b5fbca02c959c958be`, and SHA-256(SHA-256(`33323a` ‖ `publicKey`)), the previous
revision's rule, is `51a54b65d5447aaab9bc99d31ed408d7c3d7db3a861ea14b1d42cc38362a0487`.

### D — Session IDs

`a` and `b` are the `publicId` values of the named I rows. `cmp` is
`comparePublicIds(a, b)`. `Q` is the 69-byte preimage (`70726f7430` = `prot0`,
then lower, then higher). `inner` = SHA-256(Q). `sessionId(a, b)` equals
`sessionId`.

| # | a | b | cmp | Q | inner | sessionId |
|---|---|---|---|---|---|---|
| D1 | I1 | I2 | 1 | `70726f743012ce5287a57bb3ab1aded4cff62fc2cbb0a329181d0e21c720b318a63674c07e1759110845e57d2058d531c139077e9cac59b03f118a42f7e83dd2259ec3038c` | `d7cbef848d4a88c71c05f533f6247e4d2c4bea721695744e4167f2e8f1d62b09` | `57a5b2c5ee611789dc4abbeefbf52443055a397d98aa7cc43bb2e5c7f4c492c7` |
| D2 | I2 | I1 | -1 | same as D1 | same as D1 | `57a5b2c5ee611789dc4abbeefbf52443055a397d98aa7cc43bb2e5c7f4c492c7` |
| D3 | I1 | I3 | -1 | `70726f74301759110845e57d2058d531c139077e9cac59b03f118a42f7e83dd2259ec3038ce6f7a2503c250740784f413565048c4fe00988d76413e9c8e29a3b1f06ea4817` | `b269744b7619a0c4984c96bf2595be1ed78c959a6b627cddcc658282bc92ab74` | `61098ef523574980f543a7a024c2267e4b55ee45bb7aa52a19b54dc2ba2248a1` |
| D4 | I2 | I3 | -1 | `70726f743012ce5287a57bb3ab1aded4cff62fc2cbb0a329181d0e21c720b318a63674c07ee6f7a2503c250740784f413565048c4fe00988d76413e9c8e29a3b1f06ea4817` | `14f160fa74b1e3fd19ae690fe1a5ab0f6c9522d4eb8a74905b1d5d26bb82b35d` | `d28760d0fd75226ec44b74a22c69a3ae4c602a73390fe91019b10771090a88c4` |
| D5 | I4 | I5 | -1 | `70726f743041b0ba24b63464c576203630b713164998e3dc0daa58cc9c2366d7848a98d19e838052a73a81d494352d7890cb3744270b3ba1de857a0a7acfaadd6a2b54cfda` | `d33816272b10d36065019b811f6670030d83f598c1a15d85754d23767a94b692` | `467572c4ba7c1cc9347ef35414c5f74ba40b4052d72ce23e72ae01a6d0e6346b` |
| D6 | I6 | I7 | -1 | `70726f7430739d8b53677170739304a8b4feb6eb98f4ed24845059afb375981734e4a36e8b8fce07f9027e4dde5f34013c7455949969fcc329fcf51c0c7645734f5cc1108d` | `44564923ef7c2377428bbb1d427bcbc21bce76d517c18e167e35e777f17d5b89` | `967a652147e97f48360e48006acaf27fb84c34ca108dea4eee57107c7ee63d0c` |
| D7 | I7 | I8 | -1 | `70726f74308fce07f9027e4dde5f34013c7455949969fcc329fcf51c0c7645734f5cc1108db64adabaa330d943f4cd6e24d0150a92667fbb22b0a63052ee3bd404f267c006` | `f23bec06757aff2c7cb0474fe0a80fe488ca1dd01d2032ca8cff4509d7501784` | `c32e3a7a761c9402ba500c073b4127b6f3e2e3b8ae6f3332d52debd12dd04134` |
| D8 | I1 | I1 | 0 | `70726f74301759110845e57d2058d531c139077e9cac59b03f118a42f7e83dd2259ec3038c1759110845e57d2058d531c139077e9cac59b03f118a42f7e83dd2259ec3038c` | `399024dd6311822c48249b3493c04418bbbe85957fca3c895f4fda50654b4242` | `b7035353c4e8577ceec71ed1296e8bcb54da43344b338433e1e3524587144d20` |

D5 shows that the order depends on the IDs and not on the seeds: I4's seed
sorts above I5's, but I4's ID sorts below I5's.

### C — comparePublicIds

| # | call | result |
|---|---|---|
| C1 | `comparePublicIds(hex(I1.publicId), hex(I2.publicId))` | `1` (first bytes `17` > `12`) |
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
`record(symbol('ocapn-peer'), [symbol('tcp-testing-only'), "a1b2c3", struct([["port", "4000"], ["host", "127.0.0.1"]])])`.
The symbols are `Symbol.for` symbols; the encodings and signatures of SV1–SV5
and SV7 are byte-identical to those of the previous revision, which used
symbol objects.

| # | value | encoded | signature |
|---|---|---|---|
| SV1 | `"hello"` | `352268656c6c6f` (`5"hello`) | `a3627446889d4ab22b950b8312ade0d58a7ac4abe33cc43eecbe27f50485749d2be64f440adf66a0843a5ff038b4c2d4789edfd6b6642bd7121db729528ec403` |
| SV2 | `[1n, 2n, 3n]` | `5b312b322b332b5d` (`[1+2+3+]`) | `d3048fbf6369b5ef846ea7c609b5776770c08f323ebfb13be26e284ba42e148b38ca0754b5949e47eda109a03a02770a29ddba3322dd13189709ffa128258c08` |
| SV3 | `record(symbol('my-location'), [loc])` | `3c3131276d792d6c6f636174696f6e3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e3e` (`<11'my-location<10'ocapn-peer16'tcp-testing-only6"a1b2c3{4"host9"127.0.0.14"port4"4000}>>`) | `ec36ec26635508466ff35297ce4f151a5917987368964767ce129e4a839842c867df98fe6ad27d314469449b8a349c49d19581d19584d969d8029bba0ec2fd02` |
| SV4 | `struct([[symbol('b'), true], [symbol('a'), hex('00ff')]])` | `7b312761323a00ff312762747d` | `57c911874090e2623230bf58aad69bea8f662235050ec4f9becee33235440941058d1dabd87386fcda5ab5df208dba6764d87ef0dffcba2bfdda4e78a1ef490f` |
| SV5 | `struct([[symbol('a'), hex('00ff')], [symbol('b'), true]])` | same as SV4 | same as SV4 |
| SV6 | `record(symbol('desc:handoff-give'), [publicKeyToSyrup(hex(R2.publicKey)), loc, hex('11'.repeat(32)), hex(I1.publicId), hex('22'.repeat(32))])` | `3c313727646573633a68616e646f66662d676976655b3130277075626c69632d6b65795b33276563635b352763757276653727456432353531395d5b3527666c616773352765646473615d5b31277133323a3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c5d5d5d3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a1759110845e57d2058d531c139077e9cac59b03f118a42f7e83dd2259ec3038c33323a22222222222222222222222222222222222222222222222222222222222222223e` (296 bytes) | `411d4d5c2d1af33f8b09d138c2cd47d6e9e4e3f425bb9f144e2f9d44aa0bad2d65dbbb8fcd17c134cc0adfbb48806ef79756e3cdfb2def545ac99e7f4a54b40a` |
| SV7 | `hex('')` | `303a` (`0:`) | `4a904702ac65e623520fa0f9c69f6c78788199b0e75bd0938bdf3c763bd4e1b37e6e61afbec24ed068cec75332a88059f3e063a80931f9371b06bc60512fe00c` |

SV-E1 (CRYPTO-VER-5): `verifyValue(pk, decode(hex(SV3.encoded)), hex(SV3.signature))` is `true`.

SV-E2 (CRYPTO-SIGN-3 and CRYPTO-VER-4, errors propagate):
- `signValue(k, undefined)` (through `unknown`) throws `SyrupError`
  `INVALID_VALUE`;
- `signValue(k, [[]], { maxDepth: 1 })` throws `SyrupError` `LIMIT_DEPTH`;
- `signValue(k, "x", { maxDepth: -1 })` throws `RangeError`;
- `verifyValue(pk, undefined, hex(SV1.signature))` (through `unknown`)
  throws `SyrupError` `INVALID_VALUE`.

SV-E3 (CRYPTO-VER-4 order): `verifyValue(hex('00'), undefined,
hex(SV1.signature))` (through `unknown`) throws `CryptoError`
`PUBLIC_KEY_LENGTH`. `verifyValue(pk, undefined, hex('00'))` throws
`CryptoError` `SIGNATURE_LENGTH`, not `SyrupError`.

SV-E4 (`maxOutputBytes` passes through; SV1's encoding is 7 bytes):
`signValue(k, "hello", { maxOutputBytes: 7 })` equals SV1's signature, and
`verifyValue(pk, "hello", hex(SV1.signature), { maxOutputBytes: 7 })` is
`true`. With `{ maxOutputBytes: 6 }`, both throw `SyrupError` `LIMIT_SIZE`.

### N — verify returns false

Each row: `verify(hex(publicKey), hex(message), hex(signature))` is `false`,
and it does not throw. Rows N1–N16 modify R2 (key `3d40…660c`, message `72`,
signature `92a0…0c00`). The "node:crypto alone" column is what
`crypto.verify(null, …)` returns without the Z1–Z8 comparison and the
CRYPTO-VER-2 byte test. It is given for implementers and is not itself
checked.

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
| N23 | R = identity encoded non-canonically (y = p + 1); R1's key, S = k·s | `d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a` | `72` | `eeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f00957010ab00bf4edbe5e59942ba7dae570c88ad5e7aa070cb498dd027f9740d` | false |
| N24 | R = identity with x₀ = 1; R1's key, S = k·s | `d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a` | `72` | `01000000000000000000000000000000000000000000000000000000000000803c41fb8d298843bed1024085db1ab66f68c576c765a320decf1589024fa07d08` | false |
| N25 | mixed-order key, signature valid only under the cofactored equation (k ≡ 6 mod 8) | `9158312a9a8d6e3b34c891d6d61444f8b8211c5117ebad15bdb0bd68b07e0245` | `7130` | `2c7a9b7149d718607b35164e1cdc3fb4c326eb37e20e9723b50b00f6724ddc5d71c46dc991405fb93119adf471912eb65421c919c8183847dcb4b87e0482b100` | false |

N19–N22 are the cases where the CRYPTO-VER-2 byte test changes the
platform's answer. N23 and N24 use R1's key: S = k·s mod L for R1's scalar
s, so [S]B − [k]A′ is the identity and only the non-canonical encoding of R
makes them fail. N25's key is [s]B + Z7, with s R1's scalar; its signature
was made with s over that key's bytes.

### P — verify on small-order and mixed-order keys

Each row: `verify(hex(publicKey), hex(message), hex(signature))` equals
`verify`. In every row the cofactorless equation holds, so without the Z1–Z8
comparison the result would be `true` (that is also what `node:crypto` alone
returns). P1–P4 were `true` in the previous revision.

| # | case | publicKey | message | signature | verify |
|---|---|---|---|---|---|
| P1 | key = Z1 (identity), R = identity, S = 0 | `01` `00{31}` | `` | `01` `00{63}` | false |
| P2 | same, another message | `01` `00{31}` | `72` | `01` `00{63}` | false |
| P3 | key = Z3 (order 4) | `00{32}` | `6e35` | `01` `00{63}` | false |
| P4 | key = Z2 (order 2) | `ec` `ff{30}` `7f` | `6d31` | `01` `00{63}` | false |
| P5 | mixed-order key (as N25), k ≡ 0 mod 8 | `9158312a9a8d6e3b34c891d6d61444f8b8211c5117ebad15bdb0bd68b07e0245` | `713131` | `31aed49828d2be86d024fab9f84cd3a3fd47106c4cff24580943e5133debfc02e4b3a461967b95eb1ef8660b020e175ba9fa5adda4f5dd4a685f5ea0c57cc90b` | **true** (`isValidPublicKey` is false: V14) |
| P6 | key = Z4 (order 4) | `00{31}` `80` | `6d31` | `01` `00{63}` | false |
| P7 | key = Z5 (order 8) | `26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05` | `6d38` | `01` `00{63}` | false |
| P8 | key = Z6 (order 8) | `26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc85` | `6d33` | `01` `00{63}` | false |
| P9 | key = Z7 (order 8) | `c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a` | `6d30` | `01` `00{63}` | false |
| P10 | key = Z8 (order 8) | `c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac03fa` | `6d3136` | `01` `00{63}` | false |

### V — isValidPublicKey

Each row: `isValidPublicKey(hex(publicKey))` equals `result`. V9–V15 are
R1's public key plus the named small-order point.

| # | case | publicKey | result |
|---|---|---|---|
| V1 | Z1, small order | `0100000000000000000000000000000000000000000000000000000000000000` | false |
| V2 | Z2, small order | `ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f` | false |
| V3 | Z3, small order | `0000000000000000000000000000000000000000000000000000000000000000` | false |
| V4 | Z4, small order | `0000000000000000000000000000000000000000000000000000000000000080` | false |
| V5 | Z5, small order | `26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05` | false |
| V6 | Z6, small order | `26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc85` | false |
| V7 | Z7, small order | `c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a` | false |
| V8 | Z8, small order | `c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac03fa` | false |
| V9 | mixed order: R1 + Z2 | `16a567fe7d4ef5482ab4012c369bf8c5f11e8d0c2559dcda50fde59708f8aee5` | false |
| V10 | mixed order: R1 + Z3 | `40c7570f4dd54835b9131184410ed4a0cc93e7d9ad053cbc6d07a62426999582` | false |
| V11 | mixed order: R1 + Z4 | `ad38a8f0b22ab7ca46ecee7bbef12b5f336c182652fac34392f859dbd9666a7d` | false |
| V12 | mixed order: R1 + Z5 | `3b5b475c4b82dd1572799fc546f4c6c03e478c6654aa4c7f945b347ea32af60d` | false |
| V13 | mixed order: R1 + Z6 | `5ca7ced5657291c4cb376e2929ebbb0747dee3aee81452ea424f42974f81fdba` | false |
| V14 | mixed order: R1 + Z7 (the N25 / P5 key) | `9158312a9a8d6e3b34c891d6d61444f8b8211c5117ebad15bdb0bd68b07e0245` | false |
| V15 | mixed order: R1 + Z8 | `b2a4b8a3b47d22ea8d86603ab90b393fc1b87399ab55b3806ba4cb815cd509f2` | false |
| V16 | on the curve, canonical, not small order, not in the prime-order subgroup (y = 3) | `0300000000000000000000000000000000000000000000000000000000000000` | false |
| V17 | non-canonical encoding of a small-order point | `edffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f` | false |
| V18 | non-canonical encoding of a small-order point | `edffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff` | false |
| V19 | non-canonical encoding of a small-order point | `eeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f` | false |
| V20 | non-canonical encoding of a small-order point | `eeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff` | false |
| V21 | non-canonical encoding of a small-order point | `0100000000000000000000000000000000000000000000000000000000000080` | false |
| V22 | non-canonical encoding of a small-order point | `ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff` | false |
| V23 | non-canonical encoding (y = p + 3) of the V16 point | `f0ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f` | false |
| V24 | off the curve (y = 2) | `0200000000000000000000000000000000000000000000000000000000000000` | false |
| V25 | off the curve: R1's key with byte 0 bit 0 flipped | `d65a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a` | false |
| V26 | I1's public key (= R1) | `d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a` | true |
| V27 | I2's public key (= R2) | `3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c` | true |
| V28 | I3's public key (= R3) | `fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025` | true |
| V29 | I4's public key (= R4) | `278117fc144c72340f67d0f2316e8386ceffbf2b2428c9c51fef7c597f1d426e` | true |
| V30 | I5's public key (= R5) | `ec172b93ad5e563bf4932c70e1245034c35467ef2efd4d64ebf819683467e2bf` | true |
| V31 | I6's public key | `3b6a27bcceb6a42d62a3a8d02a6f0d73653215771de243a63ac048a18b59da29` | true |
| V32 | I7's public key | `79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad049664` | true |
| V33 | I8's public key | `76a1592044a6e4f511265bca73a604d90b0529d1df602be30a19a9257660d1f5` | true |
| V34 | the base point B | `5866666666666666666666666666666666666666666666666666666666666666` | true |

V35: `isValidPublicKey(new Uint8Array(31))` and
`isValidPublicKey(new Uint8Array(33))` throw `CryptoError`
`PUBLIC_KEY_LENGTH`; `isValidPublicKey(Array.from(hex(R1.publicKey)))`
(through `unknown`) throws `TypeError`.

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
| T18 | `sign({}, m2)`, `sign(structuredClone(k), m2)`, `publicKeyOf(null)` (through `unknown`) | `TypeError` |
| T19 | `sign(k, [0x72])` (through `unknown`) | `TypeError` |
| T20 | `signValue({}, undefined)` (through `unknown`) | `TypeError` (key checked before encoding) |
| T22 | `verify(pk2, Buffer.from('r'), Buffer.from(s2))` | `true` (Buffers accepted) |
| T23 | `verify(hex('00' + R2.publicKey + '00').subarray(1, 33), hex('007200').subarray(1, 2), s2)` | `true` (views) |

### G — randomness, key generation and gift IDs

`fixed(h)` is a test-side `RandomSource` that records the arguments of its
calls and returns `hex(h)`. `seedR1` is R1's seed.

| # | call | result |
|---|---|---|
| G1 | `generateKeyPair(fixed(seedR1))` | `publicKey` equals R1's public key; `sign(privateKey, hex(''))` equals R1's signature; the source was called once, with arguments `[32]` |
| G2 | `generateKeyPair(fixed('00'.repeat(31)))`, `generateKeyPair(fixed('00'.repeat(33)))` | `CryptoError` `RANDOM_SOURCE` |
| G3 | `generateKeyPair(() => [1, 2])`, `generateKeyPair(() => undefined)` (through `unknown`) | `CryptoError` `RANDOM_SOURCE` |
| G4 | `generateKeyPair(() => { throw e })` for some `e = new Error('x')` | throws `e` itself (`===`) |
| G5 | `generateKeyPair(5)`, `generateKeyPair(null)` (through `unknown`) | `TypeError` |
| G6 | `generateGiftId(fixed('07'.repeat(32)))` | 32 bytes `07`; the result is not the array the source returned; mutating that array afterwards does not change the result |
| G7 | `generateGiftId(() => hex('aa' + '07'.repeat(32) + 'bb').subarray(1, 33))` | 32 bytes `07` (view accepted) |
| G8 | `generateGiftId(() => Buffer.alloc(32, 9))` | 32 bytes `09`, with prototype `Uint8Array.prototype` |
| G9 | `generateGiftId(fixed('07'.repeat(16)))` | `CryptoError` `RANDOM_SOURCE` |
| G10 | `generateGiftId()`, twice | two 32-byte plain arrays with different bytes |
| G11 | `generateKeyPair()` | a `KeyPair`; `verify(kp.publicKey, m, sign(kp.privateKey, m))` is `true` for `m = hex('72')`; `isValidPublicKey(kp.publicKey)` is `true` |
| G12 | `systemRandom(0)`, `systemRandom(-0)`, `systemRandom(32)`, `systemRandom(65536)` | plain `Uint8Array`s of lengths 0, 0, 32 and 65536 |
| G13 | `systemRandom(-1)`, `systemRandom(1.5)`, `systemRandom(65537)`, `systemRandom(NaN)`, `systemRandom(Infinity)`, `systemRandom(-Infinity)` | `RangeError` |

### K — private key representation

`kp = keyPairFromSeed(hex(seedR1))`, `k = kp.privateKey`.

| # | expression | result |
|---|---|---|
| K1 | `Reflect.ownKeys(k)`, `k instanceof PrivateKey` | `[]`, `true` |
| K2 | `JSON.stringify(k)`, `JSON.stringify({ a: [k] })` | each throws `CryptoError` `PRIVATE_KEY_EXPORT` |
| K3 | the five renderings of CRYPTO-PRIV-4, whitespace removed | contain none of ``9d61b19deffd5a60`, `157,97,177,157,239,253,90,96`, `nWGxne/9`, `357c83864f2833cb`, `53,124,131,134,79,40,51,203`, `NXyDhk8o`, `9b4f0afe280b746a`, `155,79,10,254,40,11,116,106`, `m08K/igL`, `307c83864f2833cb`, `48,124,131,134,79,40,51,203`, `MHyDhk8o`` |
| K5 | `encode(k)` (through `unknown`) | throws `SyrupError` `INVALID_VALUE` |
| K6 | `structuredClone(k)` | an object with no own properties; `sign` of it throws `TypeError` |
| K7 | `Reflect.ownKeys(kp)` as a set, `Object.isFrozen(kp)` | `{'publicKey', 'privateKey'}`, `true` |
| K8 | `const s = hex(seedR1); const kp2 = keyPairFromSeed(s); s.fill(0); kp2.publicKey.fill(0);` then `sign(kp2.privateKey, hex(''))` and `publicKeyOf(kp2.privateKey)` | R1's signature and R1's public key |
| K9 | `publicKeyOf(k) !== publicKeyOf(k)`, and both equal R1's public key | `true` |

## Decisions

Each item names its decision record and that record's status (`decided`: the
owner chose; `convention`: a working choice with no wire effect, see the
README).

- **D1: Follow the CapTP draft as it stood before September 2026.**
  (`target-pre-september-drafts`, decided; it supersedes
  `follow-nov-2026-drafts` and makes `no-test-suite-profile` moot) The pin is
  ocapn/ocapn d05fd19 (2026-08-16), the dialect that Endo, Goblins and the
  ocapn-test-suite speak. Its §Cryptography gives public keys and signatures
  as gcrypt-style Syrup lists, and says itself that "these representations
  are considered temporary", probably to be replaced by records. When
  upstream replaces them (PR #288), CRYPTO-WIRE-1 to CRYPTO-WIRE-4,
  CRYPTO-ID-1 and tables W, I, D, C and SV6 change.
- **D2: Raw bytes in the API, lists on the wire.** (part of
  `target-pre-september-drafts`, decided) Inside the API a public key is the
  raw 32 bytes and a signature the raw 64 bytes R‖S (RFC 8032 pure Ed25519,
  no context, no prehash), because that is what signing, verifying and
  hashing need. Only the four wire functions see the lists. They are strict:
  every list length, every symbol and the 32-byte length of `q`, `r` and `s`
  are checked, as Endo's `exactList` codecs do
  (`codecs/components.js`); the test suite's `from_syrup_record` checks the
  symbols but not every length. A malformed structure is
  `MALFORMED_STRUCTURE`, one code for both functions, since the caller knows
  which it called.
- **D3: Verification is strict RFC 8032, cofactorless, and rejects the 8
  small-order keys.** (`strict-rfc8032-verification`, decided;
  `reject-small-order-keys`, decided, final ruling) S < L, strict key
  decoding (§5.1.3), R checked by its canonical encoding, and a byte
  comparison against Z1–Z8. Endo (noble, ZIP-215) is more lenient; the owner
  chose not to copy it. Strictness gives each key point one accepted
  encoding, which matters because the Public Identifier hashes key bytes.
  Implementation note (not a requirement): on Node 22, `node:crypto` Ed25519
  verification (OpenSSL) enforces S < L and the cofactorless equation but
  decodes `A` leniently (it reduces y mod p and ignores x₀ when x = 0). So
  an implementation compares `A` against Z1–Z8, applies the CRYPTO-VER-2 byte
  test, returns `false` on a match, and otherwise calls `crypto.verify`,
  returning `false` if importing the key or verifying throws.
- **D4: Mixed-order keys are rejected by a separate full check.**
  (`reject-small-order-keys`, decided, final ruling) The owner expects
  well-generated keys and wants anything odd rejected. The subgroup test
  needs a scalar multiplication that `node:crypto` does not offer, so it is
  `isValidPublicKey` (BigInt arithmetic, about 1.5 ms), run once when a key
  is first received (session start, handoff), and not inside `verify`. Which
  callers must run it is for the session and handoff nodes.
- **D5: Public Identifier = SHA-256(SHA-256(encode(publicKeyToSyrup(key)))).**
  (`target-pre-september-drafts`, decided; it overrides
  `public-id-preimage-syrup`, whose `32:`‖key rule followed the November
  drafts' raw-ByteArray key) The pinned draft says to "serialize the per
  session public key as described here", i.e. the public-key list. The test
  suite (`utils/captp.py` `our_side_id`: `sha256(public_key.to_syrup())`
  twice) and Endo (`cryptography.js` `makePublicKeyIdFromDescriptor`) hash
  exactly those 96 bytes.
- **D6: Session ID = SHA-256(SHA-256(ASCII "prot0" ‖ lower ‖ higher)).**
  (`session-id-construction`, decided) Ascending unsigned bytewise order
  (`compareBytes`); "prot0" is 5 raw bytes. Endo and the test suite do the
  same. Equal IDs are computed, not rejected; whether a peer presenting our
  own key is an error is for the session node.
- **D7: The crossed-hellos comparison is `comparePublicIds`.**
  (`equality-by-canonical-encoding`, convention) CapTP compares the two
  Public Identifiers "in their syrup serialization" bytewise. Both
  serializations start with the same `32:`, so this equals comparing the raw
  IDs. Which IDs are compared and which session is aborted belongs to the
  session node.
- **D8: A wrong length throws; wrong content returns `false`.**
  (`crypto-wrong-length-throws`, convention) Lengths are fixed by the wire
  format, so a wrong length is a malformed message, not a failed
  verification. Once lengths are right, `verify` never throws, so a forged or
  garbage signature never becomes an exception.
- **D9: Randomness is injected; key generation is derivation from a seed.**
  (`injected-randomness`, convention) `generateKeyPair(random)` is
  `keyPairFromSeed(random(32))`, so key generation is deterministic under
  test (DET-2). Design rules, not observable through the contract: the unit
  never calls platform key generation; `systemRandom` is its only call of the
  CSPRNG (hence `randomness: true`); no function reads the clock; the bytes a
  `RandomSource` returns are copied as soon as they are checked. Later nodes
  that need randomness take a `RandomSource` defaulting to `systemRandom`.
- **D10: A private key is an opaque class instance whose key material lives
  in `#private` state.** (`opaque-private-key`, convention) A seed in a
  `Uint8Array` would be indistinguishable from data: logged, stringified,
  Syrup-encoded and sent. Node shows no `#private` fields, even with
  `showHidden` (checked on Node 22.23.5). Only the guarantee is pinned (no
  property, serialisation, clone or rendering yields the key); the exact
  `util.inspect` form, the prototype's shape and freezing are not.
- **D11: Signing a value means signing `encode(value)`; verifying means
  re-encoding.** (`sign-canonical-encoding`, decided) CapTP §desc:sig-envelope
  ("Syrup itself provides canonicalization"). By SYRUP-DEC-17 the
  re-encoding of a decoded value equals the received bytes. `EncodeOptions`
  pass through, so a caller can match its decode limits, and
  `maxOutputBytes` bounds what is encoded.
- **D12: Arguments are validated at runtime.** (`runtime-argument-checks`,
  convention) Later nodes pass fields of decoded messages, so a missed type
  check upstream fails here as a `TypeError`, not as a platform exception or
  a wrong hash. Only the checks listed under Throws are made.
- **D13: No timing guarantees.** (no separate record) Signing relies on
  OpenSSL's constant-time Ed25519; the unit's own code reads private key
  material only to hand it to `node:crypto`. Everything else handles public
  data. Timing cannot be checked reliably in this framework.
- **D14: Results are plain, fresh `Uint8Array`s; returned containers are
  frozen.** (`fresh-byte-arrays`, convention; `frozen-returned-values`,
  decided) As in the syrup contract, even though `node:crypto` returns
  `Buffer`s.
- **D15: Gift IDs are always generated as exactly 32 bytes** (no separate
  record; CapTP §desc:handoff-give "a randomly generated 32 byte
  bytearray"). Which lengths are accepted on receipt is for the handoff node.
- **D16: Out of scope here:** what signatures cover, which keys must pass
  `isValidPublicKey` and when, and session or handoff validation.

## Open questions

None for this node. Earlier questions are settled: the Public Identifier
preimage (D5), verification strictness (D3) and small-order and mixed-order
keys (D3, D4).
