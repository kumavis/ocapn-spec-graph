---
id: canonical-nan-encoding
kind: decision
status: decided
affects: [SYRUP-ENC-4, SYRUP-ENC-12]
sources: [upstream:model-float64, upstream:notation-float64, syrup#D5, divergences#8]
---
# Every NaN encodes as 7ff8000000000000

## Decision

Whatever its sign or payload, a NaN is encoded as the canonical bytes, so two
NaN struct keys are duplicates. Chosen by the PM (item 8) and the syrup author
(D5); Model.md only "encourages" a canonical NaN.

Triage: needs-owner — goes beyond Model.md's "encourages" and fixes the bytes emitted for every NaN.

## Alternatives

- **Preserve NaN payload bits on encode**: SYRUP-ENC-4 changes and
  SYRUP-ENC-12's NaN-duplicate example no longer holds; JS engines may
  canonicalise payloads anyway. Not chosen.

## Endo

Endo's encoder writes every NaN as the canonical bytes: `packages/ocapn/src/syrup/encode.js:37`
`const NAN64 = new Uint8Array([0x7f, 0xf8, 0, 0, 0, 0, 0, 0]);` and `encode.js:106-108`
`} else if (Number.isNaN(value)) { // Canonicalize NaN  bufferWriter.write(NAN64);`. The OCapN
passable path uses this writer for every JS `number` (`packages/ocapn/src/codecs/passable.js:200`
`number: AtomCodecs.float64,`). The same branch also collapses -0 to +0
(`encode.js:103-105` `if (value === 0) { // Canonicalize 0  bufferWriter.writeFloat64(0, false);`).
That is a separate point: Model.md says "OCapN preserves the distinction between +0 and -0".

Endo-verdict: same
Endo-change: none for NaN. (The -0 collapse does not match SYRUP-ENC-12's "0 and -0 are distinct keys" or Model.md; this is reported separately.)

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo does the same; the working choice stands.
