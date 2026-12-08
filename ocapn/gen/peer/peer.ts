// The peer: one vat, its sessions, dials, sturdyrefs and third-party handoffs.
import { Buffer } from 'node:buffer';
import { createVat, Ref } from '../session/index.ts';
import type { Vat, Session, SessionOptions, Value, ValueList, HandoffDesc } from '../session/index.ts';
import { generateKeyPair, generateGiftId, publicId } from '../crypto/index.ts';
import type { KeyPair } from '../crypto/index.ts';
import { signEnvelope, verifyEnvelope, MAX_GIFT_ID_LENGTH } from '../messages/index.ts';
import type { DescSigEnvelope, DescHandoffGive, DescHandoffReceive } from '../messages/index.ts';
import { samePeer, peerKey } from '../locators/index.ts';
import type { PeerLocator, SturdyRef } from '../locators/index.ts';
import { record, symbol } from '../syrup/index.ts';
import type { Link, Connection, PeerOptions, Peer } from './types.ts';

// ---------- Values ----------

/** The break reason `err(s)` (Contract, Values). */
function err(s: string): Value {
  return record(symbol('desc:error'), [s]);
}
/** The value a deposit answers (Contract, Values). */
const VOID: Value = record(symbol('void'), []);

const FETCH = symbol('fetch');
const DEPOSIT_GIFT = symbol('deposit-gift');
const WITHDRAW_GIFT = symbol('withdraw-gift');

/** A table key for a byte string: O(length). Byte arrays are compared byte for byte. */
function hexKey(b: Uint8Array): string {
  return Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString('hex');
}

function bytesEqual(a: Uint8Array | undefined, b: Uint8Array | undefined): boolean {
  if (a === undefined || b === undefined || a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

/** verifyEnvelope; a call that throws counts as the check failing (PEER-EXP-3). */
function verifies(key: Uint8Array, env: DescSigEnvelope): boolean {
  try {
    return verifyEnvelope(key, env);
  } catch {
    return false;
  }
}

function isGiveEnvelope(d: HandoffDesc): d is DescSigEnvelope<DescHandoffGive> {
  return d.type === 'desc:sig-envelope' && d.signed.type === 'desc:handoff-give';
}

/** A typed descriptor (an object, not a Ref) that is an envelope of a handoff-receive (PEER-EXP-3). */
function isReceiveEnvelope(v: Value | undefined): v is DescSigEnvelope<DescHandoffReceive> {
  if (typeof v !== 'object' || v instanceof Ref || v instanceof Uint8Array || Array.isArray(v)) return false;
  if (!('type' in v)) return false;
  return v.type === 'desc:sig-envelope' && v.signed.type === 'desc:handoff-receive';
}

// ---------- State ----------

/** A fetch or a withdrawal for a locator: runs on an established session, or fails. */
interface Request {
  run(session: Session): void;
  fail(reason: Value): void;
}

interface Dial {
  readonly locator: PeerLocator;
  readonly key: string;
  readonly requests: Request[];
  pending: boolean;
}

/** A withdrawal waiting under (gifter, gift id) (PEER-EXP-4). */
interface Waiting {
  readonly resolver: Ref;
  readonly gifter: GifterRecord;
  readonly giftKey: string;
  readonly receivedOn: SessionInfo;
}

/** The gift table entries of one gifter session, and what is kept of it after it ends. */
interface GifterRecord {
  readonly sidKey: string;
  readonly peerPublicKey: Uint8Array;
  readonly peerPublicId: Uint8Array;
  ended: boolean;
  readonly gifts: Map<string, Ref>;
  readonly waiting: Map<string, Waiting>;
}

interface SessionInfo {
  readonly seq: number;
  readonly keyPair: KeyPair;
  readonly ownPublicId: Uint8Array;
  readonly link: Link;
  readonly dial: Dial | undefined;
  session: Session | undefined;
  linkClosed: boolean;
  handoffCounter: number;
  usedCounts: Set<number>;
  readonly received: Set<Waiting>;
  gifter: GifterRecord | undefined;
  estKey: string | undefined;
}

// ---------- Peer ----------

export function createPeer(options: PeerOptions): Peer {
  const location = options.location;
  let closed = false;
  let closeReason = '';
  let seqCounter = 0;

  /** Swiss number table (PEER-REF-1). */
  const swiss = new Map<string, Ref>();
  /** K(S) for every session of this peer; known after S ends (PEER-KEY-1). */
  const keyPairs = new WeakMap<Session, KeyPair>();
  const infos = new WeakMap<Session, SessionInfo>();
  /** Pending dials by peer key: at most one per peer (PEER-DIAL-1). */
  const dials = new Map<string, Dial>();
  /** Established sessions by peer key, in the order opened (PEER-DIAL-1). */
  const established = new Map<string, SessionInfo[]>();
  /** Gifter sessions by Session ID: the established ones and the kept ones (PEER-EXP-3, PEER-END-1). */
  const bySessionId = new Map<string, GifterRecord>();

  // req: PEER-API-1
  const vat: Vat = createVat({
    enqueue: options.enqueue,
    exportHook: (ref, from, to) => exportHook(ref, from, to),
    importHook: (desc, session) => importHook(desc, session),
    ...(options.maxValueDepth === undefined ? {} : { maxValueDepth: options.maxValueDepth }),
  });

  function brokenPromise(reason: Value): Ref {
    const { promise, resolver } = vat.makePromise();
    vat.breakPromise(resolver, reason);
    return promise;
  }

  // ---------- Finding the session with a peer ----------

  function findEstablished(key: string): Session | undefined {
    const list = established.get(key);
    if (list === undefined) return undefined;
    for (const info of list) {
      if (info.session !== undefined && info.session.state === 'established') return info.session;
    }
    return undefined;
  }

  // req: PEER-DIAL-1
  function request(locator: PeerLocator, req: Request): void {
    const key = peerKey(locator);
    const s = findEstablished(key);
    if (s !== undefined) {
      req.run(s);
      return;
    }
    const pending = dials.get(key);
    if (pending !== undefined) {
      pending.requests.push(req);
      return;
    }
    const dial: Dial = { locator, key, requests: [req], pending: true };
    dials.set(key, dial);
    options.dial(locator, dialConnection(dial));
  }

  /** The dial stops being pending; returns its requests. */
  function endDial(dial: Dial): Request[] {
    dial.pending = false;
    if (dials.get(dial.key) === dial) dials.delete(dial.key);
    return dial.requests.splice(0);
  }

  function failAll(reqs: readonly Request[], reason: Value): void {
    for (const r of reqs) r.fail(reason);
  }

  // ---------- Sessions ----------

  // req: PEER-CONN-2
  function openOn(link: Link, dial: Dial | undefined): SessionInfo {
    // req: PEER-KEY-1, PEER-KEY-2
    const keyPair = generateKeyPair(options.random);
    seqCounter += 1;
    const info: SessionInfo = {
      seq: seqCounter,
      keyPair,
      ownPublicId: publicId(keyPair.publicKey),
      link,
      dial,
      session: undefined,
      linkClosed: false,
      handoffCounter: 0,
      usedCounts: new Set(),
      received: new Set(),
      gifter: undefined,
      estKey: undefined,
    };
    const sessionOptions: SessionOptions = {
      keyPair,
      location,
      output: (op) => {
        // req: PEER-CONN-5 — nothing is sent on a link after its close()
        if (!info.linkClosed) link.send(op);
      },
      ...(dial === undefined ? { accepted: true } : { expectedPeer: dial.locator }),
      fetch: (swissNum) => swiss.get(hexKey(swissNum)),
      bootstrapMethods: (args) => bootstrapMethod(info, args),
      onEstablished: () => onEstablished(info),
      onEnd: () => onEnd(info),
      // req: PEER-CONN-6
      ...(options.flush === true ? { flush: true } : {}),
    };
    const session = vat.openSession(sessionOptions);
    info.session = session;
    keyPairs.set(session, keyPair);
    infos.set(session, info);
    return info;
  }

  // req: PEER-DIAL-3
  function onEstablished(info: SessionInfo): void {
    const s = info.session;
    if (s === undefined || s.peerLocation === undefined) return;
    const key = peerKey(s.peerLocation);
    info.estKey = key;
    const list = established.get(key);
    if (list === undefined) established.set(key, [info]);
    else {
      let i = list.length;
      while (i > 0 && list[i - 1]!.seq > info.seq) i -= 1;
      list.splice(i, 0, info);
    }
    if (s.sessionId !== undefined && s.peerPublicKey !== undefined) {
      const peerPublicKey = Uint8Array.from(s.peerPublicKey);
      const g: GifterRecord = {
        sidKey: hexKey(s.sessionId),
        peerPublicKey,
        peerPublicId: publicId(peerPublicKey),
        ended: false,
        gifts: new Map(),
        waiting: new Map(),
      };
      info.gifter = g;
      bySessionId.set(g.sidKey, g);
    }
    const dial = dials.get(key);
    if (dial !== undefined && dial.pending) {
      for (const r of endDial(dial)) r.run(s);
    }
  }

  // req: PEER-END-1
  function onEnd(info: SessionInfo): void {
    const s = info.session;
    // req: PEER-CONN-5
    if (!info.linkClosed) {
      info.linkClosed = true;
      info.link.close();
    }
    if (info.estKey !== undefined) {
      const list = established.get(info.estKey);
      if (list !== undefined) {
        const i = list.indexOf(info);
        if (i >= 0) list.splice(i, 1);
        if (list.length === 0) established.delete(info.estKey);
      }
      info.estKey = undefined;
    }
    const g = info.gifter;
    if (g !== undefined) {
      if (!closed && g.gifts.size > 0) {
        g.ended = true;
      } else {
        g.gifts.clear();
        if (bySessionId.get(g.sidKey) === g) bySessionId.delete(g.sidKey);
      }
    }
    for (const w of info.received) {
      if (w.gifter.waiting.get(w.giftKey) === w) w.gifter.waiting.delete(w.giftKey);
    }
    info.received.clear();
    info.usedCounts = new Set();
    info.handoffCounter = 0;
    // req: PEER-TURN-1
    options.enqueue(() => endTurn(info, s));
  }

  // req: PEER-END-2
  function endTurn(info: SessionInfo, s: Session | undefined): void {
    const g = info.gifter;
    if (g !== undefined && g.waiting.size > 0) {
      const ws = [...g.waiting.values()];
      g.waiting.clear();
      for (const w of ws) {
        w.receivedOn.received.delete(w);
        vat.breakPromise(w.resolver, err('gifter session ended'));
      }
    }
    // req: PEER-DIAL-5
    const dial = info.dial;
    if (dial !== undefined && dial.pending && s !== undefined) {
      const r = s.endReason ?? '';
      if (r !== 'CROSSED_HELLOS') failAll(endDial(dial), err(r));
    }
  }

  // ---------- Connections ----------

  function acceptedConnection(info: SessionInfo | undefined): Connection {
    const session = info?.session;
    return {
      // req: PEER-CONN-3
      get session() {
        return session;
      },
      opened: () => {},
      failed: () => {},
      // req: PEER-CONN-4
      receive: (op) => {
        session?.receive(op);
      },
      receiveInvalid: (error) => {
        session?.receiveInvalid(error);
      },
      closed: () => {
        session?.disconnected();
      },
    };
  }

  function dialConnection(dial: Dial): Connection {
    let session: Session | undefined;
    let wasOpened = false;
    return {
      // req: PEER-CONN-3
      get session() {
        return session;
      },
      // req: PEER-DIAL-2, PEER-CLOSE-2
      opened: (link) => {
        if (closed || !dial.pending || wasOpened) {
          wasOpened = true;
          link.close();
          return;
        }
        wasOpened = true;
        session = openOn(link, dial).session;
      },
      // req: PEER-DIAL-4
      failed: (reason) => {
        if (!dial.pending) return;
        failAll(endDial(dial), err(reason));
      },
      // req: PEER-CONN-4
      receive: (op) => {
        session?.receive(op);
      },
      receiveInvalid: (error) => {
        session?.receiveInvalid(error);
      },
      closed: () => {
        session?.disconnected();
      },
    };
  }

  // ---------- Gifter ----------

  // req: PEER-GIVE-1, PEER-GIVE-2
  function exportHook(ref: Ref, from: Session, to: Session): HandoffDesc | undefined {
    const kp = keyPairs.get(from)!;
    // req: PEER-KEY-2
    const giftId = generateGiftId(options.random);
    vat.send(from.bootstrap(), [DEPOSIT_GIFT, giftId, ref]);
    const give: DescHandoffGive = {
      type: 'desc:handoff-give',
      receiverKey: to.peerPublicKey!,
      exporterLocation: from.peerLocation!,
      session: from.sessionId!,
      gifterSide: publicId(kp.publicKey),
      giftId,
    };
    return signEnvelope(kp.privateKey, give);
  }

  // ---------- Receiver ----------

  // req: PEER-RCV-1
  function importHook(desc: HandoffDesc, session: Session): Value | undefined {
    if (!isGiveEnvelope(desc)) return undefined;
    const { promise, resolver } = vat.makePromise();
    options.enqueue(() => handoffTurn(resolver, desc, session));
    return promise;
  }

  // req: PEER-RCV-2
  function handoffTurn(resolver: Ref, d: DescSigEnvelope<DescHandoffGive>, s: Session): void {
    const give = d.signed;
    if (closed) {
      vat.breakPromise(resolver, err(closeReason));
      return;
    }
    const kp = keyPairs.get(s);
    if (kp === undefined || !bytesEqual(give.receiverKey, kp.publicKey)) {
      vat.breakPromise(resolver, err('not the receiver'));
      return;
    }
    if (samePeer(give.exporterLocation, location)) {
      vat.breakPromise(resolver, err('exporter is this peer'));
      return;
    }
    request(give.exporterLocation, {
      // req: PEER-RCV-3, PEER-RCV-4
      run: (e) => {
        const ei = infos.get(e)!;
        const n = ei.handoffCounter;
        ei.handoffCounter = n + 1;
        const receive: DescHandoffReceive = {
          type: 'desc:handoff-receive',
          receivingSession: e.sessionId!,
          receivingSide: ei.ownPublicId,
          handoffCount: n,
          signedGive: d,
        };
        const q = vat.send(e.bootstrap(), [WITHDRAW_GIFT, signEnvelope(kp.privateKey, receive)], { answer: true });
        if (q !== undefined) vat.resolve(resolver, q);
      },
      fail: (reason) => vat.breakPromise(resolver, reason),
    });
  }

  // ---------- Exporter ----------

  // req: PEER-EXP-1
  function bootstrapMethod(info: SessionInfo, args: ValueList): Value {
    const x = info.session;
    if (x === undefined || x.state !== 'established' || info.gifter === undefined) {
      // A call after X has ended: changes no table, uses no count.
      return brokenPromise(err('session ended'));
    }
    const method = args[0];
    if (method === DEPOSIT_GIFT) return deposit(info.gifter, args);
    if (method === WITHDRAW_GIFT) return withdraw(info, info.gifter, args);
    return brokenPromise(err('unknown bootstrap method'));
  }

  // req: PEER-EXP-2
  function deposit(g: GifterRecord, args: ValueList): Value {
    const id = args[1];
    const ref = args[2];
    if (args.length !== 3 || !(id instanceof Uint8Array) || id.byteLength > MAX_GIFT_ID_LENGTH || !(ref instanceof Ref)) {
      return brokenPromise(err('bad deposit-gift arguments'));
    }
    const k = hexKey(id);
    if (g.gifts.has(k)) return brokenPromise(err('gift id in use'));
    const w = g.waiting.get(k);
    if (w !== undefined) {
      g.waiting.delete(k);
      w.receivedOn.received.delete(w);
      vat.resolve(w.resolver, ref);
    } else {
      g.gifts.set(k, ref);
    }
    return VOID;
  }

  // req: PEER-EXP-3, PEER-EXP-5
  function withdraw(info: SessionInfo, own: GifterRecord, args: ValueList): Value {
    const refuse = (s: string): Value => brokenPromise(err(s));
    const env = args[1];
    if (args.length !== 2 || !isReceiveEnvelope(env)) return refuse('bad withdraw-gift arguments');
    const receive = env.signed;
    const give = receive.signedGive.signed;
    if (hexKey(receive.receivingSession) !== own.sidKey) return refuse('wrong receiving session');
    if (!bytesEqual(receive.receivingSide, own.peerPublicId)) return refuse('wrong receiving side');
    if (!verifies(give.receiverKey, env)) return refuse('bad handoff-receive signature');
    const g = bySessionId.get(hexKey(give.session));
    if (g === undefined) return refuse('unknown gifter session');
    if (!bytesEqual(give.gifterSide, g.peerPublicId)) return refuse('wrong gifter side');
    if (!verifies(g.peerPublicKey, receive.signedGive)) return refuse('bad handoff-give signature');
    if (info.usedCounts.has(receive.handoffCount)) return refuse('handoff count reused');
    const k = hexKey(give.giftId);
    if (g.waiting.has(k)) return refuse('gift already claimed');
    if (g.ended && !g.gifts.has(k)) return refuse('gifter session ended');
    // req: PEER-EXP-4
    info.usedCounts.add(receive.handoffCount);
    const held = g.gifts.get(k);
    if (held !== undefined) {
      g.gifts.delete(k);
      if (g.ended && g.gifts.size === 0 && bySessionId.get(g.sidKey) === g) bySessionId.delete(g.sidKey);
      return held;
    }
    const { promise, resolver } = vat.makePromise();
    const w: Waiting = { resolver, gifter: g, giftKey: k, receivedOn: info };
    g.waiting.set(k, w);
    info.received.add(w);
    return promise;
  }

  // ---------- The Peer ----------

  return {
    vat,
    location,

    // req: PEER-CONN-1, PEER-CLOSE-2
    accept(link: Link): Connection {
      if (closed) {
        link.close();
        return acceptedConnection(undefined);
      }
      return acceptedConnection(openOn(link, undefined));
    },

    // req: PEER-REF-1
    register(swissNum: Uint8Array, ref: Ref | undefined): void {
      const k = hexKey(swissNum);
      if (ref === undefined) swiss.delete(k);
      else swiss.set(k, ref);
    },

    // req: PEER-REF-2, PEER-REF-3
    enliven(sturdyRef: SturdyRef): Ref {
      if (closed) return brokenPromise(err(closeReason));
      if (samePeer(sturdyRef.peer, location)) {
        const ref = swiss.get(hexKey(sturdyRef.swissNum));
        if (ref === undefined) return brokenPromise(err('unknown swiss number'));
        const { promise, resolver } = vat.makePromise();
        vat.resolve(resolver, ref);
        return promise;
      }
      const { promise, resolver } = vat.makePromise();
      const swissNum = Uint8Array.from(sturdyRef.swissNum);
      request(sturdyRef.peer, {
        run: (s) => {
          const q = vat.send(s.bootstrap(), [FETCH, swissNum], { answer: true });
          if (q !== undefined) vat.resolve(resolver, q);
        },
        fail: (reason) => vat.breakPromise(resolver, reason),
      });
      return promise;
    },

    // req: PEER-CLOSE-1
    close(reason: string): void {
      if (closed) return;
      closed = true;
      closeReason = reason;
      const stopped: Dial[] = [...dials.values()];
      const requests: Request[] = [];
      for (const d of stopped) for (const r of endDial(d)) requests.push(r);
      for (const s of [...vat.sessions]) {
        if (s.state !== 'ended' && infos.has(s)) s.abort(reason);
      }
      for (const [k, g] of [...bySessionId]) {
        g.gifts.clear();
        bySessionId.delete(k);
      }
      failAll(requests, err(reason));
    },
  };
}
