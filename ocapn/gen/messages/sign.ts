// Signed structures (MSG-SIG-1 to MSG-SIG-6).
import { record, symbol } from '../syrup/index.ts';
import type { SyrupRecord } from '../syrup/index.ts';
import type { PeerLocator } from '../locators/index.ts';
import { isValidPublicKey, publicKeyOf, signValue, verifyValue } from '../crypto/index.ts';
import type { PrivateKey } from '../crypto/index.ts';
import { withSyrup } from './errors.ts';
import { encPeer } from './fields.ts';
import { descFromSyrup, descToSyrup } from './desc.ts';
import type { DescSigEnvelope, Descriptor, Signable } from './desc.ts';
import { opFromSyrup, opToSyrup } from './ops.ts';
import type { OpStartSession } from './ops.ts';

// req: MSG-SIG-1
export function myLocationRecord(location: PeerLocator): SyrupRecord {
  return record(symbol('my-location'), [encPeer(location)]);
}

// req: MSG-SIG-2
export function buildStartSession(privateKey: PrivateKey, location: PeerLocator): OpStartSession {
  const r = myLocationRecord(location); // BAD_LOCATOR before the key is used
  const pk = publicKeyOf(privateKey);
  // req: MSG-SIG-6 — the signature covers the canonical encoding of the record
  const sig = withSyrup(() => signValue(privateKey, r));
  const built: OpStartSession = {
    type: 'op:start-session', captpVersion: '1.0', sessionPubkey: pk,
    acceptableLocation: location, acceptableLocationSig: sig,
  };
  // req: MSG-ENC-3 — builders return the normal form
  const nf = opFromSyrup(opToSyrup(built));
  if (nf.type !== 'op:start-session') throw new Error('unreachable');
  return nf;
}

// req: MSG-SIG-3
export function verifyStartSession(op: OpStartSession): boolean {
  opToSyrup(op); // validation, its MessageError propagates
  // req: MSG-SIG-3 — the one key check of this unit (D10)
  if (!isValidPublicKey(op.sessionPubkey)) return false;
  const r = myLocationRecord(op.acceptableLocation);
  try {
    return verifyValue(op.sessionPubkey, r, op.acceptableLocationSig);
  } catch {
    return false; // never throws for an op that passes validation
  }
}

// req: MSG-SIG-4
export function signEnvelope<T extends Signable>(privateKey: PrivateKey, signed: T): DescSigEnvelope<T> {
  const r = descToSyrup(signed);
  const sig = withSyrup(() => signValue(privateKey, r));
  const env: DescSigEnvelope<T> = { type: 'desc:sig-envelope', signed, signature: sig };
  // req: MSG-ENC-3 — the normal form of what was built
  const nf = descFromSyrup(descToSyrup(env));
  if (!isEnvelopeLike(nf, signed)) throw new Error('unreachable');
  return nf;
}

/** The decoded envelope holds a descriptor of the same type as `signed`. */
function isEnvelopeLike<T extends Signable>(d: Descriptor, signed: T): d is DescSigEnvelope<T> {
  return d.type === 'desc:sig-envelope' && d.signed.type === signed.type;
}

// req: MSG-SIG-5
export function verifyEnvelope(publicKey: Uint8Array, envelope: DescSigEnvelope): boolean {
  descToSyrup(envelope); // validation first, its MessageError propagates
  const signedRecord = descToSyrup(envelope.signed);
  // req: MSG-SIG-5 — publicKey checked by verifyValue only now (CryptoError PUBLIC_KEY_LENGTH unchanged)
  return withSyrup(() => verifyValue(publicKey, signedRecord, envelope.signature));
}
