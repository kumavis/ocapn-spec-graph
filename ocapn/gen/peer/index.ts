// The peer unit: exactly the Contract of spec/nodes/peer.md.
export type { Link, Connection, PeerOptions, Peer } from './types.ts';
export { createPeer } from './peer.ts';

// req-none: PEER-DIAL-6 — a request runs once (each Request is run or failed exactly once by its dial or at once); the session engine fails the questions of an ended session
// req-none: PEER-DET-1 — the unit reads no clock and no randomness besides options.random, and iterates only its own tables in insertion order
// req-none: PEER-NQ-2 — states what the unit's scaling checks cover; the implementation's cost is PEER-NQ-1
