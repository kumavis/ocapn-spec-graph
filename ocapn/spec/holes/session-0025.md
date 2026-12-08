---
id: session-0025
kind: hole
about: [SES-API-7, SES-REL-1, SES-REL-2]
found-by: adversary-code
class: clarification
status: open
evidence: []
---
# Does `send` to a released question throw `RELEASED`?

SES-API-7 throws "`RELEASED` for a Ref marked released by the application,
SES-REL-1". SES-REL-1 is about import Refs; SES-REL-2 also "marks it
released" for a question. For `q = send(imp, [], { answer: true });
release(q); send(q, [])`:

- released questions count: the call throws `RELEASED` (the code does
  this);
- only import Refs count: the call returns and the message, if it asked
  for an answer, is broken with `err('released reference')`.

No vector row tells them apart.

## Resolution

Open. For the node's next revision: name SES-REL-2 in SES-API-7, as the
code reads it.
