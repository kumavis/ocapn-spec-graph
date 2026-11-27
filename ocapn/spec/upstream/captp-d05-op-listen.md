---
id: captp-d05-op-listen
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: op:listen
lines: 656-699
sha256: 9c1d700a9ec348f41f6fa63a358f810a9c74952ae6b5a115443c542e53c82709
affects: [ORD-LSN-1, ORD-LSN-2, ORD-RES-2]
---
<op:listen to-desc listen-desc>: notification when the promise is fulfilled, broken, or "eventually fulfilled with a promise on our peer / on a third peer"; one notification concludes it; MUST notify at once if resolved; should NOT notify on a promise on the same peer unless settled. Two fields at this commit. At d05fd19.
