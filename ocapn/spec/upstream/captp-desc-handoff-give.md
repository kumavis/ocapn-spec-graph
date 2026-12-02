---
id: captp-desc-handoff-give
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: desc:handoff-give
lines: 953-997
sha256: c245e20c80ccd7f18e9d5926812791b09f3eeab017b5bdffcb69ebf1331361b6
affects: [MSG-REC-1, MSG-DEC-2, MSG-SIG-4, CRYPTO-GIFT-1]
---
The Gifter creates
`<desc:handoff-give receiver-key exporter-location session gifter-side gift-id>`,
signs it, wraps it in a `desc:sig-envelope`, and puts that in the message in
place of the Reference being gifted. The fields are the Receiver's Public Key
in the Gifter-Receiver session, the Exporter's OCapN Locator, the
Gifter-Exporter Session ID (ByteArray), the Gifter's Public Identifier in
that session (ByteArray), and the gift ID, which "should be a randomly
generated 32 byte bytearray". It "MUST always be encapsulated in a
`desc:sig-envelope` with a valid signature", made with the Gifter's key from
the Gifter-Exporter session. The Receiver can verify only `receiver-key`,
which should match its Public Key from the Gifter-Receiver session; the
Exporter validates the record as the `desc:handoff-receive` section says.
