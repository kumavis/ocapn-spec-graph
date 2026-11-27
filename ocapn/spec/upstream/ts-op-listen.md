---
id: ts-op-listen
kind: upstream
source: ocapn-test-suite:utils/captp_types.py
section: class OpListen(CapTPType):
lines: 413-441
sha256: 13555861f2964811354a69ffa49b7553467355b8d8a83493134c693965145bdb
affects: [MSG-DEC-3]
---
Test suite op:listen with a Boolean wants-partial instead of an Integer listen-mode (rejected shape).
