---
id: ordering-proof-restrictions
kind: decision
status: decided
affects: [ORD-E2E-1, ORD-OMIT-1]
sources: []
---
# A proof of ORD-E2E-1 for any number of vats and messages may carry two restrictions: the replacement rule with flush on every session, and references that travel only as resolution values

## Decision

A proof of ORD-E2E-1 over a general model (any finite set of vats and
objects, any number of messages, a free application) may be stated under
these two restrictions, and under no other without a new ruling:

1. **The replacement rule, with flush on every session.** The model sends
   `op:flush` on every session (decision `ordering-flush-gating`) and
   handles a second `op:flush` by the replacement rule (ORD-FL-5, decision
   `ordering-flush-concurrent-shortening`). The model keeps the other two
   rules as values of a constant (no flush; PR #277's concurrent rule), so
   that the failures without this restriction stay checkable.
2. **References travel only as resolution values.** A message carries no
   reference in its arguments; a reference reaches another vat only as the
   value an answer is resolved to. This is the limit ORD-OMIT-1 already
   states for the 12-workload model.

The owner signed both on 2026-12-16 ("Sign off both"), after reading them
with what is known without each.

Reason, and what is known without each.

- Without restriction 1 the guarantee is false. With no flush, order is lost
  from 3 messages on 2 vats; under PR #277's rule it is lost on the
  `pingpong3` shape (5 messages, 2 vats). Both failures are committed as
  model-checker runs with their traces in
  `research/ordering-proof/check/` (`g2m3.none`, `ho.none`, `pp3.none`,
  `pp3.pr277` and others; summaries in `check/traces/`), and in the
  `ordering` unit's own checks (ORD-SCN-1, ORD-SCN-2, ORD-SCN-27).
- Without restriction 2 no failure is known. The case is not modelled:
  a reference in an argument needs the same decoding and handoff rules per
  argument that a resolution value needs once. This restriction narrows what
  is claimed without evidence that the wider claim fails, so it stays listed
  as "no broader failure recorded" until a model with references in
  arguments is checked.

This record signs these two restrictions for the proof. It does not change
what the `ordering` unit checks, and it does not sign the other omissions of
ORD-OMIT-1 (decision `ordering-omitted-mechanisms`, a convention).

## Alternatives

- **Per-session flush in the general model** (a constant set of enabled
  ordered pairs of vats, as the alternative in `ordering-flush-gating`):
  the proof would state on which paths the guarantee holds in a mixed
  deployment. The invariant would have to speak of paths, not of the whole
  system, and every part of it gains a case.
- **References in message arguments**: removes restriction 2. The model
  gains argument descriptors and a handoff per argument; it is the next
  widening once the present proof stands.
