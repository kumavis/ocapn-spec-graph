// The peer: one vat, its sessions, dials, sturdyrefs and third-party handoffs.
import { createVat, Ref } from '../session/index.ts';
import type { Vat, Session, SessionOptions, Value, ValueList, HandoffDesc } from '../session/index.ts';
import { signEnvelope, verifyEnvelope, MAX_GIFT_ID_LENGTH } from '../messages/index.ts';
import type { DescSigEnvelope, DescHandoffGive, DescHandoffReceive, Op } from '../messages/index.ts';
import { generateKeyPair, generateGiftId, publicId } from '../crypto/index.ts';
import type { KeyPair } from '../crypto/index.ts';
import { samePeer, peerKey } from '../locators/index.ts';
import type { PeerLocator, SturdyRef } from '../locators/index.ts';
import { symbol } from '../syrup/index.ts';
import type { Connection, Link, Peer, PeerOptions } from './types.ts';
import { bytesEqual, bytesKey, err, VOID } from './util.ts';

/** A fetch or a withdrawal waiting for a session with a peer. */
interface Request {
  run(session: Session): void;
  fail(reason: Value): void;
}

/** A dial: a locator, its Connection and the requests waiting on it. */
interface Dial {
  readonly locator: PeerLocator;
  readonly key: string;
  readonly requests: Request[];
  pending: boolean;
}

/** A withdrawal waiting under a key of the gift table. */
interface Withdrawal {
  readonly resolver: Ref;
  /** The session it was received on. */
  readonly recv: SessionInfo;
}

/** What this unit keeps for one session of this peer. */
interface SessionInfo {
  readonly seq: number;
  readonly keyPair: KeyPair;
  readonly link: Link;
  readonly dial: Dial | undefined;
  session: Session | undefined;
  established: boolean;
  ended: boolean;
  /** Order of ending among this peer's sessions (0 while not ended). */
  endSeq: number;
  peerKeyStr: string;
  sessionIdKey: string;
  peerPublicId: Uint8Array | undefined;
  /** PEER-RCV-3: the next handoff count of withdrawals sent on this session. */
  handoffCounter: number;
  /** PEER-EXP-4: handoff counts used by withdrawals received on this session. */
  usedCounts: Set<number>;
  /** Gifts deposited on this session (this session as gifter session), by gift id. */
  gifts: Map<string, Ref>;
  /** Withdrawals waiting under a key with this session as gifter session, by gift id, in order received. */
  waiting: Map<string, Withdrawal>;
}

const FETCH = symbol('fetch');
const DEPOSIT_GIFT = symbol('deposit-gift');
const WITHDRAW_GIFT = symbol('withdraw-gift');

function isGiveEnvelope(d: HandoffDesc): d is DescSigEnvelope<DescHandoffGive> {
  return d.type === 'desc:sig-envelope' && d.signed.type === 'desc:handoff-give';
}

function isReceiveEnvelope(v: Value | undefined): v is DescSigEnvelope<DescHandoffReceive> {
  if (typeof v !== 'object' || v === null) return false;
  if (v instanceof Ref || v instanceof Uint8Array || Array.isArray(v)) return false;
  if (!('type' in v) || v.type !== 'desc:sig-envelope') return false;
  return v.signed.type === 'desc:handoff-receive';
}

function safeVerify(publicKey: Uint8Array | undefined, envelope: DescSigEnvelope): boolean {
  if (publicKey === undefined) return false;
  try {
    return verifyEnvelope(publicKey, envelope);
  } catch {
    return false; // req: PEER-EXP-3 — a verifyEnvelope that throws counts as the check failing
  }
}

export function createPeer(options: PeerOptions): Peer {
  const location = options.location;
  const random = options.random;
  const enqueue = options.enqueue;

  let closed = false;
  let closeReason = '';
  let sessionSeq = 0;
  let endSeq = 0;

  const infos = new WeakMap<Session, SessionInfo>(); // K(S) stays known after S ends
  const swiss = new Map<string, Ref>();
  const pendingDials = new Map<string, Dial>(); // req: PEER-DIAL-1 — at most one pending dial per peer, in creation order
  const establishedByPeer = new Map<string, SessionInfo[]>();
  const establishedById = new Map<string, SessionInfo>();

  // req: PEER-API-1
  const vat: Vat = createVat({ enqueue, exportHook, importHook });

  function madeBroken(reason: Value): Ref {
    const p = vat.makePromise();
    vat.breakPromise(p.resolver, reason);
    return p.promise;
  }

  // ---------- Finding the session with a peer ----------

  // req: PEER-DIAL-1
  function find(locator: PeerLocator, request: Request): void {
    const key = peerKey(locator);
    const list = establishedByPeer.get(key);
    if (list !== undefined && list.length > 0) {
      let first = list[0]!;
      for (const s of list) if (s.seq < first.seq) first = s;
      request.run(first.session!);
      return;
    }
    const dial = pendingDials.get(key);
    if (dial !== undefined) {
      dial.requests.push(request);
      return;
    }
    const fresh: Dial = { locator, key, requests: [request], pending: true };
    pendingDials.set(key, fresh);
    options.dial(locator, makeConnection(fresh, undefined));
  }

  function endDial(dial: Dial, reason: Value): void {
    if (!dial.pending) return;
    dial.pending = false;
    if (pendingDials.get(dial.key) === dial) pendingDials.delete(dial.key);
    const requests = dial.requests.splice(0, dial.requests.length);
    for (const r of requests) r.fail(reason);
  }

  // ---------- Sessions ----------

  // req: PEER-CONN-2
  function openOn(link: Link, dial: Dial | undefined): SessionInfo {
    // req: PEER-KEY-1, PEER-KEY-2 — a fresh key pair drawn immediately before openSession
    const keyPair = generateKeyPair(random);
    sessionSeq += 1;
    const info: SessionInfo = {
      seq: sessionSeq, keyPair, link, dial, session: undefined,
      established: false, ended: false, endSeq: 0,
      peerKeyStr: '', sessionIdKey: '', peerPublicId: undefined,
      handoffCounter: 0, usedCounts: new Set(), gifts: new Map(), waiting: new Map(),
    };
    let linkClosed = false;
    const base = {
      keyPair,
      location,
      // req: PEER-CONN-5 — nothing is sent on a link after its close()
      output: (op: Op): void => { if (!linkClosed) link.send(op); },
      fetch: (swissNum: Uint8Array): Ref | undefined => swiss.get(bytesKey(swissNum)), // req: PEER-REF-1
      bootstrapMethods: (args: ValueList): Value => bootstrapMethods(info, args),
      onEstablished: (): void => onEstablished(info),
      onEnd: (): void => {
        if (!linkClosed) {
          linkClosed = true;
          link.close(); // req: PEER-CONN-5
        }
        onEnd(info);
      },
    };
    // req: PEER-CONN-6 — flush: true only when the peer was created with it
    const withFlush = options.flush === true ? { ...base, flush: true } : base;
    const sessionOptions: SessionOptions = dial === undefined ? withFlush : { ...withFlush, expectedPeer: dial.locator };
    const session = vat.openSession(sessionOptions);
    info.session = session;
    infos.set(session, info);
    return info;
  }

  // req: PEER-DIAL-3
  function onEstablished(info: SessionInfo): void {
    const s = info.session!;
    info.established = true;
    info.peerKeyStr = peerKey(s.peerLocation!);
    info.sessionIdKey = bytesKey(s.sessionId!);
    info.peerPublicId = publicId(s.peerPublicKey!);
    const list = establishedByPeer.get(info.peerKeyStr);
    if (list === undefined) establishedByPeer.set(info.peerKeyStr, [info]);
    else list.push(info);
    establishedById.set(info.sessionIdKey, info);
    const dial = pendingDials.get(info.peerKeyStr);
    if (dial !== undefined && dial.pending) {
      dial.pending = false;
      pendingDials.delete(info.peerKeyStr);
      const requests = dial.requests.splice(0, dial.requests.length);
      for (const r of requests) r.run(s);
    }
  }

  // req: PEER-END-1
  function onEnd(info: SessionInfo): void {
    // (the link was closed just before, PEER-CONN-5)
    endSeq += 1;
    info.ended = true;
    info.endSeq = endSeq;
    if (info.established) {
      const list = establishedByPeer.get(info.peerKeyStr);
      if (list !== undefined) {
        const i = list.indexOf(info);
        if (i >= 0) list.splice(i, 1);
        if (list.length === 0) establishedByPeer.delete(info.peerKeyStr);
      }
      if (establishedById.get(info.sessionIdKey) === info) establishedById.delete(info.sessionIdKey);
    }
    info.gifts = new Map(); // gifts held with this session as gifter session are dropped
    // Withdrawals received on this session that wait are dropped: a withdrawal whose receiving session
    // has ended is no longer waiting (see isWaiting), and its promise stays pending.
    const waiting = info.waiting;
    info.waiting = new Map();
    info.usedCounts = new Set();
    info.handoffCounter = 0;
    // req: PEER-TURN-1 — this unit's end turn goes to options.enqueue
    enqueue(() => endTurn(info, waiting));
  }

  /** A withdrawal still waits unless its receiving session ended (PEER-END-1 dropped it). */
  function isWaiting(w: Withdrawal): boolean {
    return !w.recv.ended;
  }

  // req: PEER-END-2
  function endTurn(info: SessionInfo, waiting: Map<string, Withdrawal>): void {
    for (const w of waiting.values()) {
      const droppedBefore = w.recv.ended && w.recv.endSeq <= info.endSeq;
      if (!droppedBefore) vat.breakPromise(w.resolver, err('gifter session ended'));
    }
    // req: PEER-DIAL-5
    if (info.dial !== undefined && info.dial.pending) {
      endDial(info.dial, err(info.session!.endReason ?? ''));
    }
  }

  // ---------- Connections ----------

  function makeConnection(dial: Dial | undefined, initial: SessionInfo | undefined): Connection {
    let current: SessionInfo | undefined = initial;
    return {
      // req: PEER-CONN-3
      get session(): Session | undefined { return current?.session; },
      opened(link: Link): void {
        if (dial === undefined || current !== undefined) return;
        if (closed) {
          link.close(); // req: PEER-CLOSE-2
          return;
        }
        current = openOn(link, dial); // req: PEER-DIAL-2
      },
      failed(reason: string): void {
        if (dial === undefined) return;
        endDial(dial, err(reason)); // req: PEER-DIAL-4
      },
      // req: PEER-CONN-4
      receive(op: Op): void { current?.session!.receive(op); },
      receiveInvalid(error: unknown): void { current?.session!.receiveInvalid(error); },
      closed(): void { current?.session!.disconnected(); },
    };
  }

  // ---------- Gifter ----------

  // req: PEER-GIVE-1, PEER-GIVE-2
  function exportHook(r: Ref, from: Session, to: Session): HandoffDesc | undefined {
    const t = infos.get(from)!;
    const g = generateGiftId(random); // req: PEER-KEY-2
    vat.send(from.bootstrap(), [DEPOSIT_GIFT, g, r]);
    const give: DescHandoffGive = {
      type: 'desc:handoff-give',
      receiverKey: to.peerPublicKey!,
      exporterLocation: from.peerLocation!,
      session: from.sessionId!,
      gifterSide: publicId(t.keyPair.publicKey),
      giftId: g,
    };
    return signEnvelope(t.keyPair.privateKey, give);
  }

  // ---------- Receiver ----------

  // req: PEER-RCV-1
  function importHook(d: HandoffDesc, session: Session): Value | undefined {
    if (!isGiveEnvelope(d)) return undefined;
    const p = vat.makePromise();
    enqueue(() => handoffTurn(p.resolver, d, session)); // req: PEER-TURN-1
    return p.promise;
  }

  // req: PEER-RCV-2
  function handoffTurn(resolver: Ref, d: DescSigEnvelope<DescHandoffGive>, s: Session): void {
    const give = d.signed;
    const k = infos.get(s)!.keyPair;
    if (closed) {
      vat.breakPromise(resolver, err(closeReason)); // req: PEER-CLOSE-2
      return;
    }
    if (!bytesEqual(give.receiverKey, k.publicKey)) {
      vat.breakPromise(resolver, err('not the receiver'));
      return;
    }
    if (samePeer(give.exporterLocation, location)) {
      vat.breakPromise(resolver, err('exporter is this peer'));
      return;
    }
    find(give.exporterLocation, {
      // req: PEER-RCV-3, PEER-RCV-4
      run(e: Session): void {
        const ei = infos.get(e)!;
        const n = ei.handoffCounter;
        ei.handoffCounter = n + 1;
        const receive: DescHandoffReceive = {
          type: 'desc:handoff-receive',
          receivingSession: e.sessionId!,
          receivingSide: publicId(ei.keyPair.publicKey),
          handoffCount: n,
          signedGive: d,
        };
        const q = vat.send(e.bootstrap(), [WITHDRAW_GIFT, signEnvelope(k.privateKey, receive)], { answer: true });
        if (q !== undefined) vat.resolve(resolver, q);
      },
      fail(reason: Value): void { vat.breakPromise(resolver, reason); },
    });
  }

  // ---------- Exporter ----------

  /** Refusing with s: a promise made broken with err(s). */
  function refuse(s: string): Ref {
    return madeBroken(err(s));
  }

  // req: PEER-EXP-1
  function bootstrapMethods(x: SessionInfo, args: ValueList): Value {
    const method = args[0];
    if (x.ended) return refuse('session ended'); // changes no table, uses no count
    if (method === DEPOSIT_GIFT) return deposit(x, args);
    if (method === WITHDRAW_GIFT) return withdraw(x, args);
    return refuse('unknown bootstrap method');
  }

  // req: PEER-EXP-2
  function deposit(x: SessionInfo, args: ValueList): Value {
    const id = args[1];
    const gift = args[2];
    if (args.length !== 3 || !(id instanceof Uint8Array) || id.length > MAX_GIFT_ID_LENGTH || !(gift instanceof Ref)) {
      return refuse('bad deposit-gift arguments');
    }
    const key = bytesKey(id);
    if (x.gifts.has(key)) return refuse('gift id in use');
    const w = x.waiting.get(key);
    if (w !== undefined) {
      x.waiting.delete(key);
      if (isWaiting(w)) {
        vat.resolve(w.resolver, gift); // req: PEER-EXP-4 — a waiting withdrawal is settled by the deposit
        return VOID;
      }
    }
    x.gifts.set(key, gift);
    return VOID;
  }

  // req: PEER-EXP-3
  function withdraw(x: SessionInfo, args: ValueList): Value {
    const env = args[1];
    if (args.length !== 2 || !isReceiveEnvelope(env)) return refuse('bad withdraw-gift arguments');
    const receive = env.signed;
    const give = receive.signedGive.signed;
    const xs = x.session!;
    if (!bytesEqual(receive.receivingSession, xs.sessionId)) return refuse('wrong receiving session');
    if (!bytesEqual(receive.receivingSide, x.peerPublicId)) return refuse('wrong receiving side');
    if (!safeVerify(give.receiverKey, env)) return refuse('bad handoff-receive signature');
    const g = establishedById.get(bytesKey(give.session));
    if (g === undefined || g.ended) return refuse('unknown gifter session');
    const gs = g.session!;
    if (!bytesEqual(give.gifterSide, g.peerPublicId)) return refuse('wrong gifter side');
    if (!safeVerify(gs.peerPublicKey, receive.signedGive)) return refuse('bad handoff-give signature');
    // req: PEER-EXP-5 — a count is used only by a withdrawal that passes every check
    if (x.usedCounts.has(receive.handoffCount)) return refuse('handoff count reused');
    const key = bytesKey(give.giftId);
    const prior = g.waiting.get(key);
    if (prior !== undefined) {
      if (isWaiting(prior)) return refuse('gift already claimed');
      g.waiting.delete(key);
    }
    // req: PEER-EXP-4
    x.usedCounts.add(receive.handoffCount);
    const held = g.gifts.get(key);
    if (held !== undefined) {
      g.gifts.delete(key);
      return held;
    }
    const p = vat.makePromise();
    g.waiting.set(key, { resolver: p.resolver, recv: x });
    return p.promise;
  }

  // ---------- The Peer ----------

  return {
    vat,
    location,
    accept(link: Link): Connection {
      if (closed) {
        link.close(); // req: PEER-CLOSE-2
        return makeConnection(undefined, undefined);
      }
      // req: PEER-CONN-1
      return makeConnection(undefined, openOn(link, undefined));
    },
    // req: PEER-REF-1
    register(swissNum: Uint8Array, ref: Ref | undefined): void {
      const key = bytesKey(swissNum);
      if (ref === undefined) swiss.delete(key);
      else swiss.set(key, ref);
    },
    enliven(sturdyRef: SturdyRef): Ref {
      // req: PEER-REF-3
      if (closed) return madeBroken(err(closeReason));
      if (samePeer(sturdyRef.peer, location)) {
        const ref = swiss.get(bytesKey(sturdyRef.swissNum));
        if (ref === undefined) return madeBroken(err('unknown swiss number'));
        const p = vat.makePromise();
        vat.resolve(p.resolver, ref);
        return p.promise;
      }
      // req: PEER-REF-2
      const p = vat.makePromise();
      const swissNum = sturdyRef.swissNum;
      find(sturdyRef.peer, {
        run(s: Session): void {
          const q = vat.send(s.bootstrap(), [FETCH, swissNum], { answer: true });
          if (q !== undefined) vat.resolve(p.resolver, q);
        },
        fail(reason: Value): void { vat.breakPromise(p.resolver, reason); },
      });
      return p.promise;
    },
    // req: PEER-CLOSE-1
    close(reason: string): void {
      if (closed) return;
      closed = true;
      closeReason = reason;
      const dials = [...pendingDials.values()];
      pendingDials.clear();
      for (const d of dials) d.pending = false;
      for (const s of [...vat.sessions]) {
        if (infos.has(s) && s.state !== 'ended') s.abort(reason);
      }
      const reasonValue = err(reason);
      for (const d of dials) {
        const requests = d.requests.splice(0, d.requests.length);
        for (const r of requests) r.fail(reasonValue);
      }
    },
  };
}
