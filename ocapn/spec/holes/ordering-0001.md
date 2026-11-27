---
id: ordering-0001
kind: hole
about: [ORD-E2E-1]
found-by: spec-author
class: upstream-gap
status: open
evidence: []
---
# The pinned draft states no end-to-end ordering guarantee

The pinned draft (d05fd19) has no statement of the order in which messages
sent on one reference reach the object it eventually designates, and no rule
about forwarding pipelined messages relative to resolving a promise or
sending a handoff. What it has:

- CapTP:59-61: a session runs over "a reliable, in-order OCapN Netlayer
  channel"; Netlayers:32 says only that messages "should be received in the
  order in which they were sent";
- CapTP:158-161 and 636-637: messages sent to a promise are relayed to, and
  "MUST be delivered to", the object when the promise resolves; nothing about
  their order relative to messages sent later by another path;
- IG:374-376 (non-normative): messages "arriving in a strange order" after a
  change to when `op:listen` is sent.

The group's intent is end-to-end reference FIFO (research note `op-flush.md`
§1.2: ocapn#40, the meeting of 2026-05-06; open PR #281 would add it); the
owner has asked for it to be checked.

## Resolution

Proposed: the owner rules on decision `e2e-reference-fifo` (needs-owner),
which fixes the wording checked as ORD-E2E-1. No vector is needed to tell
readings apart: the draft gives no reading to compare with.
