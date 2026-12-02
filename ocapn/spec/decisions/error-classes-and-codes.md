---
id: error-classes-and-codes
kind: decision
status: convention
affects: [SYRUP-ERR-1, SYRUP-ERR-3, SYRUP-ERR-4, SYRUP-DEC-7, CRYPTO-ERR-1, LOC-ERR-1, LOC-ERR-2, LOC-ERR-3, MSG-ERR-1]
sources: []
---
# Each unit throws one Error subclass identified by a string code; only SyrupError carries a byte offset and only MessageError a cause

## Decision

Every failure that depends on a value or on bytes is thrown as the unit's
own `Error` subclass, whose `code` identifies the failure and whose
`message` is part of no contract:

- `SyrupError` (`name` `'SyrupError'`) has `code` and `offset`. A decoding
  error's `offset` is the byte index the raising requirement names, relative
  to the input view or absolute in a stream; an encoding error's is
  `undefined` (SYRUP-ERR-1, SYRUP-ERR-3, SYRUP-ERR-4). `INVALID_UTF8` reports
  the start `r` of the string's digit run, not the first invalid byte
  (SYRUP-DEC-7; vectors M25 to M31).
- `CryptoError` (`name` `'CryptoError'`) has `code` only (CRYPTO-ERR-1).
- `LocatorError` (`name` `'LocatorError'`) has `code` only, and the locators
  unit throws nothing else (LOC-ERR-1 to LOC-ERR-3).
- `MessageError` (`name` `'MessageError'`) has `code` and `cause`: a
  `BAD_LOCATOR`, `BAD_CRYPTO` or `SYRUP` error carries the `LocatorError`,
  `CryptoError` or `SyrupError` behind it as `cause`, with the code that
  unit gives for the same input; no other code has a cause (MSG-ERR-1).

Errors from argument kinds and options are `TypeError` and `RangeError`, as
each node's Throws rule lists (`runtime-argument-checks`).

Reason: a caller branches on `code`, which every implementation gives
identically (`fixed-check-order`); message texts are free to change. A
syrup offset locates the fault in the bytes received; reporting
`INVALID_UTF8` at the token start
lets an implementation validate the whole payload with a fatal
`TextDecoder`, which does not say where it failed. A locator or message
failure is identified by its code and by the field the check order names; a
position inside a decoded record or a pasted URI would add no information
the code lacks. `MessageError`'s `cause` lets a session catch one error type
and still see the underlying fault. Codes are local to the JS API and never
reach the wire.

## Alternatives

- **Built-in `TypeError` and `RangeError` with messages**: every *-ERR-*
  requirement and every requirement naming a code changes; callers could
  tell failures apart only by parsing messages.
- **Offsets in locator and message errors too**: LOC-ERR-1, LOC-ERR-2 and
  MSG-ERR-1 gain a position field, which every check order would then have
  to define, for no information the code does not give.
- **`INVALID_UTF8` at the first invalid byte**: SYRUP-DEC-7 and
  SYRUP-PREFIX-4 change, and M25 to M31 report other offsets; an
  implementation could no longer validate a payload with a fatal
  `TextDecoder` alone.
