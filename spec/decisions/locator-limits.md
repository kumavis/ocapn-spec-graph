---
id: locator-limits
kind: decision
status: decided
affects: [LOC-LIM-1, LOC-LIM-2, LOC-VAL-1, LOC-VAL-2, LOC-VAL-3, LOC-VAL-4, LOC-VAL-5, LOC-VAL-6, LOC-URIP-1, LOC-URIP-13, LOC-URIF-4, LOC-SYR-4]
sources: [locators#D13, locators#Q5]
---
# Fixed locator limits 64 / 1024 / 32 / 64 / 1024 / 1024 / 131072

## Decision

Transport 64 units, designator 1024 bytes, 32 hints, hint key 64 and value 1024
bytes, swiss 1024 bytes, URI 131072 characters; fixed constants, not options,
chosen so the longest valid locator formats to 110604 characters and
`formatUri` never produces what `parseUri` rejects. Chosen by the locators
author (D13); upstream sets none. messages reuses 1024 for the gift-id cap.

Triage: needs-owner — sets fixed locator limits a remote peer can hit; upstream sets none.

## Alternatives

- **Larger limits (prelay hints may carry several introducer keys)**:
  LOC-LIM-1, LOC-VAL-1..6, LOC-URIP-1/13 and LOC-URIF-4 change; vectors C1, C2,
  C10-C13, C16-C22, C29-C31, F27, F32, L1-L17 change. Not chosen yet.
- **Configurable limits**: the contract and LOC-LIM-1/2 change. Not chosen.

## Endo

Endo sets no locator limits: no length, count or size check exists for transport, designator, hints,
hint keys/values or swiss numbers (components.js:44-52 and descriptors.js:315-316 only type-check),
and the Syrup reader has no maximum either (the only clamp is packages/ocapn/src/syrup/buffer-reader.js:139
"size = Math.max(0, Math.min(state.length - state.index, size))"). There is no URI parser, so no URI
length limit. By accident Endo accepts any size that fits in memory.

Endo-verdict: silent
Endo-change: none

Ruling (2026-11-26, PM judgment at the owner's direction): keep. Limits on peer-controlled sizes are needed for the non-quadratic constraint; the values (32 hints; 1024 bytes for designator, hint value and swiss number; 64 for transport and hint key) stand.
