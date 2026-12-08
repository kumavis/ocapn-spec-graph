---
id: session-0008
kind: hole
about: [SES-HS-6]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# Which two values does crossed-hellos resolution compare, and which connection is "the lower"?

CapTP Specification.md:561-567 (record `captp-op-start-session`): "This is
done by deterministically calculating the [Public Identifier] for its
outbound connection and the other side's inbound connection. These two keys
(in their syrup serialization) should be compared bytewise to each other.
The lower of the two has its connection aborted." The Implementation Guide
(Implementation Guide.md:99, record `ig-starting-sessions`): "calculating an
ID for each session, the ID is calculated based on the `session-pubkey` and
a hashing step ... she sorts the serialized IDs and aborts the lower of the
two sessions."

The passage names a Public Identifier, then "these two keys (in their
syrup serialization)", and the guide "an ID for each session". It does not
say whose key on each connection is meant ("the other side's inbound
connection" is, for the other side, this side's outbound one), and says
nothing about equal values. Readings:

1. The Public Identifier (SHA-256 twice of the serialized key) of the
   dialling side's key on each connection: this side's key on its outbound
   connection against the peer's key on the inbound one; the connection
   whose dialler has the lower identifier is aborted. Both sides compare
   the same two values and agree.
2. The Syrup serializations of those two public keys, compared bytewise.
   For some key pairs the order differs from reading 1, so a peer of
   reading 1 and a peer of reading 2 can each abort a different connection
   (no session survives) or neither (two sessions survive).
3. The two Session IDs, as the guide's "an ID for each session" suggests.
   Again a different order from readings 1 and 2.

Two peers that compare their own keys on both connections (each side's
outbound key against its own inbound key) compare different pairs and can
abort both connections. On equal values none of the readings says which
connection is aborted.

The pinned conformance suite takes reading 1: it chooses keys so that
`outbound.our_side_id` is above or below `inbound.their_side_id` and
expects the abort on the connection whose dialler has the lower Public
Identifier (tests/op_start_session.py:123-131, 145-146, 180-188, 202-203).

The project takes reading 1, with the inbound connection aborted on equal
identifiers: decision `session-handshake-checks` (SES-HS-6).

## Resolution

Settled locally by decision `session-handshake-checks` (decided): the
Public Identifiers of the dialling side of each connection are compared
with `comparePublicIds`, the lower one's connection is aborted with
`CROSSED_HELLOS`, and on equal identifiers the inbound session is aborted
(SES-HS-6). The upstream question is the draft's wording ("Public
Identifier" against "these two keys (in their syrup serialization)") and
the tie, for the owner to raise.
