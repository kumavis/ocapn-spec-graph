---
id: syrup-0001
kind: hole
about: [SYRUP-STREAM-6, SYRUP-STREAM-5]
found-by: adversary-code
class: code-fault
status: resolved
blocks: true
evidence: [spec/holes/evidence/syrup/SYRUP-STREAM-6.failed-decoder-memory.test.ts]
---
# A failed stream decoder keeps a buffer about twice the failing chunk

Pilot finding A1, against generation 2 of `gen/syrup`. The test pushes one
32 MiB chunk of `t` bytes (0x74) whose last byte is replaced by `x` (0x78).
`push` throws a `SyrupError`, and `pending` stays 0, as SYRUP-STREAM-5 requires
of a throwing `push`. After four full GCs the decoder still holds about 64 MiB
of `ArrayBuffer` memory, roughly twice the failing chunk. The test's bound is
`N / 8` = 4 MiB. The control (the same chunk with no `x`) stays small.
SYRUP-STREAM-6 says "the decoder's buffered memory is O(`pending`)". That holds
for every decoder, including a failed one, and its `pending` is 0 here. The
requirement is clear and the code violates it, so this is a code fault and not
a spec gap.

## Resolution

Regenerate `gen/syrup` so that a decoder drops its work buffer when it fails
and keeps only the stored error that SYRUP-STREAM-3 needs. Move the test into
`gen/syrup/check/`, importing `../index.ts` instead of the absolute path, with
a name that starts `SYRUP-STREAM-6:`. Optionally, add a stream vector to table
S: "after a failing push, `pending` is unchanged and the decoder holds no
buffer". The measurement method is shared-0005.

Resolved (2026-11-26, syrup node revision 3): SYRUP-STREAM-6 now states that a failed decoder holds O(1) bytes besides its stored error, retaining no buffer proportional to S, the failing chunk or `pending`; the Contract's Resources prose states how checks measure memory (retained `ArrayBuffer` growth after forced GC, ≥ 10 live instances, threshold between 8 × the bound and the faulty retention). Vector R3 (20 failed decoders, < 32 MiB). The code itself regenerates.
