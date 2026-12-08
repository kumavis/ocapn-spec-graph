---
id: peer-exporter-checks
kind: decision
status: decided
affects: [PEER-EXP-1, PEER-EXP-3, PEER-EXP-5]
sources: [upstream:captp-d05-handoff-exporter, upstream:captp-d05-handoff-receive, upstream:captp-d05-receiving-handoff-receive, upstream:captp-d05-withdraw-gift, upstream:captp-desc-sig-envelope]
---
# The Exporter checks a withdrawal in ten fixed steps, refuses it by a broken answer without aborting the session, and marks a handoff count used only when every check passes

## Decision

On session X, `withdraw-gift` is refused, its answer broken with `err` of a
fixed text, at the first failing check of: the arguments are one enveloped
`desc:handoff-receive`; its `receivingSession` is X's Session ID; its
`receivingSide` is the Public Identifier of X's peer key; the receive's
signature verifies under the give's `receiverKey`; a session G of
this peer, established now or ended with its gifts still held (decision
`peer-gift-table`), has the give's `session` as Session ID; the give's `gifterSide` is the
Public Identifier of G's peer key; the give's signature verifies under G's
peer key; the `handoffCount` is not among those used on X; no withdrawal
already waits for the same gift; and, when G has ended, the gift is held
(`'gifter session ended'` otherwise) (PEER-EXP-3). The `exporterLocation` is
not checked. A refusal changes nothing; a count is used only by a
withdrawal that passes every check (PEER-EXP-5). Other bootstrap methods
than `fetch`, `deposit-gift` and `withdraw-gift` are refused with
`err('unknown bootstrap method')` (PEER-EXP-1).

Reason: the draft requires the Exporter to find both sessions by their
Session IDs, verify the give's signature with "the Gifter's key from the
Gifter-Exporter session", verify the receive's signature with the give's
`receiver-key`, and reject a `handoff-count` "used before in this session"
(record `captp-d05-handoff-receive`); on failure "the promise MUST be
broken and the handoff aborted" (record
`captp-d05-receiving-handoff-receive`). The session and side checks make a
receive valid only on the session it names, so a receive captured from one
session cannot be replayed on another; the `gifterSide` check makes the
give name the session its signature is checked with. Breaking the answer,
not aborting the session, follows "the handoff aborted": the Receiver's
other references stay. Using a count only on success keeps an attacker
from burning counts with invalid receives, and a replay of a successful
receive is refused by its count. The fixed order makes the reported text
the same in every implementation; peers observe it.

## Alternatives

- **Abort the session on an invalid signature** (the sig-envelope section:
  "the operation should be aborted", record `captp-desc-sig-envelope`):
  PEER-EXP-3 changes for the two signature checks; one bad certificate ends
  every reference of the Exporter-Receiver session, where the conformance
  suite's test of an invalid receive signature
  (`tests/third_party_handoffs.py`) expects a `break` on the withdrawal's
  resolver.
- **Use the count as soon as the receive's signature verifies**:
  PEER-EXP-5 changes; a receive refused later (unknown gifter session) can
  never be retried with the same count.
- **Skip the `receivingSession`, `receivingSide` or `gifterSide` checks**
  (the draft lists them only as how the sessions are found): PEER-EXP-3
  loses them, and a receive signed for one session is accepted on another.
