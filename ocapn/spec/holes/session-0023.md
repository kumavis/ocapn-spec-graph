---
id: session-0023
kind: hole
about: [SES-VAL-2, SES-HOOK-2, SES-SET-2, SES-RSV-1]
found-by: adversary-code
class: code-fault
status: open
evidence: [spec/holes/evidence/session/adv-frozen-values.test.ts.txt]
---
# Two kinds of Value are handed out without being deeply frozen: one an import hook returned, and a handoff descriptor the application passed

The Contract's *Values* says: "Every Value it hands out (handler
arguments, settlement values and reasons, the Values passed to the hooks)
is deeply frozen except its `Uint8Array`s". The fourth generation's code
hands out two unfrozen:

- a Value the import hook returned is put in the descriptor's place
  (SES-HOOK-2) as returned, so a handler's arguments can hold an unfrozen
  list or record;
- a handoff descriptor inside a Value the application passed to `send`,
  `resolve` or `breakPromise` is kept by reference when the Value is
  copied, so a settlement value or a handler's arguments can hold the
  application's own unfrozen descriptor object.

The evidence file holds two checks that fail on the code as locked (run by
the reviewer and again by the coordinator, 2026-12-08). The unit's 257
checks do not catch it: they freeze-check received Values and Values with
no descriptors.

Who is affected: a handler or a settlement callback can change an object
the engine promised was immutable, and that object is shared with the
hook's or the application's own data. A remote peer cannot cause it.

## Resolution

Open. Ruling: a fault of the code against the Contract as written; the
node is right. To do: port the two checks as `adv-` tests and have the
code corrected under the unchanged node.
