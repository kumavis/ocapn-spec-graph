---
id: ts-captp-socket
kind: upstream
source: ocapn-test-suite:netlayers/base.py
section: class CapTPSocket(socket.socket):
lines: 67-98
sha256: db741fd909a371316b91679c70f01a4b46a47767c389ca3e2e609ef37746e61e
affects: [MSG-FRAME-1, MSG-FRAME-2, MSG-FRAME-4, TCP-SEND-1, TCP-RECV-1]
---
Test suite stream socket: each message is a netstring-framed Syrup record (no trailing comma), asserted to be a Record.
