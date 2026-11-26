// Signed structures: the start-session location signature and desc:sig-envelope (MSG-SIG-1 .. MSG-SIG-6).
import { record, symbol } from '../syrup/index.ts';
import type { SyrupRecord } from '../syrup/index.ts';
import { peerToSyrup, LocatorError } from '../locators/index.ts';
import type { PeerLocator } from '../locators/index.ts';
import { publicKeyOf, signValue, verifyValue, isValidPublicKey } from '../crypto/index.ts';
import type { PrivateKey } from '../crypto/index.ts';
import { MessageError } from './errors.ts';
import { opToSyrup, opFromSyrup, descToSyrup, descFromSyrup } from './codec.ts';
import { CAPTP_VERSION } from './types.ts';
import type { OpStartSession, Signable, DescSigEnvelope, Descriptor, Op } from './types.ts';

// req: MSG-SIG-1
export function myLocationRecord(location: PeerLocator): SyrupRecord {
  let peer: SyrupRecord;
  try {
    peer = peerToSyrup(location);
  } catch (e) {
    if (e instanceof LocatorError) throw new MessageError('BAD_LOCATOR', 'bad peer locator', e);
    throw e;
  }
  return record(symbol('my-location'), [peer]);
}

function isStartSession(op: Op): op is OpStartSession {
  return op.type === 'op:start-session';
}

function sameType<T extends Signable>(ref: T, d: Descriptor): d is T {
  return d.type === ref.type;
}

// req: MSG-SIG-2
export function buildStartSession(privateKey: PrivateKey, location: PeerLocator): OpStartSession {
  const r = myLocationRecord(location); // BAD_LOCATOR before the key is used
  const pk = publicKeyOf(privateKey);
  const sig = signValue(privateKey, r);
  // req: MSG-ENC-3 — return the normal form
  const nf = opFromSyrup(opToSyrup({
    type: 'op:start-session',
    captpVersion: CAPTP_VERSION,
    sessionPubkey: pk,
    acceptableLocation: location,
    acceptableLocationSig: sig,
  }));
  if (!isStartSession(nf)) throw new MessageError('UNKNOWN_OP', 'unreachable');
  return nf;
}

// req: MSG-SIG-3
export function verifyStartSession(op: OpStartSession): boolean {
  opToSyrup(op); // validation; its MessageError propagates
  // req: MSG-SIG-3 — the one key check this unit makes (decision D10)
  if (!isValidPublicKey(op.sessionPubkey)) return false;
  // req: MSG-SIG-6 — signed bytes are the canonical encoding of <my-location LOC>
  return verifyValue(op.sessionPubkey, myLocationRecord(op.acceptableLocation), op.acceptableLocationSig);
}

// req: MSG-SIG-4
export function signEnvelope<T extends Signable>(privateKey: PrivateKey, signed: T): DescSigEnvelope<T> {
  const r = descToSyrup(signed);
  const sig = signValue(privateKey, r);
  // req: MSG-ENC-3 — the normal form: the signed record decoded back, with the fresh signature
  const nfSigned = descFromSyrup(r);
  if (!sameType(signed, nfSigned)) throw new MessageError('UNKNOWN_DESC', 'unreachable');
  return Object.freeze({ type: 'desc:sig-envelope', signed: nfSigned, signature: sig });
}

// req: MSG-SIG-5
export function verifyEnvelope(publicKey: Uint8Array, envelope: DescSigEnvelope): boolean {
  const r = descToSyrup(envelope); // validates the envelope first
  const signedRecord = r.fields[0]!; // = descToSyrup(envelope.signed)
  // req: MSG-SIG-5 — publicKey checked by verifyValue (PUBLIC_KEY_LENGTH), after the envelope
  return verifyValue(publicKey, signedRecord, envelope.signature);
}
