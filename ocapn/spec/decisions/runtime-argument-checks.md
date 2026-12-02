---
id: runtime-argument-checks
kind: decision
status: convention
affects: [SYRUP-OPT-3, SYRUP-STREAM-3, CRYPTO-KEY-2, CRYPTO-KEY-5, CRYPTO-SIGN-2, CRYPTO-VER-3, CRYPTO-VER-4, CRYPTO-ID-2, CRYPTO-SID-3, CRYPTO-CMP-1, CRYPTO-RAND-2, CRYPTO-PRIV-1, MSG-BYTES-2, MSG-FRAME-5]
sources: []
---
# The syrup decoders, every crypto function, decodeOp and the frame decoder throw TypeError for an argument of the wrong runtime kind

## Decision

These functions check the runtime kind of their arguments and throw
`TypeError` for a wrong one:

- **syrup**: `decode`, `decodePrefix` and `SyrupStreamDecoder.push` for a
  `bytes` or `chunk` that is not `instanceof Uint8Array`, and
  `createStreamDecoder` for an `onValue` that is not a function, each after
  options are validated (SYRUP-OPT-3; vectors O7, O22, O23, O36, S10). A
  failed stream decoder throws its stored error instead, and a `TypeError`
  from `push` does not fail the decoder (SYRUP-STREAM-3; S10, S11).
- **crypto**: every function, for a `Uint8Array` parameter whose argument is
  not `instanceof Uint8Array`, a `privateKey` that is not a genuine
  `PrivateKey`, or a `random` that is neither `undefined` nor a function;
  each argument's kind is checked before its length (CRYPTO-KEY-2, CRYPTO-KEY-5,
  CRYPTO-SIGN-2, CRYPTO-VER-3, CRYPTO-VER-4, CRYPTO-ID-2, CRYPTO-SID-3,
  CRYPTO-CMP-1, CRYPTO-RAND-2, CRYPTO-PRIV-1; T8 to T11, T13, T18 to T20,
  G5, W10, V35).
- **messages**: `decodeOp`, through `decode`'s `TypeError`,
  `FrameDecoder.push` for a `chunk` that is not a `Uint8Array`, and
  `createFrameDecoder` for an `onOp` that is not a function (MSG-BYTES-2,
  MSG-FRAME-5).

Every other function of these units, and every function of the locators
unit, assumes its arguments are genuine values of their declared types
(`closed-world-contracts`), and an ill-typed argument there is outside the
contract.

Reason: the functions listed receive fields of decoded messages and raw
input from the layers above, so a type check missed in those layers is
reported here as a `TypeError`, a programming error the caller can
recognise, rather than as a platform exception from deeper code or, for a
hash or comparison, as a wrong result. The checks are local to the JS API
and change no byte on the wire.

## Alternatives

- **Ill-typed arguments outside the contract for these functions too**: the
  `TypeError` clauses of every listed requirement disappear, with the vectors
  above. A missed check in a layer above would surface as a platform
  exception or a wrong hash.
