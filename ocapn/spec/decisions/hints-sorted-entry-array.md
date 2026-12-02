---
id: hints-sorted-entry-array
kind: decision
status: convention
affects: [LOC-DEF-1, LOC-DEF-2, LOC-TYPE-3, LOC-CTOR-2, LOC-URIF-2, LOC-SYR-1, LOC-SYR-4, LOC-URIP-13]
sources: []
---
# Hints are a frozen array of `[key, value]` entries sorted by the UTF-8 bytes of the keys

## Decision

The `Hints` type is `false | readonly HintEntry[]`, with `HintEntry` a
`[key, value]` pair of strings. Every returned hints array is frozen, its
entries are frozen 2-element arrays, no two keys are equal, and the entries
are in key order (LOC-TYPE-3): ascending `compareBytes` order of the keys'
UTF-8 encodings, which is not JS `<` on strings (LOC-DEF-1; vector U21).
Every function computes its result from the normal form (LOC-DEF-2), so
permuting the entries of an argument changes no valid result (LOC-CTOR-2;
C28, C34). `formatUri` writes the query in key order (LOC-URIF-2; U22, N9,
N22). `peerToSyrup` gives the struct's entries in key order, and `encode`
writes them in Syrup's canonical order, which can differ (LOC-SYR-1; U22, S4).
`peerFromSyrup` and `parseUri` return entries in key order whatever order they
arrived in (LOC-SYR-4 step 7, LOC-URIP-13; S3, N9).

Reason: as a plain JS object, a hint map would give the key `__proto__`
special meaning, so that key could not be held as data, and its key order
would follow JS property-order rules rather than the keys' bytes. A
`Map` keeps insertion order, which constraint DET-1 forbids from reaching
output when the data is the caller's. A sorted array gives each hint set
exactly one value, so deep equality of two locators is equality of their hint
sets, and a URI has one canonical query (LOC-RT-4). UTF-8 byte order does not
depend on how a language stores strings; JS `<` compares UTF-16 code units
and orders U+FF61 after U+1F600 (U21). The order is visible only in the TS
value and in the order of `formatUri`'s query; the Syrup bytes are canonical
either way, and a reader that treats the query as a set of pairs reads the
same hints.

## Alternatives

- **Syrup's canonical order (length prefix first) in the TS value and the
  URI**: LOC-DEF-1, LOC-TYPE-3 and LOC-URIF-2 change; U22 writes `?b=1&aa=2`,
  and S3 and S4 list `b` first. It lost because the URI would list keys by
  encoded length rather than lexicographically.
- **A JS object or a `Map`**: the `Hints` type and LOC-DEF-2, LOC-TYPE-3,
  LOC-CTOR-2, LOC-SYR-1, LOC-SYR-4 and LOC-URIP-13 change. It lost because of
  the `__proto__` and key-order hazards of an object and the insertion order
  of a `Map` (DET-1).
