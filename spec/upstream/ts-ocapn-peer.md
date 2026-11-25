---
id: ts-ocapn-peer
kind: upstream
source: ocapn-test-suite:utils/ocapn_uris.py
section: class OCapNPeer(OCapNURI):
lines: 29-65
sha256: 838b856483fb9803b2d925086b9bded05e9f482b6197c0db4d19d09d6a1c1d9a
affects: [LOC-SYR-1, LOC-URIP-6, LOC-URIP-13]
---
Test suite peer locator: field order transport/designator/hints, URI split with rsplit("."), query via parse_qsl (+ is space).
