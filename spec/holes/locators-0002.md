---
id: locators-0002
kind: hole
about: [LOC-SYR-2, LOC-TYPE-2]
found-by: implementer
class: clarification
status: open
blocks: false
evidence: []
---
# The swiss byte array in sturdyRefToSyrup's output need not own its buffer

LOC-SYR-2 says `S` is "a new plain `Uint8Array` holding a copy of the bytes
of `r.swissNum`". LOC-TYPE-2 requires `byteOffset === 0` and
`byteLength === buffer.byteLength` for the `swissNum` of a returned
`SturdyRef`, but LOC-SYR-2 does not require this of the Syrup field.

- Reading A: `S` may be a view into a larger fresh buffer, for example a
  slice of a pooled allocation that shares no memory with the argument.
- Reading B: `S` owns its whole buffer, as everywhere else in this unit and
  in syrup's contract.

The input that tells them apart:
`const s = sturdyRefToSyrup(r).fields[1]; s.byteOffset === 0 && s.byteLength === s.buffer.byteLength`.
Attributed to the implementer (the source does not say).

## Resolution

Add the ownership condition of LOC-TYPE-2 to LOC-SYR-2 (reading B). Add a
check asserting both properties for U24 and U25.
