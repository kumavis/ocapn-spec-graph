---
id: ts-netstring
kind: upstream
source: ocapn-test-suite:utils/netstrings.py
section: class Netstring(bytes):
lines: 20-43
sha256: eae61000dc1912ec0c1aed9ea6360c0766e0a93c3bc0dc51531783598cd80c1f
affects: [MSG-FRAME-1, MSG-FRAME-2, MSG-FRAME-3, TCP-SEND-1, TCP-RECV-1]
---
Test suite frame reader/writer: ASCII decimal length, `:`, payload.
