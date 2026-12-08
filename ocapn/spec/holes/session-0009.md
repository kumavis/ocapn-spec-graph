---
id: session-0009
kind: hole
about: [SES-HS-2]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# Is an `op:start-session` refused when its key is this side's own, or when its location is not the peer that was dialled?

The checks the pinned draft gives the receiver of `op:start-session` are
CapTP Specification.md:531-544 (record `captp-op-start-session`): a second
`op:start-session` aborts; "The `captp-version` MUST be equal to `1.0`";
"The `acceptable-location-sig` MUST be valid that the `session-pubkey`
provided a valid signature of `acceptable-location`"; the existing-session
and crossed-hellos checks. The location is described only as "a OCapN
Locator which represents the location where the session is accessable"
(CapTP Specification.md:521-522). The Implementation Guide defers the
question (Implementation Guide.md:90, record `ig-starting-sessions`): "In
the future when location verification is implemented and agreed upon, a
description of this step will be explained here." Searched CapTP, Netlayers
and the guide for "same key", "own key", "reflect", "dialed", "dialled" and
"verification": no other passage.

Two inputs the draft does not decide:

1. A peer that echoes this side's own `op:start-session` back presents a
   valid signature over this side's location without holding the private
   key. Under the draft's checks the session is established (and its
   Session ID is computed from one key twice); a stricter reader sends
   `op:abort`.
2. On a connection this side dialled to locator L, the peer's
   `acceptable-location` names a different peer (another designator or
   transport). Under the draft's checks the session is established, with
   a peer other than the one dialled; a stricter reader sends `op:abort`.
   On a netlayer whose designator is the peer's key, only the second
   reading refuses an impostor answering at the dialled address.

The pinned conformance suite sends a fresh key and its own netlayer's
location on every connection it dials (utils/captp.py:47-65), so it tells
neither reading apart.

The project refuses both: decision `session-handshake-checks` (SES-HS-2:
`SAME_KEY`, then `WRONG_PEER` when the embedder gave the dialled locator,
hints ignored).

## Resolution

Settled locally by decision `session-handshake-checks` (decided): after
the signature check, a `session-pubkey` equal to this side's own is
`SAME_KEY` and, on a dialled connection, a location that is not the same
peer as the dialled locator is `WRONG_PEER`; each aborts the session
(SES-HS-2). Both go beyond the draft, which a peer observes as an
`op:abort`. The upstream question, whether location verification and the
reflected-key check belong in `op:start-session`, is for the owner to
raise.
