---
id: captp-pr277-shortening-shortener
kind: upstream
source: ocapn-pr277:draft-specifications/CapTP Specification.md
section: Promise shortening from the Shortener's perspective
lines: 427-448
sha256: c37220f390838df6e9a08cd5f6db1ab4aaaa3836a574afd8291f8c98eea3ae0d
affects: [ORD-FL-1, ORD-FL-4, ORD-FL-5]
---
The Shortener sends op:flush "targeting the listener's resolver" when its promise "has been fulfilled with a promise on another peer (which could be the Holder)"; keeps forwarding the Holder's pipelined messages while waiting; then fulfills the new resolver with the shorter promise (a handoff unless Holder = Terminator). Concurrent rule (7db1e2f): the first Shortener "MUST continue to forward any messages from the Holder to the second Shortener" until the flush response, then "MUST pass the reference to the second Shortener, even if it has access to an even shorter promise", and "MUST still prevent any other messages from being sent through to the second Shortener". At ocapn/ocapn PR #277 head 054a400.
