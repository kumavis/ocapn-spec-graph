---
id: captp-d05-descriptors
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: Descriptors
lines: 870-926
sha256: 5d479b9e36e17938513e7c81a1ba735502b7d019563d3a1bc667adcf084f716a
affects: [ORD-REF-2, ORD-REF-3, ORD-RECV-1, SES-IMP-2, SES-EXP-2]
---
Descriptors are written from the receiver side: desc:import-object and desc:import-promise (positions unique per session, 0 is bootstrap), desc:export (the position from the import), desc:answer (the answer-pos of an op:deliver). At d05fd19.
