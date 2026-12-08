---
id: peer-session-key-pairs
kind: decision
status: convention
affects: [PEER-KEY-1, PEER-KEY-2, PEER-GIVE-1]
sources: [upstream:captp-op-start-session, upstream:ig-starting-sessions]
---
# Every session gets a fresh key pair drawn from the injected random source just before it is opened, and every gift id is a 32-byte draw from the same source

## Decision

Each session the peer opens, inbound or dialled, gets
`generateKeyPair(options.random)`, drawn immediately before `openSession`,
used for that session only and kept after it ends (PEER-KEY-1). Gift ids
are `generateGiftId(options.random)`, one per export-hook call
(PEER-GIVE-1). The peer calls `options.random` nowhere else, so the order
of draws is the order of those events (PEER-KEY-2). `options.random` is
required; the peer never reaches the system CSPRNG itself.

Reason: the pinned draft says that for a new session "a EdDSA key pair
should be generated" (record `captp-op-start-session`), and the
Implementation Guide that the key pair is fresh for the session and "MUST
NOT be reused" (record `ig-starting-sessions`); the draft asks for gift ids
of 32 random bytes. DET-2 requires randomness to be injected; with one
source and a fixed order of draws, vectors reproduce keys, gift ids and
signatures byte for byte. Production glue passes the crypto contract's
`systemRandom`.

## Alternatives

- **One long-lived key pair for every session**: PEER-KEY-1 changes; the
  draft's "should be generated" and the guide's "MUST NOT be reused" are
  not followed, and two sessions of this peer can be linked by their key.
- **A default to `systemRandom` when `random` is omitted**: the Contract's
  option becomes optional; tests that forget it lose reproducibility.
