---
id: netlayer-tcp-0005
kind: hole
about: [TCP-CONST-1, TCP-LOC-1, TCP-LISTEN-1, TCP-DIAL-1, TCP-DIAL-4]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# The `tcp-testing-only` netlayer has no pinned specification; its location hints and their syntax exist only in the suite's code

The pinned Netlayers draft asks every netlayer to be specified: "A
netlayer should specify all the information required for new
implementations to exist and communicate with other implementations of
that same netlayer ... Other information that must be provided is the
information which should be encoded within an OCapN peer locator, this is:
Designator, Transport, Hints" (Netlayers.md:50-61, record
`netlayers-information`). It specifies only the Tor Onion netlayer
(Netlayers.md:71-101). Searched every pinned draft and the Implementation
Guide for "tcp", "testing-only", "testing_only", "port" and "host": the
only hit is "or even TCP" (Netlayers.md:52).

The pinned conformance suite (31f0b80) defines the transport in code: its
location is transport `tcp-testing-only`, designator
`uuid.uuid4().hex`, hints `{"port": str(listen_port), "host":
listen_address}` (netlayers/testing_only_tcp.py:49-57, record
`ts-testing-only-tcp`); it dials `(hints["host"], int(hints["port"]))`
ignoring the designator (line 66); its runner refuses a target locator
without a `port` hint and binds its own listener on the target's `host`
hint (test_runner.py:30-34); it listens and dials IPv4 sockets only (lines
40 and 65).

What two implementations can read differently, each with an input:

1. Port syntax. Python's `int` accepts `080`, `+80`, ` 80 `, `8_0` and
   non-ASCII digits, so the suite dials port 80 for each; another reader
   refuses them or reads `0x50` or `8e1` as 80.
2. Host. A name, an IPv4 literal, an IPv6 literal (which the suite cannot
   dial), or empty.
3. Other hints and the designator: ignored, or a reason to refuse. The
   designator is not authenticated by anything on this transport, so two
   locators differing only there reach the same listener.
4. Whether a location must carry both hints, and whether `port` 0 is
   valid.

The project dials only transport `tcp-testing-only` with a non-empty
`host` and a `port` of canonical decimal digits from 1 to 65535, ignores
other hints and the designator, and opens a new connection per dial
(decision `tcp-dial-hints`; TCP-CONST-1, TCP-DIAL-1, TCP-DIAL-4); its own
location is the embedder's designator with exactly the hints `host` (as
given, non-empty) and `port` (the bound port in decimal) (decision
`tcp-location-hints`; TCP-LOC-1, TCP-LISTEN-1).

## Resolution

Settled locally by decisions `tcp-dial-hints` and `tcp-location-hints`
(decided), following the suite's code where it is definite and refusing
what two readers would read differently. Whether `tcp-testing-only` should
have a written specification, and its hint syntax, is for the owner to
raise.
