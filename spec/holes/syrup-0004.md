---
id: syrup-0004
kind: hole
about: [syrup, SYRUP-ENC-14]
found-by: adversary-code
class: contradiction
status: resolved
blocks: true
evidence: []
---
# encode has no output-size limit, so "nothing else is thrown" cannot hold

Pilot finding B5. The contract's **Throws** rule says that `encode`, called
with any arguments, throws only `SyrupError` or (for bad options) `RangeError`,
and that "Nothing else is thrown." But `encode` has no limit on output size, and
`SyrupErrorCode` has no code for one. A small value with shared subvalues has
an exponentially large encoding while staying within `maxDepth`. For example:
`let v = true; for (let i = 0; i < 60; i++) v = [v, v];`. Its depth is 60, and
its encoding is about 2^61 bytes. No implementation can return that, so it
must either throw an allocation `RangeError` or exhaust memory, and the Throws
rule cannot hold. (The pilot reported the gap. This exact input was not run.)

## Resolution

Option 1: add `EncodeOptions.maxOutputBytes` (integer 1..`Number.MAX_SAFE_INTEGER`,
default 16777216, the same as `maxValueBytes`). When the output would exceed
it, encode throws `LIMIT_SIZE` with `offset` undefined, before allocating
more. Add an E vector: the input above throws `LIMIT_SIZE` in O(limit) time.

Option 2: declare engine allocation failure outside the contract.

Option 1 changes the contract and every dependant. The owner may want to choose
between the two, and if so this hole also becomes a decision.

Resolved (2026-11-26, syrup node revision 3): Option 1, per the owner's ruling: `EncodeOptions.maxOutputBytes` (integer 1..2^52, default 268435456; SYRUP-LIM-1, SYRUP-OPT-2) and new SYRUP-ENC-17 (running output count during the walk, `LIMIT_SIZE` with `offset` undefined as soon as it exceeds the limit, at most L + 1 values walked, no output allocation beyond O(L)); SYRUP-ENC-15 gains the count as step 4; `LIMIT_SIZE` moved to the "both" codes. Vectors E63–E75 (including the `[v, v]`×60 DAG, E74), E77/E78 (default boundary), R6 (O(L) scaling).

## Endo

Endo's encoder has no output-size limit and does not detect shared subvalues. It walks the value
recursively and appends to a `BufferWriter` that doubles its capacity
(`packages/ocapn/src/syrup/buffer-writer.js:66-82`: `while (capacity < required) { capacity *= 2; }
const bytes = new Uint8Array(capacity);`), starting at 256 bytes (`packages/ocapn/src/syrup/encode.js:9`).
For the `[v, v]`×60 input it would spend exponential time. It ends either when `new Uint8Array`
throws a `RangeError` (allocation failed, or invalid length) or when the process runs out of memory.
The `RangeError` is caught at each codec level and re-thrown as a plain `Error` with it as `cause`
(`packages/ocapn/src/syrup/codec.js:41-44` `${codecName}: write failed at index …` with `{ cause: error }`).
Endo has no error contract that says what may be thrown.

Endo-verdict: silent
Endo-change: none; Endo corresponds to Option 2 (allocation failure outside the contract).

Ruling (2026-11-26, owner): Owner accepted the PM's proposal: add an encode output limit (`EncodeOptions.maxOutputBytes`, default 268435456) that throws `LIMIT_SIZE`. Pending application.
