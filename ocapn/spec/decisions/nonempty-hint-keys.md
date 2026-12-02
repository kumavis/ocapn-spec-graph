---
id: nonempty-hint-keys
kind: decision
status: decided
affects: [LOC-VAL-3, LOC-URIP-13]
sources: [upstream:model-struct]
---
# A hint key may be the empty string; in a URI it is written `?=value`

## Decision

The empty string is a valid hint key, in every form (LOC-VAL-3; vector C14).
In-band, `peerFromSyrup` accepts a struct entry with key `0""` (LOC-SYR-4 step
7). In a URI, each pair is split at its first `=` and the part before it may
be empty (LOC-URIP-13), and `formatUri` writes the empty key as nothing
before the `=` (LOC-URIF-2), so `ocapn://d.tcp?=v` is the hint `['', 'v']`
(U34, U42, N25). The empty key is subject to the same duplicate rule as any
other: two of them are `DUPLICATE_HINT` (F51, M91). Peer identity ignores it
(K18).

Reason: the pinned drafts set no rule on a hint key's content: Locators.md
makes hints a struct, and Model.md requires only that each struct key "must
be a String, and must be non-Equal to any other key within a Struct"
(upstream `model-struct`); the empty String is a String. Accepting it means an
in-band struct with an empty key, which Endo at 04974c8 (read from source, not
run) accepts and writes if given, is read here rather than rejected, and the
key round-trips through the Syrup form (LOC-RT-1) and the URI form (LOC-RT-3),
because splitting at the first `=` reads `?=v` unambiguously. A URI such as
`?=v` is therefore a hint, not an error, even where a person meant something
else.

## Alternatives

- **Reject the empty key with `BAD_HINT`**: LOC-VAL-3 and LOC-URIP-13 change;
  C14, U34, U42, N25 and K18 fail, and F51 and M91 give `BAD_HINT`. It lost
  because it rejects an in-band struct the drafts allow and Endo can send,
  although the empty key round-trips through both forms without the rule.
