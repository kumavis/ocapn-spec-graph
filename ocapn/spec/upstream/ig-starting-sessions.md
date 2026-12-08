---
id: ig-starting-sessions
kind: upstream
source: ocapn:implementation-guide/Implementation Guide.md
section: Starting and terminating sessions
lines: 52-113
sha256: 09a9bd57c561354ab0891625d591c34602b80666c93b6cef9b28e09af5e7b122
affects: [MSG-SIG-1, MSG-SIG-2, MSG-SIG-3, MSG-CONST-1, LOC-SYR-4, SES-HS-6]
---
Non-normative walk-through. CapTP keeps a single active session between two
peers. Each side sends
`<op:start-session captp-version session-pubkey acceptable-location acceptable-location-sig>`;
the key pair is fresh for the session and "MUST NOT be reused" in a new one;
the location signature is made over the `acceptable-location` "wrapped
within a `my-location` record" and verified the same way. The example is
`<op:start-session "1.0" (public-key (ecc (curve Ed25519) (flags eddsa) (q ...) (s ...))) (ocapn-peer "..." 'onion #f) (sig-val (eddsa (r ...) (s ...)))>`.
For crossed hellos each side computes an ID per session from the
`session-pubkey`, "sorts the serialized IDs and aborts the lower of the two
sessions" with `<op:abort reason>`, whose text is left to the implementation
(example `"Crossed hellos mitigated"`).
