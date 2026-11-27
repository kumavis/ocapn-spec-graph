---
id: error-classes-and-codes
kind: decision
status: convention
affects: [SYRUP-ERR-1, SYRUP-ERR-3, SYRUP-ERR-4, SYRUP-DEC-7, CRYPTO-ERR-1, LOC-ERR-1, LOC-ERR-2, LOC-ERR-3, MSG-ERR-1]
sources: [syrup#D11, locators#D12, messages#D17]
---
# One error class per unit, with string codes; only syrup carries offsets

## Decision

Each unit throws one `Error` subclass (`SyrupError`, `CryptoError`,
`LocatorError`, `MessageError`) with a string `code`; messages are not part of
any contract. Syrup errors also carry a byte `offset` (INVALID_UTF8 at the
start of the token, so `TextDecoder` can be used); locator and message errors
carry codes only, because a position in a pasted URI or a decoded record adds
nothing. Written down only by the locators (D12) and messages (D17) authors;
syrup and crypto follow the same pattern without a D-item.

Triage: convention — TypeScript error API only; codes never reach the wire.

## Alternatives

- **Built-in error types (TypeError/RangeError) with messages**: every *-ERR-*
  requirement and every requirement naming a code changes. Not chosen: callers
  could not branch on the failure class.
- **Offsets in locator and message errors too**: LOC-ERR-1 and MSG-ERR-1 gain a
  position field. Not chosen (locators D12).
