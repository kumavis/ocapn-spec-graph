// Signed structures: the op:start-session location signature and desc:sig-envelope (MSG-SIG-*).
import { record, symbol } from '../syrup/index.ts';
import type { SyrupRecord, SyrupValue } from '../syrup/index.ts';
import { peerToSyrup } from '../locators/index.ts';
import type { PeerLocator } from '../locators/index.ts';
import { publicKeyOf, signValue, verifyValue } from '../crypto/index.ts';
import type { PrivateKey } from '../crypto/index.ts';
import { descFromSyrup, descToSyrup, opFromSyrup, opToSyrup } from './codec.ts';
import { fail, withLocator } from './errors.ts';
import type { DescSigEnvelope, OpStartSession, Signable } from './types.ts';

function locationRecordOf(peerRecord: SyrupValue): SyrupRecord {
  return record(symbol('my-location'), [peerRecord]);
}

// req: MSG-SIG-1
export function myLocationRecord(location: PeerLocator): SyrupRecord {
  return locationRecordOf(withLocator(() => peerToSyrup(location)));
}

// req: MSG-SIG-2
export function buildStartSession(privateKey: PrivateKey, location: PeerLocator): OpStartSession {
  // req: MSG-SIG-2 — the location is checked before the key is used.
  const r = myLocationRecord(location);
  const pk = publicKeyOf(privateKey);
  const sig = signValue(privateKey, r);
  // req: MSG-ENC-3 — return the normal form of what was built.
  const nf = opFromSyrup(opToSyrup({
    type: 'op:start-session',
    captpVersion: '1.0',
    cryptoVersion: 'Ed25519_SHA256',
    sessionPubkey: pk,
    acceptableLocation: location,
    acceptableLocationSig: sig,
  }));
  if (nf.type !== 'op:start-session') return fail('UNKNOWN_OP', 'unreachable');
  return nf;
}

// req: MSG-SIG-3
export function verifyStartSession(op: OpStartSession): boolean {
  // Validates exactly as opToSyrup does; its MessageError propagates.
  const wire = opToSyrup(op);
  const sessionPubkey = wire.fields[2]!;
  const location = wire.fields[3]!;
  const sig = wire.fields[4]!;
  if (!(sessionPubkey instanceof Uint8Array) || !(sig instanceof Uint8Array)) return false;
  // req: MSG-SIG-6 — the signed bytes are the canonical encoding of <my-location LOC>.
  return verifyValue(sessionPubkey, locationRecordOf(location), sig);
}

// req: MSG-SIG-4
export function signEnvelope<T extends Signable>(privateKey: PrivateKey, signed: T): DescSigEnvelope<T> {
  const t: string = signed.type;
  if (t !== 'desc:handoff-give' && t !== 'desc:handoff-receive') fail('BAD_FIELD_TYPE', 'only gives and receives may be signed');
  const r = descToSyrup(signed);
  const sig = signValue(privateKey, r);
  // req: MSG-ENC-3 — the normal form of { type: 'desc:sig-envelope', signed, signature }.
  const nf = descFromSyrup(record(symbol('desc:sig-envelope'), [r, sig]));
  if (nf.type !== 'desc:sig-envelope') return fail('UNKNOWN_DESC', 'unreachable');
  if (!holdsSameRow(nf, signed)) return fail('UNKNOWN_DESC', 'unreachable');
  return nf;
}

/** The decoded envelope's `signed` has the argument's row (same `type`), so it is a T. */
function holdsSameRow<T extends Signable>(env: DescSigEnvelope, signed: T): env is DescSigEnvelope<T> {
  return env.signed.type === signed.type;
}

// req: MSG-SIG-5
export function verifyEnvelope(publicKey: Uint8Array, envelope: DescSigEnvelope): boolean {
  const t: string = envelope.type;
  if (t !== 'desc:sig-envelope') fail('BAD_FIELD_TYPE', 'not a desc:sig-envelope');
  // Validates as descToSyrup does, before the key is looked at.
  const wire = descToSyrup(envelope);
  const signed = wire.fields[0]!;
  const sig = wire.fields[1]!;
  if (!(sig instanceof Uint8Array)) return false;
  // req: MSG-SIG-6 — the signed bytes are the canonical encoding of the inner record.
  return verifyValue(publicKey, signed, sig);
}
