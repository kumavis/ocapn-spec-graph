---
id: captp-desc-handoff-receive
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: desc:handoff-receive
lines: 999-1080
sha256: 3d91ef364241eabc2a4fbbfe490334810f1a5525c16ba1b43d746b68a9ba201b
affects: [MSG-REC-1, MSG-DEC-2, MSG-SIG-4, MSG-SIG-5]
---
The Receiver creates
`<desc:handoff-receive receiving-session receiving-side handoff-count signed-give>`
for the Exporter: the Exporter-Receiver Session ID, the Receiver's Public ID
in that session, a non-negative `handoff-count` "which MUST not have been
used in the Exporter-Receiver session", and the Gifter's enveloped
`desc:handoff-give`. It "MUST always be encapsulated in a
`desc:sig-envelope`", signed with the Receiver's key "from the
Gifter-Receiver session (NOT the Exporter-Receiver session)". The Exporter
finds the two sessions by their Session IDs, MUST verify the give's
signature (the Gifter's Gifter-Exporter key), checks the receive's envelope
against the give's `receiver-key` and MUST abort the handoff if it is
invalid, and should abort it if the `handoff-count` was used before in the
session, which "protects against replay attacks".
