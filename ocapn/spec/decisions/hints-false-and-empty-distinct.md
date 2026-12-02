---
id: hints-false-and-empty-distinct
kind: decision
status: decided
affects: [LOC-DEF-2, LOC-TYPE-3, LOC-SYR-1, LOC-SYR-4, LOC-RT-1, LOC-RT-2, LOC-CTOR-1, LOC-ID-1]
sources: [upstream:locators-peer-syrup, upstream:netlayers-onion, upstream:locators-peer-locator, upstream:locators-peer-uri]
---
# Hints `f` and `{}` are distinct values that identify the same peer; a locator built without hints has `false`

## Decision

The hints of a locator are `false` (the Syrup `f`) or an array of entries
(the Syrup struct), and `[]` is the empty struct `{}`. The two are different
values: the normal form keeps whichever was given (LOC-DEF-2, LOC-TYPE-3),
`peerToSyrup` writes `false` as `f` (0x66) and `[]` as `{}` (0x7b 0x7d)
(LOC-SYR-1), `peerFromSyrup` reads `f` as `false` and an empty struct as `[]`
(LOC-SYR-4 steps 6 and 7), and each survives the Syrup round trip with
identical bytes (LOC-RT-1, LOC-RT-2; vectors S1, S2, U31). For peer identity
they are equal: `samePeer` ignores hints entirely, so `false`, `[]` and any
two hint sets compare equal (LOC-ID-1; K1, K2, K18, S7). `peerLocator` with
`hints` omitted or `undefined` gives `false` (LOC-CTOR-1; C26), and `[]`
given stays `[]` (C27). The URI form of the two is decision
`uri-empty-hints-form`.

Reason: the pinned Locators.md types the field "struct | false" and says "If
no hints are used this field can be set to false" (upstream
`locators-peer-syrup`), so a peer may write either. A locator is signed: the
location of `op:start-session` inside `<my-location LOC>`, and
`exporter-location` inside a signed `desc:handoff-give`; the signature is
checked over the re-encoding of the decoded value (decision
`sign-canonical-encoding`). If decoding turned `{}` into `false`, or the
reverse, the re-encoding of a received locator would differ from the bytes
the peer signed, and its valid signature would fail here. Neither form
changes identity, because "the designator and transport are the only pieces
of information which need to match" (upstream `locators-peer-locator`).
`false` is emitted when no hints are given because Locators.md writes the
no-hints case as "hints are set to false" (upstream `locators-peer-uri`), and
Netlayers.md says for onion "Hints are not used, so this may be set to
false/omitted" (upstream `netlayers-onion`). Endo at 04974c8 (read from
source, not run) also keeps `f` and `{}` apart in-band and re-encodes the
decoded location to check its signature, so locators signed by either side
verify on the other; its netlayers write `{}` hints, which this unit reads as
`[]`.

## Alternatives

- **Normalise `{}` to `false` on decode (or `false` to `{}`)**: LOC-DEF-2,
  LOC-TYPE-3, LOC-SYR-1, LOC-SYR-4 step 7, LOC-RT-1, LOC-RT-2 and the `Hints`
  type change; S1, S2 and U31 change. It lost because a location signed by a
  peer that wrote the other form would re-encode to different bytes and fail
  verification here.
- **Emit `{}` when no hints are given**: LOC-CTOR-1 changes; C26 gives `[]`.
  It lost because the pinned drafts describe the no-hints case as `false`.
- **Treat the two as different peers**: LOC-ID-1 to LOC-ID-3 change; K2 and
  K18 become `false`. It lost because the drafts make identity transport and
  designator only.
