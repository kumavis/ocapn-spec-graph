---
id: locator-limits
kind: decision
status: needs-owner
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
