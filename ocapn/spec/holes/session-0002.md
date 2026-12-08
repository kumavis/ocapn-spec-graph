---
id: session-0002
kind: hole
about: [SES-REL-1, SES-IMP-2, SES-IMP-3, SES-GC-2]
found-by: implementer
class: decision
status: open
evidence: []
---
# An import released by the application and then sent again by the peer comes back as a released Ref whose entry can never be collected

Reported independently by the implementer and by the check writer.

The application releases an import Ref while the import entry is still live,
for example because a notification is still owed on it. The peer then sends
the same position again in the arguments of a message. By SES-IMP-2 the
occurrence yields the entry's Ref, which is the released one, and by
SES-IMP-3 the entry is held again. The application cannot use that Ref (every
method throws `RELEASED`), and SES-REL-1 says releasing it again does
nothing. So the hold is never cleared: the engine never emits the
`op:gc-exports` for it, and the peer keeps the object alive for the rest of
the session.

The implementation follows the text. No check covers the case.

The choices: a released Ref that is received again becomes usable again
(one Ref per live entry, as SES-IMP-2 says, and `release` counts once more);
or the entry gets a new Ref when its old one was released (the old one stays
dead; reference identity per position holds only between releases).

## Resolution

Open. Not reachable through the conformance suite's tests. To be decided at
the node's next revision.
