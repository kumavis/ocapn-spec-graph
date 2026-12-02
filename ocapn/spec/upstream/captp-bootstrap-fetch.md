---
id: captp-bootstrap-fetch
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: fetch Method
lines: 424-440
sha256: 425140fdacead2bc3ac95285d583be2dc49898f57573404bfe4d72a1212b1d48
affects: [LOC-VAL-6, LOC-SYR-6]
---
`fetch` gets an object from the bootstrap object by a `swiss-number`, "which
is a Binary Data type" and should correspond to an object that exists in the
session; the result is that object, or an error if it does not exist or no
swiss number was provided. The example is
`<op:deliver <desc:export 0> ['fetch swiss-number] 3 <desc:import-object 5>>`,
the swiss number commented "Binary Data" and the answer position "positive
integer".
