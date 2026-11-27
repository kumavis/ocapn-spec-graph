---
id: frame-size-default
kind: decision
status: decided
affects: [MSG-OPT-1, MSG-FRAME-3, MSG-FRAME-7]
sources: [messages#D16, messages#Q6, divergences#49, divergences#60]
---
# Maximum frame size: default 16 MiB, cap 2^30

## Decision

`maxFrameBytes` defaults to 16 MiB (item 49's suggestion, equal to syrup's
`maxValueBytes` default) with a cap of 2^30 that keeps buffers allocatable by
Node and bounds the header to 11 bytes. Chosen by the PM (item 49) and the
messages author (D16); no upstream limit exists.

Triage: needs-owner — sets a frame-size default and cap a remote peer can hit, with no upstream limit.

## Alternatives

- **Another default**: the contract comment behind MSG-OPT-1 changes; vectors
  FR20, FR21 change. Not chosen: no interop data.
- **Another cap**: MSG-FRAME-3 (11-byte header bound) and MSG-FRAME-7 change.
  Not chosen.

## Endo

`@endo/syrup-frame` defaults to `maxMessageLength = 999_999_999`
(`packages/syrup-frame/reader.js:22`). The header cap is
`` `${maxMessageLength | 0}:`.length `` bytes, and the 10th digit throws "Too long
syrup length prefix" (`packages/syrup-frame/reader.js:25,58-63`), so headers have
at most 9 digits. Endo's TCP netlayer never overrides this
(`packages/ocapn/src/netlayers/tcp-test-only.js:119-121`, `{ name:
'tcp-testing-only' }`). The reader also allocates
`new Uint8Array(remainingDataLength)` from the declared length before the bytes
arrive (`packages/syrup-frame/reader.js:120`), which our MSG-FRAME-7 forbids. There
is no limit on send (`packages/ocapn/src/netlayers/tcp-test-only.js:93-98`). The
WebSocket netlayer sets no `maxPayload` (`packages/ocapn/src/netlayers/websocket.js:290-293`),
so the `ws` library's default applies (100 MiB in ws 8, not verified here).

Endo-verdict: differs-big
Endo-change: matching Endo means a `maxFrameBytes` default of 999,999,999 in the
contract comment behind MSG-OPT-1, a 10-byte header bound in MSG-FRAME-3, and FR20
and FR21 moved. Each is a one-number change, but one of them is in the Contract
section. Endo's up-front allocation should not be copied.

Ruling (2026-11-26, owner): raise the default frame limit to 256 MiB (268435456 bytes). The owner hit frame limits sending JS bundles as strings; a streaming transfer would be the better long-term answer. The messages node still says 16 MiB; see hole messages-0009. The Syrup size defaults (decode `maxValueBytes`, and the new encode output limit) are raised to the same value so one large message passes end to end.
