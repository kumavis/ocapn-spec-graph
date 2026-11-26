// The contract surface of gen/locators/index.ts as a value type, so that the vector tables can be
// evaluated against either the unit under test or the reference model (ref.ts).
import type {
  Hints,
  Locator,
  LocatorErrorCode,
  PeerLocator,
  SturdyRef,
} from '../index.ts';
import type { SyrupRecord, SyrupValue } from '../../syrup/index.ts';

export interface LocatorErrorLike extends Error {
  readonly code: LocatorErrorCode;
}

export interface Api {
  readonly LOCATOR_LIMITS: {
    readonly maxTransportBytes: 64;
    readonly maxDesignatorBytes: 1024;
    readonly maxHints: 32;
    readonly maxHintKeyBytes: 64;
    readonly maxHintValueBytes: 1024;
    readonly maxSwissBytes: 1024;
    readonly maxUriLength: 131072;
  };
  readonly LocatorError: new (code: LocatorErrorCode, message: string) => LocatorErrorLike;
  peerLocator(transport: string, designator: string, hints?: Hints): PeerLocator;
  sturdyRef(peer: PeerLocator, swissNum: Uint8Array): SturdyRef;
  peerToSyrup(peer: PeerLocator): SyrupRecord;
  sturdyRefToSyrup(ref: SturdyRef): SyrupRecord;
  locatorToSyrup(loc: Locator): SyrupRecord;
  peerFromSyrup(value: SyrupValue): PeerLocator;
  sturdyRefFromSyrup(value: SyrupValue): SturdyRef;
  formatUri(loc: Locator): string;
  parseUri(uri: string): Locator;
  samePeer(a: PeerLocator, b: PeerLocator): boolean;
  peerKey(peer: PeerLocator): string;
}
