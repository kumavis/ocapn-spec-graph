---
id: captp-pr277-shortening-roles
kind: upstream
source: ocapn-pr277:draft-specifications/CapTP Specification.md
section: Promise Shortening
lines: 410-424
sha256: 719e0d6021eb44aa41f7173c117670e05035c0cf0d8eb2368690ce960b111637
affects: [ORD-FL-1, ORD-FL-4]
---
Promise shortening: "When a promise is fulfilled with a promise on another peer, a layer of indirection is removed"; roles Holder, Shortener, Terminator; "It is possible for the Holder and the Terminator to be the same peer"; "A Terminator may also play the role of Shortener for a yet-shorter promise". At ocapn/ocapn PR #277 head 054a400; absent at d05fd19.
