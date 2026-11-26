---
id: match-endo-ocapn
kind: decision
status: decided
affects: [syrup, crypto, locators, messages]
sources: []
---
# Standing questions are answered by what OCapN in endojs/endo does; the drafts win a conflict

## Decision

Decided by the owner (2026-11-26). Order of authority for any choice in this
spec:

1. The owner's explicit rulings.
2. The Nov 2026 draft specifications (decision `follow-nov-2026-drafts`).
3. What `@endo/ocapn` in `endojs/endo` does (pinned at 04974c8), wherever the
   drafts are silent or ambiguous.
4. An agent's working choice, recorded as `convention` or `needs-owner`.

Where Endo and the drafts conflict, the drafts win. Where matching Endo is
unclear or would be a big change, the question goes to the owner instead of
being answered by this rule.

Each decision record carries an `## Endo` section with what Endo does, a
verdict and the change needed to match.

## Alternatives

- **Endo wins a conflict with the drafts**: wire compatibility with Endo today,
  at the cost of diverging from the drafts wherever Endo still speaks an older
  dialect. Rejected by the owner.
- **Drafts only, Endo not consulted**: the previous state; left 45 choices to
  agents' judgment.
