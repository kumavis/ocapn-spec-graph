---
id: designator-any-nonempty-string
kind: decision
status: decided
affects: [LOC-VAL-2, LOC-URIP-10, LOC-URIF-2, LOC-ID-1]
sources: [upstream:locators-peer-syrup, upstream:netlayers-information, upstream:locators-peer-locator]
---
# A designator is any well-formed string of 0 to 1024 UTF-8 bytes, compared case-sensitively and percent-encoded in URIs

## Decision

A designator is valid iff it is well-formed and its UTF-8 length is at most
1024 bytes; otherwise the failure is `BAD_DESIGNATOR` (LOC-VAL-2). The empty
string is valid, and every code point is allowed in any position, including
`.`, `/`, `%`, space, U+0000 and U+FEFF (vectors C8, C9, U4 to U7, U9 to U16,
U32). The rule applies at every entry point: in-band (LOC-SYR-4 step 5), in
typed arguments and in URIs. `formatUri` writes the designator as `PE` of its
UTF-8 bytes (LOC-URIF-2). `parseUri` takes the authority's text before its
last raw `.`, percent-decodes it with a raw `+` standing for itself,
UTF-8-decodes it and validates it by LOC-VAL-2 (LOC-URIP-10), so `%2E` is a
`.` inside the designator and never the separator (N6, N7). `samePeer`
compares designators with `===`: no case folding and no Unicode
normalisation (LOC-ID-1; K4, K6). The empty designator formats as
`ocapn://.tcp` (U32).

Reason: the pinned drafts leave the designator's content to the netlayer.
Locators.md (upstream `locators-peer-locator`): "Usually representing the
key, however can be any value determined by the netlayer"; its Syrup form
types it only as "string" (upstream `locators-peer-syrup`); Netlayers.md
(upstream `netlayers-information`): "the designator and transport alone MUST
be enough to differenciate between two locations". So this unit rejects
nothing a netlayer can express as a String, apart from ill-formed text
(decision `strict-unicode-text`) and the 1024-byte limit (decision
`locator-limits`); each netlayer checks its own format. The empty designator
is a String the drafts do not exclude: a peer sending `0"` gets a locator,
and it round-trips through both forms (LOC-RT-1, LOC-RT-3). Comparing without
case folding keeps two designators that differ only in case distinct, as
libp2p's base58 keys must be (U8); RFC 3986 makes a reg-name host
case-insensitive, so a generic URI library would treat `ocapn://D.tcp` and
`ocapn://d.tcp` as one host where this unit names two peers (K4).
Percent-encoding lets every designator, including one holding `.`, `/`, `?`,
`#` or non-ASCII text, sit in the authority and round-trip. An Endo peer at
04974c8 (read from source, not run) accepts any Syrup String as a designator
in-band and compares designators exactly, so every designator this unit sends
is accepted there; a designator longer than 1024 UTF-8 bytes from that peer
is `BAD_DESIGNATOR` here.

## Alternatives

- **RFC 3986 reg-name rules (restricted characters, compared
  case-insensitively)**: LOC-VAL-2, LOC-URIP-10 and LOC-ID-1 change, and K4
  becomes `true`. It lost
  because two libp2p peers whose keys differ only in case would be one peer,
  and designators a netlayer may define could not be written.
- **Reject the empty designator**: LOC-VAL-2 rejects `''` with
  `BAD_DESIGNATOR`; C8, U32, U41, K15 and K18 fail. It lost because the drafts
  admit the empty String, so a peer's in-band `0"` designator would be
  rejected although the value round-trips through both forms without the
  rule.
