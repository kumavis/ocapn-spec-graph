---
id: transport-charset
kind: decision
status: decided
affects: [LOC-VAL-1, LOC-URIP-7, LOC-URIF-2, LOC-URIF-4, LOC-ID-2, LOC-LIM-1]
sources: [upstream:locators-peer-syrup, upstream:netlayers-onion, upstream:ts-testing-only-tcp]
---
# A transport is any well-formed string without `.` of at most 64 UTF-8 bytes, compared case-sensitively and percent-encoded in URIs

## Decision

A transport is valid iff it is well-formed, contains no `.` (U+002E) and has
a UTF-8 length of at most 64 bytes; otherwise the failure is
`BAD_TRANSPORT` (LOC-VAL-1). The empty string is valid, and every other code
point is allowed, including upper-case letters, space, `/`, `%`, `+` and
U+0000; case is significant and nothing is folded or trimmed (vectors C1 to
C7, C41 to C44). In-band the transport is a symbol whose name is checked by
the same rule (LOC-SYR-4 step 4; F18, F46, F47). `formatUri` writes it as `PE`
of its UTF-8 bytes (LOC-URIF-2), and `parseUri` percent-decodes the text after
the authority's last raw `.`, with a raw `+` standing for itself, UTF-8-decodes
it and validates it, so a `%2E` there decodes to `.` and is `BAD_TRANSPORT`
(LOC-URIP-7; N23, N24, M66, M79, M80). `peerKey` encodes it the same way
(LOC-ID-2; K16, K17), and `'tcp'` and `'TCP'` are different peers (K14). With
every byte percent-encoded, a 64-byte transport takes 192 characters, which
enters the longest URI length of 109154 (LOC-URIF-4, LOC-LIM-1). Examples:
`ocapn://d.TCP` (U37), `ocapn://d.tcp%2Btls` (U38), `ocapn://d.t%C3%A9` (U39),
`ocapn://d.` for the empty transport (U33, U41), `ocapn://x.a%2Fb%3Fc%23d`
(U43).

Reason: the pinned Locators.md gives the transport as "symbol (cannot
contain ".")" (upstream `locators-peer-syrup`) and no other rule, so every
symbol it allows is accepted in-band, and the netlayers it names fit (`onion`,
upstream `netlayers-onion`; `tcp-testing-only`, upstream
`ts-testing-only-tcp`). Percent-encoding lets any such name sit in the URI
authority and round-trip (LOC-RT-3): an encoded transport never contains a
raw `.`, so the authority's last raw `.` is still the separator, even for the
empty transport. Syrup symbols are compared by exact name, so a transport
compared without case folding names the netlayer the symbol names. Endo at
04974c8 (read from source, not run) accepts any symbol as a transport,
including one containing `.`, and uses it as an exact, case-sensitive key;
its own transports `tcp-testing-only` and `websocket` are accepted here, and
a transport containing `.` from an Endo peer is `BAD_TRANSPORT` here.

## Alternatives

- **Only `[a-z0-9_-]{1,64}`, written raw in URIs**: LOC-VAL-1, LOC-URIP-7,
  LOC-URIF-2 and LOC-ID-2 change, and the longest URI shrinks by 128
  characters to 109026 (LOC-URIF-4, LOC-LIM-1, L17); C3, C5, C6, C7, C41,
  U33, U37 to U39, U41, U43, U46 and N24 give `BAD_TRANSPORT`. It lost
  because it rejects symbols the drafts allow, so an in-band locator naming
  one would fail, and some transports could not be written in a URI.
- **Fold upper case to lower case**: LOC-VAL-1, LOC-URIP-7 and LOC-ID-1
  change; C5 and U37 give `'tcp'`, and K14 becomes `true`. It lost because two
  symbols that differ in case name different netlayers in-band, and folding
  would merge them.
