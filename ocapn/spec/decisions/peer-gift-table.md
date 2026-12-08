---
id: peer-gift-table
kind: decision
status: decided
affects: [PEER-EXP-2, PEER-EXP-3, PEER-EXP-4, PEER-END-1, PEER-END-2, PEER-CLOSE-1]
sources: [upstream:captp-d05-handoff-exporter, upstream:captp-d05-deposit-gift, upstream:captp-d05-receiving-handoff-receive]
---
# Gifts are held per gifter session and gift id, one deposit and one waiting withdrawal per key, and a deposited gift stays after its gifter session ends

## Decision

A deposit on session X is checked (exactly a gift id of at most 1024 bytes
and a Ref, else `err('bad deposit-gift arguments')`) and keyed by (X, gift
id). A key holds at most one gift: a second deposit under a held key is
refused with `err('gift id in use')`. A deposit answers `VOID`. A
withdrawal whose gift is held takes it; otherwise it waits under the key,
and at most one withdrawal waits per key (`err('gift already claimed')`
for another); a deposit under a waited-for key resolves that withdrawal
(PEER-EXP-2, PEER-EXP-4).

When session X ends, the gifts deposited on it stay, with X's Session ID
and the peer key of X, so that a withdrawal of a held gift that arrives
later is checked and answered as if X were still established: the Gifter
may end its session once the gift is deposited. A withdrawal for a gift of
ended X that is not held is refused with `err('gifter session ended')`,
since no deposit can come. What is kept of X goes when its last gift is
withdrawn; after that a withdrawal naming X is refused with `err('unknown
gifter session')`. The withdrawals that wait under X for a gift
not yet deposited are broken with `err('gifter session ended')`, in the
order they were received, in a turn, since no deposit can now come.
Withdrawals that were received on X and wait are dropped (PEER-END-1,
PEER-END-2). A gift is held until it is withdrawn or the peer is closed.
The table has no size limit.

Reason: the draft says deposit and withdrawal "can happen in any order",
the Exporter returns the gift "now if deposited, otherwise when it is
received" (records `captp-d05-handoff-exporter`,
`captp-d05-receiving-handoff-receive`), and gift ids are chosen by the
Gifter, and the guide keeps "a per-session gifting table" (IG:416-418), so
the Gifter's session and the id together name a gift; a Gifter cannot
overwrite, and another Gifter cannot reach, a gift of another session. One
gift and one waiting withdrawal per key make the outcome of every
interleaving a single fixed answer. The CapTP draft does not say what becomes of a gift when its Gifter's
session ends. The pinned Implementation Guide, which is not normative, says
the opposite of this rule: "If the gifter has aborted the session with the
exporter after initiating the handoff, the handoff cannot succeed as the
exporter should not have the gift table, nor the relevent handoff keys"
(IG:496). This unit departs from the guide there (hole `peer-0003`). A
handoff exists so that the
Receiver can reach the object without the Gifter, and the certificate the
Receiver holds is checked with the Gifter's key of that session, which the
Exporter still has; so a deposited gift does not need the session. A
withdrawal that waits for a gift never deposited can only be answered
through that session, so its end breaks it and tells the Receiver. The
table grows with what a remote Gifter deposits and no Receiver withdraws:
memory is linear in the number of operations peers send, and a gift of an
ended session that is never withdrawn is held until the peer is closed; a
limit or an expiry would need a policy the draft does not give. Gift ids of
up to 1024 bytes follow decision `gift-id-length-range`.

## Alternatives

- **Drop the gifts of a session when it ends, and break the withdrawals
  waiting for them** (the earlier rule): a Gifter must keep its session to
  the Exporter open until the Receiver has withdrawn, which it cannot
  observe.
- **Key gifts by gift id alone**: two Gifters choosing the same id
  overwrite each other's gifts.
- **A later deposit replaces a held gift**: PEER-EXP-2 changes; a Gifter's
  repeated id silently changes what a pending give names.
- **A limit on held gifts per session, or a time after which a gift of an
  ended session is dropped**: bounds memory against a hostile Gifter and
  fails a legitimate one beyond it; a time needs a clock the unit does not
  have (DET-1).
- **Keep waiting withdrawals when the Gifter session ends**: they can never
  be satisfied and stay pending for ever.
