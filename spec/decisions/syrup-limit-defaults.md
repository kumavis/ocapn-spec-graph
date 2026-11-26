---
id: syrup-limit-defaults
kind: decision
status: decided
affects: [SYRUP-LIM-1, SYRUP-OPT-2, MSG-OPT-1, MSG-WALK-6]
sources: [syrup#D10, syrup#Q3, messages#D16]
---
# Limit defaults 128 depth / 1024 digits / 16 MiB, caps 1000 / 100000

## Decision

Defaults: `maxDepth` 128, `maxIntegerDigits` 1024, `maxValueBytes` 16 MiB;
option caps 1000 depth and 100000 digits keep a recursive implementation within
Node's default stack and bound BigInt conversion. Chosen by the syrup author
(D10); messages copies 128/1024 and the 1000 cap for its traversal and frame
decoder options. Not checked for interop: no other implementation documents
limits.

Triage: needs-owner — sets default limits and caps a remote peer can hit, with no interop data.

## Alternatives

- **Other defaults (e.g. smaller for constrained peers, larger for bulk
  data)**: SYRUP-LIM-1 and the contract comments in syrup and messages
  (MSG-OPT-1) change; vectors V51, V52, M49, M52, M53, M58, P17 change. Not
  chosen: no interop data.
- **Higher caps**: SYRUP-OPT-2, SYRUP-LIM-5 and MSG-WALK-6 change; an iterative
  implementation becomes mandatory. Not chosen.

## Endo

Endo has no limits and so no defaults. There is no `maxDepth`, digit or size option anywhere in
`packages/ocapn/src/syrup/` (see the `## Endo` section of syrup-limits). The only incidental bounds
are the JS call stack (deep nesting gives a `RangeError`) and the size of the buffer the netlayer
passes in (`packages/ocapn/src/syrup/decode.js:503-507` `makeSyrupReader = (bytes, options = {})`,
whose only option is `name`).

Endo-verdict: silent
Endo-change: none

Ruling (2026-11-26, owner): `maxValueBytes` default becomes 256 MiB (268435456), following the owner's frame-size ruling; depth 128 and 1024 digits stand as working choices.

Ruling (2026-11-26, PM judgment at the owner's direction): keep depth 128 and 1024 digits; the size default is 256 MiB per the owner's frame-size ruling.
