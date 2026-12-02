---
id: locator-limits
kind: decision
status: decided
affects: [LOC-LIM-1, LOC-LIM-2, LOC-VAL-1, LOC-VAL-2, LOC-VAL-3, LOC-VAL-4, LOC-VAL-5, LOC-VAL-6, LOC-URIP-1, LOC-URIP-13, LOC-URIF-4, LOC-SYR-4]
sources: []
---
# Locator limits are fixed: 64 UTF-8 bytes for a transport or hint key, 1024 bytes for a designator, hint value or swiss number, 32 hints, 131072 UTF-16 code units for a URI

## Decision

`LOCATOR_LIMITS` is a frozen object deep-equal to `{ maxTransportBytes: 64,
maxDesignatorBytes: 1024, maxHints: 32, maxHintKeyBytes: 64,
maxHintValueBytes: 1024, maxSwissBytes: 1024, maxUriLength: 131072 }`; the
limits are constants and cannot be configured (LOC-LIM-1). Byte limits count
UTF-8 bytes (or the bytes of the swiss number); the URI limit counts UTF-16
code units of the input string. They are checked at every entry point:

- a transport over 64 bytes is `BAD_TRANSPORT` (LOC-VAL-1; vectors C1, C2,
  C41, C42, F47, L6, L7, L20, L21);
- a designator over 1024 bytes is `BAD_DESIGNATOR` (LOC-VAL-2; C10 to C13,
  L3 to L5);
- a hint key over 64 bytes or a hint value over 1024 bytes is `BAD_HINT`
  (LOC-VAL-3, LOC-VAL-4; C16 to C18, L10 to L13);
- more than 32 hints is `TOO_MANY_HINTS`, decided before any entry is read,
  for a typed array, an in-band struct and a URI query (LOC-VAL-5, LOC-SYR-4
  step 7, LOC-URIP-13 step 2; C20 to C22, F27, L14 to L16), and an in-band
  struct of more than 32 entries is rejected in time that does not grow with
  its entries (LOC-LIM-2);
- a swiss number over 1024 bytes is `BAD_SWISS` (LOC-VAL-6; C29 to C31, F32,
  L8, L9);
- a URI string longer than 131072 code units is `URI_TOO_LONG` before any
  character is examined (LOC-URIP-1; L1, L2).

The longest valid locator formats to 109154 characters (LOC-URIF-4, LOC-LIM-1;
L17), below `maxUriLength`, so `formatUri` never produces a string `parseUri`
rejects and the URI round trip has no exceptions (LOC-RT-3; L19).

Reason: every field reaches this unit from a remote peer, in
`op:start-session`, in `desc:handoff-give` or in a URI given out of band.
Fixed caps bound the memory and time one locator can cost (constraint NQ-1,
LOC-LIM-2), and make the boundary between accepted and rejected the same for
every caller and every instance of the unit: a locator valid here is valid
wherever this unit runs. The pinned Locators.md and Netlayers.md set no
limits, so the values are this unit's own. The known locators fit well
inside them: the onion designator of U2 is 56 bytes, the libp2p one of U8 46
bytes, the test suite's `tcp-testing-only` transport 16 bytes. `maxUriLength`
is above the longest output of `formatUri`: with every byte of every field
percent-encoded and the swiss number in base64url, 8 + 3072 + 1 + 192 + 3 +
1366 + 1 + 32 × 3265 + 31 = 109154. Endo at 04974c8 (read from source, not
run) checks no length or count on any locator field, so it accepts every
locator this unit emits, and a locator from an Endo peer that exceeds a limit
here is rejected with the code above.

## Alternatives

- **Larger limits (for example hint values long enough for several
  introducer keys)**: LOC-LIM-1, LOC-VAL-1 to LOC-VAL-6, LOC-URIP-1,
  LOC-URIP-13 and LOC-URIF-4 change; vectors C1, C2, C10 to C13, C16 to C22,
  C29 to C31, C41, C42, F27, F32, F47 and L1 to L21 change. Each locator from
  a peer can then cost more memory and time; no locator in the pinned sources
  needs more.
- **Configurable limits**: the contract gains an options argument on every
  entry point, and LOC-LIM-1 and LOC-LIM-2 change. It lost because two
  instances configured differently would disagree on which locators are
  valid, and a URI one formats could be rejected by the other, so LOC-RT-3
  would need exceptions.
- **No limits**: the size and count clauses of LOC-VAL-1 to LOC-VAL-6,
  LOC-URIP-1 and LOC-LIM-1 are withdrawn. It lost because a remote peer would
  then decide how much memory and time one locator costs, and `parseUri`
  would lose its O(1) rejection of an oversized input.
