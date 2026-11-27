---
id: captp-pr277-shortening-holder
kind: upstream
source: ocapn-pr277:draft-specifications/CapTP Specification.md
section: Promise shortening from the Holder's perspective
lines: 450-462
sha256: eb3f3f5c32e4c2b8d5f257b4042b362e433908b92d3cb419e7f1c6cce325d597
affects: [ORD-FL-2, ORD-FL-3]
---
On op:flush the Holder creates a promise-resolver pair, fulfills the flush's target resolver with the new (local) promise, so no further pipelined messages go through the old promise to the Shortener, and sends the new resolver to confirm-desc; later messages queued on its promise are pipelined on the shorter reference once the Shortener fulfills the new resolver. At ocapn/ocapn PR #277 head 054a400.
