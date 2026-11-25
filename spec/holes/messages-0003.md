---
id: messages-0003
kind: hole
about: [messages]
found-by: checker
class: clarification
status: open
blocks: false
evidence: []
---
# The SV vectors sit under the SG heading

The SV rows (`verifyStartSession` / `verifyEnvelope` → boolean, SV1–SV12) are
under the "### SG — signatures" heading, so a test that consumes vectors by
table heading cannot tell the two tables apart. Found by the generation-1
checker.

## Resolution

Give the SV rows their own heading, "### SV — signature verification", with
its own column header. Add a check, in the tool or in the checks, that every
vector ID prefix appears under exactly one heading.
