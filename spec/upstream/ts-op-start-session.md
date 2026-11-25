---
id: ts-op-start-session
kind: upstream
source: ocapn-test-suite:utils/captp_types.py
section: class OpStartSession(CapTPType):
lines: 346-412
sha256: 42659f4a4d76aea2cf7b164b65aa6694fc050d10f9a70267fb1575df46fd7b25
affects: [MSG-DEC-3, MSG-SIG-1]
---
Test suite 4-field op:start-session (no crypto-version); signs `<my-location LOCATOR>`.
