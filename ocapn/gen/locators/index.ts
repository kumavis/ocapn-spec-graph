// OCapN locators: peer locators and sturdyrefs, in Syrup and as ocapn:// URIs.

// req-none: LOC-SYR-7 — withdrawn; there is deliberately no locatorFromSyrup
// req-none: LOC-ID-3 — follows from LOC-ID-1 and LOC-ID-2: percent-encoding is injective and an encoded transport has no ".", so the key's last "." is the separator
// req-none: LOC-RT-1 — follows from LOC-SYR-1/2 and LOC-SYR-4/6 producing and reading the same shape and both returning the normal form
// req-none: LOC-RT-2 — follows from LOC-SYR-1/2 (canonical encoding via syrup encode) and the exact shape checks of LOC-SYR-4/6
// req-none: LOC-RT-3 — follows from LOC-URIF-* and LOC-URIP-* being inverse (PE/PD, B64U/B64D, Q/parseQuery)
// req-none: LOC-RT-4 — follows from LOC-RT-3 and parseUri returning the normal form
// req-none: LOC-ERR-3 — every failure path calls fail(); TextDecoder's TypeError is converted to BAD_UTF8 in uri.ts
// req-none: LOC-URIF-4 — a property of the output of LOC-URIF-1 to LOC-URIF-3, needs no code of its own

export { LocatorError, LOCATOR_LIMITS } from './errors.ts';
export type { LocatorErrorCode } from './errors.ts';
export type { HintEntry, Hints, PeerLocator, SturdyRef, Locator } from './values.ts';
export { peerLocator, sturdyRef } from './values.ts';
export {
  peerToSyrup,
  sturdyRefToSyrup,
  locatorToSyrup,
  peerFromSyrup,
  sturdyRefFromSyrup,
} from './syrup-form.ts';
export { formatUri, parseUri, peerKey } from './uri.ts';
export { samePeer } from './identity.ts';
