// The peer unit: exactly the contract's names.
export type { Link, Connection, PeerOptions, Peer } from './types.ts';
export { createPeer } from './peer.ts';

// req-none: PEER-DIAL-6 — a request is taken off its dial when it runs and is never kept again; what it sent fails as the session engine fails an ended session's questions.
// req-none: PEER-DIAL-7 — a property of PEER-CONN-2, PEER-DIAL-2, PEER-DIAL-3 and PEER-DIAL-5 together with the engine's handshake; no code of its own.
// req-none: PEER-TURN-1 — every turn goes to options.enqueue as it is created; the order in which the embedder runs them is the embedder's.
// req-none: PEER-DET-1 — the unit reads no clock and no randomness but options.random, and iterates only tables whose order comes from the calls made into it.
// req-none: PEER-NQ-1 — a bound met by keyed tables (Map by hex bytes or peer key); no code of its own.
// req-none: PEER-NQ-2 — names the scaling tests the checks hold; no code of its own.
// req-none: PEER-ORD-1 — a property of the sessions this unit opens with flush (PEER-CONN-6) and of the order of its requests and deposits; no code of its own.
// req-none: PEER-ORD-2 — says what is not promised without flushing; no code of its own.
