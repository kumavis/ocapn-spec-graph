---
id: ig-sturdyrefs
kind: upstream
source: ocapn:implementation-guide/Implementation Guide.md
section: Sturdyrefs
lines: 125-141
sha256: fe50725cf2d34552e8d40687ccfd5f98a8ca45bfc2643dadc197472efc97cdef
affects: [LOC-SYR-6, LOC-VAL-6, PEER-REF-1, PEER-REF-2]
---
Non-normative: a sturdyref is encoded as `<ocapn-sturdyref peer swiss-num>`,
`peer` an ocapn-peer record and `swiss-num` "Binary data which identifies a
specific object"; its string form maps to the record as the Locators
specification defines, and the object is obtained with the bootstrap object's
`fetch` method.
