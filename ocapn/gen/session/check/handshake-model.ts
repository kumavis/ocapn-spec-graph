// The checks' own model of the handshake of one vat (SES-API-1, SES-HS-1 to
// SES-HS-6, SES-END-1, SES-END-2, SES-END-5, SES-ERR-1): which operations each
// session emits, its state and end reason, and the onEnd / onEstablished calls.
// Only the operations a handshake scenario sends are modelled: a peer's
// op:start-session (valid, or with a bad signature), op:abort, one other
// operation (which is NOT_STARTED in 'handshaking'), and the local abort,
// disconnected and receiveInvalid.
import type { PeerLocator } from '../../locators/index.ts';
import { samePeer } from '../../locators/index.ts';
import { publicId, comparePublicIds } from '../../crypto/index.ts';
import type { Op, OpStartSession } from '../../messages/index.ts';
import { kp, startOf } from './fixtures.ts';

export interface HsOpen {
  readonly seed: number;
  readonly location: PeerLocator;
  readonly locTag: string;
  readonly expectedPeer?: PeerLocator;
  readonly accepted?: boolean;
}

export type HsEvent =
  | { readonly kind: 'start'; readonly op: OpStartSession; readonly bad: boolean }
  | { readonly kind: 'abort'; readonly reason: string }
  | { readonly kind: 'other'; readonly op: Op };

export interface MSession {
  readonly open: HsOpen;
  readonly dialled: boolean;
  state: 'handshaking' | 'established' | 'ended';
  endReason: string | undefined;
  peerLocation: PeerLocator | undefined;
  peerKey: Uint8Array | undefined;
  everEstablished: boolean;
}

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

export class HsModel {
  readonly sess: MSession[] = [];
  out: { s: number; op: Op }[] = [];
  ends: string[] = [];
  established: number[] = [];
  /** What HS-6 did, for coverage: one label per decision taken. */
  outcomes: string[] = [];

  openSession(o: HsOpen): number {
    const i = this.sess.length;
    this.sess.push({
      open: o, dialled: o.expectedPeer !== undefined && o.accepted !== true,
      state: 'handshaking', endReason: undefined, peerLocation: undefined, peerKey: undefined, everEstablished: false,
    });
    if (o.accepted !== true) this.out.push({ s: i, op: startOf(o.seed, o.location, o.locTag) });
    return i;
  }
  private get(i: number): MSession {
    const s = this.sess[i];
    if (s === undefined) throw new Error('no model session ' + i);
    return s;
  }
  private end(i: number, reason: string): void {
    const s = this.get(i);
    s.state = 'ended'; s.endReason = reason;
    this.ends.push(i + ':' + reason);
  }
  abort(i: number, reason: string): void {
    const s = this.get(i);
    if (s.state === 'ended') return;
    this.out.push({ s: i, op: { type: 'op:abort', reason } });
    this.end(i, reason);
  }
  disconnected(i: number): void { if (this.get(i).state !== 'ended') this.end(i, 'disconnected'); }
  receiveInvalid(i: number): void { if (this.get(i).state !== 'ended') { this.outcomes.push('INVALID_MESSAGE'); this.abort(i, 'INVALID_MESSAGE'); } }
  receive(i: number, ev: HsEvent): void {
    const s = this.get(i);
    if (s.state === 'ended') { this.outcomes.push('after-end'); return; }
    if (ev.kind === 'abort') { this.outcomes.push('peer-abort'); this.end(i, ev.reason); return; }
    if (s.state === 'established') {
      if (ev.kind === 'start') { this.outcomes.push('UNEXPECTED_START'); this.abort(i, 'UNEXPECTED_START'); }
      // the 'other' operation of the scenarios is op:deliver to export 9, never live here
      else { this.outcomes.push('UNKNOWN_EXPORT'); this.abort(i, 'UNKNOWN_EXPORT'); }
      return;
    }
    if (ev.kind === 'other') { this.outcomes.push('NOT_STARTED'); this.abort(i, 'NOT_STARTED'); return; }
    const op = ev.op;
    const fault = (code: string): void => { this.outcomes.push(code); this.abort(i, code); };
    if (ev.bad) { fault('BAD_SIGNATURE'); return; }
    if (sameBytes(op.sessionPubkey, kp(s.open.seed).publicKey)) { fault('SAME_KEY'); return; }
    if (s.open.expectedPeer !== undefined && !samePeer(op.acceptableLocation, s.open.expectedPeer)) { fault('WRONG_PEER'); return; }
    const L = op.acceptableLocation;
    const others = this.sess.map((o, j) => ({ o, j })).filter(({ o, j }) => j !== i && o.state !== 'ended');
    if (others.some(({ o }) => o.state === 'established' && o.peerLocation !== undefined && samePeer(o.peerLocation, L))) {
      fault('DUPLICATE_SESSION'); return;
    }
    let beat = 0;
    if (!s.dialled) {
      for (const { o, j } of others) {
        if (!o.dialled || o.state !== 'handshaking' || o.open.expectedPeer === undefined || !samePeer(o.open.expectedPeer, L)) continue;
        if (comparePublicIds(publicId(kp(o.open.seed).publicKey), publicId(op.sessionPubkey)) === -1) {
          this.outcomes.push('CROSSED_HELLOS:O-aborted');
          this.abort(j, 'CROSSED_HELLOS');
          beat++;
          continue;
        }
        fault('CROSSED_HELLOS'); return;
      }
    }
    if (s.open.accepted === true) this.out.push({ s: i, op: startOf(s.open.seed, s.open.location, s.open.locTag) });
    s.state = 'established'; s.everEstablished = true;
    s.peerLocation = L; s.peerKey = op.sessionPubkey;
    this.established.push(i);
    this.outcomes.push(s.open.accepted === true ? (beat > 0 ? 'established:accepted-after-beating' : 'established:accepted') : (s.dialled ? 'established:dialled' : 'established:neither'));
  }
  take(): { s: number; op: Op }[] { const o = this.out; this.out = []; return o; }
}
