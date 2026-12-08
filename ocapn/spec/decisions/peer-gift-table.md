---
id: peer-gift-table
kind: decision
status: needs-owner
affects: [PEER-EXP-2, PEER-EXP-4, PEER-END-1, PEER-END-2]
sources: [upstream:captp-d05-handoff-exporter, upstream:captp-d05-deposit-gift, upstream:captp-d05-receiving-handoff-receive]
---
# Gifts are held per gifter session and gift id, one deposit and one waiting withdrawal per key, with no limit on their number, and are dropped or broken when their sessions end

## Decision

A deposit on session X is checked (exactly a gift id of at most 1024 bytes
and a Ref, else `err('bad deposit-gift arguments')`) and keyed by (X, gift
id). A key holds at most one gift: a second deposit under a held key is
refused with `err('gift id in use')`. A deposit answers `VOID`. A
withdrawal whose gift is held takes it; otherwise it waits under the key,
and at most one withdrawal waits per key (`err('gift already claimed')`
for another); a deposit under a waited-for key resolves that withdrawal
(PEER-EXP-2, PEER-EXP-4). When session X ends, the gifts it deposited are
dropped and the withdrawals waiting for them are broken with
`err('gifter session ended')` in the order they were received, in a turn;
withdrawals that were received on X and wait are dropped (PEER-END-1,
PEER-END-2). The table has no size limit.

Reason: the draft says deposit and withdrawal "can happen in any order",
the Exporter returns the gift "now if deposited, otherwise when it is
received" (records `captp-d05-handoff-exporter`,
`captp-d05-receiving-handoff-receive`), and gift ids are chosen by the
Gifter per Gifter-Exporter session (record `captp-d05-deposit-gift`), so
the Gifter's session and the id together name a gift; a Gifter cannot
overwrite, and another Gifter cannot reach, a gift of another session. One
gift and one waiting withdrawal per key make the outcome of every
interleaving a single fixed answer. A gift can be withdrawn only through
its Gifter's session, so once that session ends no deposit can satisfy a
waiting withdrawal, and breaking it tells the Receiver. The table grows
with what a remote Gifter deposits and a Receiver awaits: memory is
linear in the number of operations a peer sends, like its exports; a limit
would need a policy the draft does not give. Gift ids of up to 1024 bytes
follow decision `gift-id-length-range`.

## Alternatives

- **Key gifts by gift id alone**: two Gifters choosing the same id
  overwrite each other's gifts.
- **A later deposit replaces a held gift**: PEER-EXP-2 changes; a Gifter's
  repeated id silently changes what a pending give names.
- **A limit on held gifts per session** (a number of gifts, refused
  above it): PEER-EXP-2 gains a check and a text; a fixed number would
  bound memory against a hostile Gifter and fail a legitimate one beyond
  it.
- **Keep waiting withdrawals when the Gifter session ends**: they can never
  be satisfied and stay pending forever.
