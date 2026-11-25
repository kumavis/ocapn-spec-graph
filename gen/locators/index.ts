// OCapN locators: peer locators and sturdyrefs, in Syrup and as ocapn:// URIs.
// Exports exactly the contract of spec/nodes/locators.md.

export type { HintEntry, Hints, PeerLocator, SturdyRef, Locator } from './types.ts';
export type { LocatorErrorCode } from './errors.ts';
export { LOCATOR_LIMITS, LocatorError } from './errors.ts';
export { peerLocator, sturdyRef, samePeer, peerKey } from './identity.ts';
export {
  peerToSyrup,
  sturdyRefToSyrup,
  locatorToSyrup,
  peerFromSyrup,
  sturdyRefFromSyrup,
  locatorFromSyrup,
} from './syrup-form.ts';
export { formatUri, parseUri } from './uri.ts';

// req-none: LOC-ERR-3 — follows from construction: every failure path calls fail(), syrup helpers used are non-throwing predicates/constructors on valid input, and TextDecoder errors are caught in text.ts
// req-none: LOC-RT-1 — a property of the matching toSyrup/fromSyrup pairs; both build the same normal form
// req-none: LOC-RT-2 — a property of LOC-SYR-1/4/6 being exact inverses with hints false/{} kept distinct
// req-none: LOC-RT-3 — a property of LOC-URIF-* and LOC-URIP-* being inverses on normal forms
// req-none: LOC-RT-4 — follows from LOC-RT-3 applied to parseUri's normal-form output
