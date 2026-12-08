---
id: session-0004
kind: hole
about: [SES-HOOK-1, SES-HOOK-2, SES-HOOK-3, SES-BOOT-2, SES-HS-6, SES-API-8]
found-by: spec-author
class: clarification
status: open
evidence: [spec/holes/evidence/session/contract-summary-for-dependants.md]
---
# The Contract cites the hook rules by requirement ID, and a dependant's agents see only the Contract

The rules a unit built on this one relies on are stated only in the
Requirements: when each hook is called and what it may call (SES-HOOK-1 to
SES-HOOK-3), how `bootstrapMethods` is used (SES-BOOT-2), and what the engine
does about duplicate and crossed connections (SES-HS-6). The Contract's
re-entrancy bullet says hooks "may call only what SES-HOOK-3 lists". The
agents that generate a dependant see this node cut to its Contract, so they
cannot read those rules.

Found by the author of the `peer` node, who wrote that node so that it says
which calls it makes in each hook and can be implemented without them.

A summary for the Contract's prose is drafted in the evidence file. It was
not applied: the tool refuses to lock a change to the Contract section as a
clarification, and the unit had just been regenerated and locked.

Method gap: prose added to a Contract that only repeats what the
Requirements already state changes no behaviour, and the tool still asks for
a full regeneration.

## Resolution

Open. Add the drafted text at the node's next revision, which regenerates
the unit.
