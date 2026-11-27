> **Agents writing or checking the `ordering` model must not read this directory.**

The spec reviser's scratch TLA+ prototype for the `op:flush` revision of the
`ordering` node, kept as evidence for hole `ordering-0025` (PR #277's
concurrent-shortening rule reorders messages across three chained shortenings).
`Ordering.variants.tla` holds the rule variants behind the table in that hole.
It is not the generated model and has not been reviewed.
