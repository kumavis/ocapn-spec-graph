---
id: captp-d05-handoff-receiver
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: Handoffs from the Receiver's perspective
lines: 370-386
sha256: 2b4d5b679dca06548b6901017d94180071560fe62450088ba4fee574fe93b8fa
affects: [ORD-RES-5, ORD-ABS-1, PEER-RCV-1, PEER-RCV-2, PEER-RCV-3, PEER-RCV-4]
---
On receiving a desc:handoff-give the Receiver constructs a local promise for the reference and MUST send a desc:handoff-receive to the Exporter bootstrap withdraw-gift; the promise of that send SHOULD resolve to the gift. At d05fd19.
