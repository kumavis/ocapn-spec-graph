// The peer unit: one vat's sessions with other peers, sturdyrefs and third-party handoffs.
export type { Link, Connection, PeerOptions, Peer } from './types.ts';
export { createPeer } from './peer.ts';

// req-none: PEER-DIAL-6 — a request is taken off its dial when it runs and is never kept elsewhere, so nothing can run it again; the session engine fails the questions of an ended session
// req-none: PEER-DET-1 — no clock, no randomness but options.random, no iteration over caller-keyed tables whose order is not specified
// req-none: PEER-NQ-1 — every table is a Map keyed by byte strings or locator keys; dropping on a session's end replaces maps instead of walking them
// req-none: PEER-NQ-2 — names the scaling tests the checks hold
// req-none: PEER-ORD-1 — follows from the session engine with flush: true (PEER-CONN-6) and turns run in order; requests resolve their promise at once with the question
// req-none: PEER-ORD-2 — states what is not promised without flushing
