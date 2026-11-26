---
id: messages-0004
kind: hole
about: [MSG-REC-1, MSG-REC-2, MSG-DEC-3]
found-by: spec-author
class: decision
status: open
blocks: false
evidence: []
---
# Should there be an ocapn-test-suite compatibility profile?

This is Q1 of the messages node (an owner decision, starred). Under decision
D1, an implementation of this node fails every `ocapn-test-suite` test at the
handshake (item 13), because the suite sends forms that D1 rejects. A compat
profile would accept them.

The vectors that tell the two behaviours apart are MF46, MF47, MF56, MF79,
MF85, MF92 and MF133. Each is a rejection today, and each would be accepted
under the profile.

## Resolution

The owner decides, and the answer is recorded as a decision node that affects
MSG-REC-1, MSG-REC-2 and MSG-DEC-3. If a profile is added, it becomes an
option or a separate entry point, and the MF rows gain a second expected
column for it.

## Endo

See decisions/no-test-suite-profile (and no-legacy-shape-decoding): Endo speaks only the test-suite dialect, verdict conflicts-with-drafts.
