---
id: shared-0009
kind: hole
about: [syrup, locators, crypto, messages]
found-by: spec-author
class: decision
status: resolved
blocks: false
evidence: []
---
# Closed world: what a contract does not state is outside the contract

Today the README says "Anything a caller could depend on that is not stated is
a spec gap". So every unpinned reflective or incidental detail is an open
hole, and the nodes then list exclusions one by one ("getters", "Proxy",
"detached buffers"…), always incompletely. The proposed opposite rule:

> A behaviour that a node's Contract and Requirements do not state is outside
> the contract. Callers must not depend on it, and checks must not assert it.
> An adversary's two-readings finding counts only if a caller could
> reasonably depend on the behaviour, and then the owner chooses: pin it, or
> leave it outside.

The rule would close these holes, or turn each into a one-line declaration:
- shared-0001 (own enumerable error properties, `pending`);
- shared-0002 (overridden methods, fake typed arrays);
- shared-0003 (receivers, apart from the security-relevant `toJSON` pin);
- syrup-0007 (empty-array identity), crypto-0001 (reflective details),
  crypto-0003 (other inspect forms), locators-0003 (hint entry prototype) and
  messages-0002 (wrong JS kinds).

It would **not** close contradictions, code-faults, check-gaps, owner
questions, or holes where the text says something wrong.

## Resolution

The owner decides, and the answer is recorded as a decision node. If it is
accepted, rewrite the README sentence and each node's "Outside the contract"
list as "in particular: …", and add the trace-tool rule that a check whose
test name cites no requirement is flagged. Each closed hole is then resolved
by citing the decision. No vector is needed, because the check is that no
test asserts the closed behaviour.

Resolved (2026-11-26) by decision `closed-world-contracts`: this hole itself: the rule is adopted is outside the contract. Nothing is pinned; checks must not assert it. No vector is added, since there is no reading to tell apart.
