---
id: syrup-0003
kind: hole
about: [SYRUP-STREAM-6, SYRUP-STREAM-4]
found-by: adversary-code
class: clarification
status: resolved
blocks: false
evidence: []
---
# What "n" is in the memory bound of a stream decoder

Pilot finding B4. Contract, **Resources**, says: "Let n be the number of bytes
examined (decoding) … Memory is O(n)". SYRUP-STREAM-4 forbids keeping a
reference to `chunk`. So an implementation may copy the whole chunk when it
arrives. Generation 2 does this: a 64 MiB chunk whose first byte is invalid
(for example `x`, 0x78) is copied before any byte is examined.

- Reading A: n is the number of bytes examined, here 1. A transient 64 MiB
  copy breaks O(n).
- Reading B: for a stream, n is |S| (or the chunk length). The copy is O(n),
  and SYRUP-STREAM-6 bounds only the memory kept *between* calls, which is
  O(`pending`).

The input that tells them apart is one `push` of that 64 MiB chunk, measuring
peak `ArrayBuffer` memory during the call.

## Resolution

Choose reading B, which the time bound O(|S| + calls) already assumes. In
Resources, write: "During one `push`, transient memory is O(`pending` +
`chunk.byteLength`). Between calls it is O(`pending`) (SYRUP-STREAM-6). The
bytes-examined measure applies to `decode` and `decodePrefix`." Add an S
vector: pushing a 64 MiB chunk that starts with `x` throws
`UNEXPECTED_BYTE` @0 and leaves `pending` 0.

Resolved (2026-11-26, syrup node revision 3): Reading B adopted in the Contract's Resources prose: during one `push`, transient memory is O(`pending` + `chunk.byteLength`); between calls O(`pending`) (O(1) once failed, SYRUP-STREAM-6); the bytes-examined measure applies to `decode` and `decodePrefix` only.
