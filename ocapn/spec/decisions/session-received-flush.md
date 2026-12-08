---
id: session-received-flush
kind: decision
status: needs-owner
affects: [SES-ERR-4]
sources: [upstream:captp-pr277-op-flush]
---
# A received `op:flush` aborts the session with `UNSUPPORTED_FLUSH`

## Decision

The session engine never sends `op:flush` and, in state `'established'`,
answers a received one by aborting the session with the reason
`UNSUPPORTED_FLUSH` (SES-ERR-4, vector X9). Promise shortening is done as
the pinned draft does it, with no flush (SES-NOT-1, SES-RTE-1).

Reason: handling `op:flush` as decision `ordering-flush-gating` requires (a
Holder's turn that creates a new promise and resolver and confirms, ORD-FL-3
and ORD-FL-4) belongs to another unit, which also implements sending it;
this unit follows the pinned draft, which has no `op:flush`, as the
ordering model does with `Flush = FALSE` (decision
`ordering-pinned-draft-no-flush`). The peers this unit is built to talk to
(the conformance suite, and Endo and Goblins at the pins recorded in
`target-pre-september-drafts`) never send PR #277's `op:flush`, so none of
them observes the choice. A peer that does send one would wait for ever for
a confirmation that never comes if it were ignored; an abort tells it at
once. This departs from `ordering-flush-gating` ("A vat handles every
`op:flush` it receives").

## Alternatives

- **Handle it as ORD-FL-3 says**: SES-ERR-4 is replaced by requirements for
  the Holder's flush turn, and X9 emits a confirmation instead of an abort;
  the flush unit's work moves into this node.
- **Ignore it**: X9 emits nothing; the sending peer's flush never completes
  and the messages it holds back are never sent.
