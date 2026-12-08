// The peer: owns one vat, opens a session per connection, finds or dials the session with a
// peer, serves and enlivens sturdyrefs, and performs third-party handoffs as Gifter, Receiver
// and Exporter (spec/nodes/peer.md).
import { createVat, Ref } from '../session/index.ts';
import type {
  HandoffDesc, Session, SessionOptions, Value, ValueList, ValueRecord, Vat, VatOptions,
} from '../session/index.ts';
import { MAX_GIFT_ID_LENGTH, signEnvelope, verifyEnvelope } from '../messages/index.ts';
import type {
  DescHandoffGive, DescHandoffReceive, DescSigEnvelope, Op,
} from '../messages/index.ts';
import { generateGiftId, generateKeyPair, publicId } from '../crypto/index.ts';
import type { KeyPair } from '../crypto/index.ts';
import { peerKey, samePeer } from '../locators/index.ts';
import type { PeerLocator, SturdyRef } from '../locators/index.ts';
import { record, symbol } from '../syrup/index.ts';
import { bytesEqual, bytesKey } from './bytes.ts';
import type { Connection, Link, Peer, PeerOptions } from './index.ts';

const FETCH = symbol('fetch');
const DEPOSIT = symbol('deposit-gift');
const WITHDRAW = symbol('withdraw-gift');

/** `err(s)`: the record `record(symbol('desc:error'), [s])` (Contract, Values). */
function err(s: string): ValueRecord {
  return record(symbol('desc:error'), [s]);
}

/** `VOID`: the record `record(symbol('void'), [])` a deposit answers (Contract, Values). */
const VOID: ValueRecord = record(symbol('void'), []);

/** A fetch or a withdrawal waiting for a session with its peer. */
interface Request {
  /** Runs the request on the established session `s`. */
  readonly run: (s: Session) => void;
  /** Fails the request with `reason`. */
  readonly fail: (reason: Value) => void;
}

interface Dial {
  readonly locator: PeerLocator;
  /** peerKey(locator): equal for two locators that name the same peer. */
  readonly key: string;
  requests: Request[];
  pending: boolean;
}

/** A withdrawal waiting for its gift under (gifter, key). */
interface Waiting {
  readonly resolver: Ref;
  readonly gifter: SessionInfo;
  readonly key: string;
  readonly receivedOn: SessionInfo;
}

/** What this unit holds for one session it opened. */
interface SessionInfo {
  session: Session | undefined;
  /** Opening order: the order of the session in `vat.sessions`. */
  readonly seq: number;
  /** K(S) (PEER-KEY-1), known after S ends. */
  readonly keyPair: KeyPair;
  /** publicId(K(S).publicKey). */
  readonly ownPublicId: Uint8Array;
  readonly link: Link;
  linkClosed: boolean;
  /** The dial whose connection this session was opened on, if any. */
  readonly dial: Dial | undefined;
  /** Handoff counter (PEER-RCV-3), as the Exporter-side session of a withdrawal. */
  counter: number;
  /** Handoff counts used on this session as the receiving session (PEER-EXP-4). */
  usedCounts: Set<number>;
  /** Gifts held with this session as gifter session, by gift id (PEER-EXP-2). */
  gifts: Map<string, Ref>;
  /** Withdrawals waiting under a key with this session as gifter session, in the order recorded. */
  readonly waiting: Map<string, Waiting>;
  /** Withdrawals waiting that were received on this session. */
  readonly receivedWaiting: Set<Waiting>;
  /** Set when established; kept as they are when the session ends (PEER-END-1). */
  sessionId: Uint8Array | undefined;
  peerPublicKey: Uint8Array | undefined;
  peerPublicId: Uint8Array | undefined;
  idKey: string | undefined;
  peerKeyStr: string | undefined;
  established: boolean;
  ended: boolean;
  kept: boolean;
}

export function createPeer(options: PeerOptions): Peer {
  const location = options.location;
  const random = options.random;
  const enqueue = options.enqueue;
  const dialFn = options.dial;
  const flush = options.flush === true;

  let closed = false;
  let closeReason = '';
  let nextSeq = 0;

  // req: PEER-NQ-1 — every table below is keyed, so a lookup costs O(b + log n)
  /** The swiss-number table (PEER-REF-1). */
  const swiss = new Map<string, Ref>();
  /** Every session this unit opened, to what it holds for it. */
  const infos = new WeakMap<Session, SessionInfo>();
  /** Established sessions by peerKey of their peerLocation. */
  const establishedByPeer = new Map<string, SessionInfo[]>();
  /** Established sessions and sessions kept by PEER-END-1, by Session ID. */
  const byId = new Map<string, SessionInfo>();
  /** Sessions kept by PEER-END-1. */
  const kept = new Set<SessionInfo>();
  /** Pending dials by peerKey, in creation order. */
  const pending = new Map<string, Dial>();

  const vatOptions: VatOptions = {
    // req: PEER-TURN-1 — the vat's turns and this unit's go to the same options.enqueue, in creation order
    enqueue,
    exportHook,
    importHook,
    ...(options.maxValueDepth === undefined ? {} : { maxValueDepth: options.maxValueDepth }),
  };
  // req: PEER-API-1
  const vat: Vat = createVat(vatOptions);

  function refused(text: string): Ref {
    const p = vat.makePromise();
    vat.breakPromise(p.resolver, err(text));
    return p.promise;
  }

  // ---------- Finding the session with a peer ----------

  function firstEstablished(key: string): Session | undefined {
    const list = establishedByPeer.get(key);
    if (list === undefined) return undefined;
    let best: SessionInfo | undefined;
    for (const info of list) {
      if (info.session !== undefined && info.session.state === 'established'
        && (best === undefined || info.seq < best.seq)) best = info;
    }
    return best?.session;
  }

  // req: PEER-DIAL-1
  function findSession(locator: PeerLocator, request: Request): void {
    const key = peerKey(locator);
    const s = firstEstablished(key);
    if (s !== undefined) {
      request.run(s);
      return;
    }
    const d = pending.get(key);
    if (d !== undefined) {
      d.requests.push(request);
      return;
    }
    const dial: Dial = { locator, key, requests: [request], pending: true };
    const conn = makeConnection(dial);
    pending.set(key, dial);
    dialFn(locator, conn);
  }

  /** Ends a pending dial and fails its requests with `reason`, in order. */
  function endDial(dial: Dial, reason: Value): void {
    dial.pending = false;
    if (pending.get(dial.key) === dial) pending.delete(dial.key);
    const requests = dial.requests;
    dial.requests = [];
    for (const r of requests) r.fail(reason);
  }

  // ---------- Connections and sessions ----------

  // req: PEER-CONN-2
  function openOn(link: Link, dial: Dial | undefined): SessionInfo {
    // req: PEER-KEY-1, PEER-KEY-2 — drawn immediately before openSession, used by this session only
    const keyPair = generateKeyPair(random);
    const info: SessionInfo = {
      session: undefined,
      seq: nextSeq,
      keyPair,
      ownPublicId: publicId(keyPair.publicKey),
      link,
      linkClosed: false,
      dial,
      counter: 0,
      usedCounts: new Set(),
      gifts: new Map(),
      waiting: new Map(),
      receivedWaiting: new Set(),
      sessionId: undefined,
      peerPublicKey: undefined,
      peerPublicId: undefined,
      idKey: undefined,
      peerKeyStr: undefined,
      established: false,
      ended: false,
      kept: false,
    };
    nextSeq += 1;
    const sessionOptions: SessionOptions = {
      keyPair,
      location,
      output: (op: Op) => { link.send(op); },
      ...(dial === undefined ? { accepted: true } : { expectedPeer: dial.locator }),
      fetch: (swissNum: Uint8Array) => swiss.get(bytesKey(swissNum)),
      bootstrapMethods: (args: ValueList) => bootstrapMethod(info, args),
      onEstablished: () => { onEstablished(info); },
      onEnd: () => { onEnd(info); },
      // req: PEER-CONN-6, PEER-ORD-1 — flushing on every session exactly when the peer was created with flush: true
      ...(flush ? { flush: true } : {}),
    };
    const s = vat.openSession(sessionOptions);
    info.session = s;
    infos.set(s, info);
    return info;
  }

  function makeConnection(dial: Dial | undefined): Connection & { setSession(s: Session | undefined): void } {
    let session: Session | undefined;
    return {
      // req: PEER-CONN-3
      get session(): Session | undefined { return session; },
      setSession(s: Session | undefined): void { session = s; },
      // req: PEER-DIAL-2
      opened(link: Link): void {
        if (dial === undefined) return;
        // req: PEER-CLOSE-2
        if (closed) { link.close(); return; }
        if (!dial.pending) { link.close(); return; }
        session = openOn(link, dial).session;
      },
      // req: PEER-DIAL-4
      failed(reason: string): void {
        if (dial === undefined || !dial.pending) return;
        endDial(dial, err(reason));
      },
      // req: PEER-CONN-4
      receive(op: Op): void {
        if (session !== undefined) session.receive(op);
      },
      receiveInvalid(error: unknown): void {
        if (session !== undefined) session.receiveInvalid(error);
      },
      closed(): void {
        if (session !== undefined) session.disconnected();
      },
    };
  }

  // req: PEER-DIAL-3
  function onEstablished(info: SessionInfo): void {
    const s = info.session;
    if (s === undefined || info.established) return;
    info.established = true;
    const sid = s.sessionId;
    const pk = s.peerPublicKey;
    const loc = s.peerLocation;
    if (sid !== undefined) {
      info.sessionId = sid;
      info.idKey = bytesKey(sid);
      byId.set(info.idKey, info);
    }
    if (pk !== undefined) {
      info.peerPublicKey = pk;
      info.peerPublicId = publicId(pk);
    }
    if (loc === undefined) return;
    const key = peerKey(loc);
    info.peerKeyStr = key;
    const list = establishedByPeer.get(key);
    if (list === undefined) establishedByPeer.set(key, [info]); else list.push(info);
    const d = pending.get(key);
    if (d === undefined) return;
    d.pending = false;
    pending.delete(key);
    const requests = d.requests;
    d.requests = [];
    for (const r of requests) r.run(s);
  }

  // req: PEER-END-1
  function onEnd(info: SessionInfo): void {
    if (info.ended) return;
    info.ended = true;
    // req: PEER-CONN-5 — the link is closed once, inside onEnd, whatever the reason
    if (!info.linkClosed) {
      info.linkClosed = true;
      info.link.close();
    }
    if (info.peerKeyStr !== undefined) {
      const list = establishedByPeer.get(info.peerKeyStr);
      if (list !== undefined) {
        const i = list.indexOf(info);
        if (i >= 0) list.splice(i, 1);
        if (list.length === 0) establishedByPeer.delete(info.peerKeyStr);
      }
    }
    if (!closed && info.gifts.size > 0) {
      info.kept = true;
      kept.add(info);
    } else {
      info.gifts = new Map();
      if (info.idKey !== undefined && byId.get(info.idKey) === info) byId.delete(info.idKey);
    }
    for (const w of info.receivedWaiting) {
      if (w.gifter.waiting.get(w.key) === w) w.gifter.waiting.delete(w.key);
    }
    info.receivedWaiting.clear();
    info.usedCounts = new Set();
    info.counter = 0;
    // req: PEER-TURN-1
    enqueue(() => { endTurn(info); });
  }

  // req: PEER-END-2
  function endTurn(info: SessionInfo): void {
    const waiting = [...info.waiting.values()];
    info.waiting.clear();
    for (const w of waiting) w.receivedOn.receivedWaiting.delete(w);
    if (waiting.length > 0) {
      const reason = err('gifter session ended');
      for (const w of waiting) vat.breakPromise(w.resolver, reason);
    }
    const d = info.dial;
    if (d === undefined || !d.pending) return;
    // req: PEER-DIAL-5, PEER-DIAL-7 — a dial whose session lost crossed hellos stays pending
    const r = info.session?.endReason ?? '';
    if (r === 'CROSSED_HELLOS') return;
    endDial(d, err(r));
  }

  // ---------- Gifter ----------

  // req: PEER-GIVE-1, PEER-GIVE-2
  function exportHook(ref: Ref, from: Session, to: Session): HandoffDesc | undefined {
    const t = infos.get(from)!;
    // req: PEER-KEY-2
    const giftId = generateGiftId(random);
    // The deposit is emitted on T during the hook, before the operation carrying the give on S.
    vat.send(from.bootstrap(), [DEPOSIT, giftId, ref]);
    const give: DescHandoffGive = {
      type: 'desc:handoff-give',
      receiverKey: to.peerPublicKey!,
      exporterLocation: from.peerLocation!,
      session: from.sessionId!,
      gifterSide: t.ownPublicId,
      giftId,
    };
    return signEnvelope(t.keyPair.privateKey, give);
  }

  // ---------- Receiver ----------

  // req: PEER-RCV-1
  function importHook(desc: HandoffDesc, s: Session): Value | undefined {
    if (desc.type !== 'desc:sig-envelope') return undefined;
    const give = desc.signed;
    if (give.type !== 'desc:handoff-give') return undefined;
    const d: DescSigEnvelope<DescHandoffGive> = {
      type: 'desc:sig-envelope', signed: give, signature: desc.signature,
    };
    const keyPair = infos.get(s)!.keyPair;
    const p = vat.makePromise();
    // req: PEER-TURN-1
    enqueue(() => { handoffTurn(p.resolver, d, keyPair); });
    return p.promise;
  }

  // req: PEER-RCV-2
  function handoffTurn(resolver: Ref, d: DescSigEnvelope<DescHandoffGive>, keyS: KeyPair): void {
    if (closed) {
      // req: PEER-CLOSE-2
      vat.breakPromise(resolver, err(closeReason));
      return;
    }
    const give = d.signed;
    if (!bytesEqual(give.receiverKey, keyS.publicKey)) {
      vat.breakPromise(resolver, err('not the receiver'));
      return;
    }
    if (samePeer(give.exporterLocation, location)) {
      vat.breakPromise(resolver, err('exporter is this peer'));
      return;
    }
    findSession(give.exporterLocation, {
      // req: PEER-RCV-3, PEER-RCV-4 — the withdraw-gift is sent before p is resolved, so messages
      // waiting in p's queue follow it on E
      run: (e: Session): void => {
        const ei = infos.get(e)!;
        const n = ei.counter;
        ei.counter = n + 1;
        const receive: DescHandoffReceive = {
          type: 'desc:handoff-receive',
          receivingSession: e.sessionId!,
          receivingSide: ei.ownPublicId,
          handoffCount: n,
          signedGive: d,
        };
        const q = vat.send(e.bootstrap(), [WITHDRAW, signEnvelope(keyS.privateKey, receive)], { answer: true });
        if (q !== undefined) vat.resolve(resolver, q);
      },
      fail: (reason: Value): void => { vat.breakPromise(resolver, reason); },
    });
  }

  // ---------- Exporter ----------

  // req: PEER-EXP-1
  function bootstrapMethod(x: SessionInfo, args: ValueList): Value {
    const s = x.session;
    // After X has ended: change no table, use no count.
    if (s === undefined || s.state === 'ended' || x.ended) return refused('session ended');
    const method = args[0];
    if (method === DEPOSIT) return deposit(x, args);
    if (method === WITHDRAW) return withdraw(x, s, args);
    return refused('unknown bootstrap method');
  }

  // req: PEER-EXP-2
  function deposit(x: SessionInfo, args: ValueList): Value {
    const id = args[1];
    const gift = args[2];
    if (args.length !== 3 || !(id instanceof Uint8Array) || id.length > MAX_GIFT_ID_LENGTH
      || !(gift instanceof Ref)) {
      return refused('bad deposit-gift arguments');
    }
    const key = bytesKey(id);
    if (x.gifts.has(key)) return refused('gift id in use');
    const w = x.waiting.get(key);
    if (w !== undefined) {
      x.waiting.delete(key);
      w.receivedOn.receivedWaiting.delete(w);
      vat.resolve(w.resolver, gift);
    } else {
      x.gifts.set(key, gift);
    }
    return VOID;
  }

  function verifies(publicKey: Uint8Array, envelope: DescSigEnvelope): boolean {
    try {
      return verifyEnvelope(publicKey, envelope);
    } catch {
      return false;
    }
  }

  // req: PEER-EXP-3, PEER-EXP-5 — refusals change no table and use no count
  function withdraw(x: SessionInfo, s: Session, args: ValueList): Value {
    const bad = 'bad withdraw-gift arguments';
    if (args.length !== 2) return refused(bad);
    const env = args[1];
    if (env === undefined || typeof env !== 'object' || env instanceof Ref || env instanceof Uint8Array
      || Array.isArray(env) || !('type' in env) || env.type !== 'desc:sig-envelope') {
      return refused(bad);
    }
    const receive = env.signed;
    if (receive.type !== 'desc:handoff-receive') return refused(bad);
    const give = receive.signedGive.signed;
    const sid = s.sessionId;
    if (sid === undefined || !bytesEqual(receive.receivingSession, sid)) {
      return refused('wrong receiving session');
    }
    const peerPk = s.peerPublicKey;
    const xPeerId = x.peerPublicId ?? (peerPk === undefined ? undefined : publicId(peerPk));
    if (xPeerId === undefined || !bytesEqual(receive.receivingSide, xPeerId)) {
      return refused('wrong receiving side');
    }
    if (!verifies(give.receiverKey, env)) return refused('bad handoff-receive signature');
    const g = byId.get(bytesKey(give.session));
    const gEstablished = g !== undefined && !g.ended && g.session !== undefined
      && g.session.state === 'established';
    if (g === undefined || !(gEstablished || g.kept)) return refused('unknown gifter session');
    if (g.peerPublicId === undefined || !bytesEqual(give.gifterSide, g.peerPublicId)) {
      return refused('wrong gifter side');
    }
    if (g.peerPublicKey === undefined || !verifies(g.peerPublicKey, receive.signedGive)) {
      return refused('bad handoff-give signature');
    }
    const n = receive.handoffCount;
    if (x.usedCounts.has(n)) return refused('handoff count reused');
    const key = bytesKey(give.giftId);
    if (g.waiting.has(key)) return refused('gift already claimed');
    const held = g.gifts.get(key);
    if (!gEstablished && held === undefined) return refused('gifter session ended');
    // req: PEER-EXP-4
    x.usedCounts.add(n);
    if (held !== undefined) {
      g.gifts.delete(key);
      if (g.kept && g.gifts.size === 0) dropKept(g);
      return held;
    }
    const p = vat.makePromise();
    const w: Waiting = { resolver: p.resolver, gifter: g, key, receivedOn: x };
    g.waiting.set(key, w);
    x.receivedWaiting.add(w);
    return p.promise;
  }

  function dropKept(g: SessionInfo): void {
    g.kept = false;
    kept.delete(g);
    g.gifts = new Map();
    if (g.idKey !== undefined && byId.get(g.idKey) === g) byId.delete(g.idKey);
  }

  // ---------- Peer ----------

  return {
    vat,
    location,

    // req: PEER-CONN-1
    accept(link: Link): Connection {
      const conn = makeConnection(undefined);
      // req: PEER-CLOSE-2
      if (closed) {
        link.close();
        return conn;
      }
      conn.setSession(openOn(link, undefined).session);
      return conn;
    },

    // req: PEER-REF-1
    register(swissNum: Uint8Array, ref: Ref | undefined): void {
      const key = bytesKey(swissNum);
      if (ref === undefined) swiss.delete(key); else swiss.set(key, ref);
    },

    enliven(sturdyRef: SturdyRef): Ref {
      const p = vat.makePromise();
      // req: PEER-REF-3
      if (closed) {
        vat.breakPromise(p.resolver, err(closeReason));
        return p.promise;
      }
      if (samePeer(sturdyRef.peer, location)) {
        const ref = swiss.get(bytesKey(sturdyRef.swissNum));
        if (ref === undefined) vat.breakPromise(p.resolver, err('unknown swiss number'));
        else vat.resolve(p.resolver, ref);
        return p.promise;
      }
      // req: PEER-REF-2
      const swissNum = new Uint8Array(sturdyRef.swissNum);
      findSession(sturdyRef.peer, {
        run: (s: Session): void => {
          // req: PEER-DIAL-6 — run once; a later end of s breaks the question, not this request
          const q = vat.send(s.bootstrap(), [FETCH, swissNum], { answer: true });
          if (q !== undefined) vat.resolve(p.resolver, q);
        },
        fail: (reason: Value): void => { vat.breakPromise(p.resolver, reason); },
      });
      return p.promise;
    },

    // req: PEER-CLOSE-1
    close(reason: string): void {
      if (closed) return;
      closed = true;
      closeReason = reason;
      const dials = [...pending.values()];
      for (const d of dials) d.pending = false;
      pending.clear();
      for (const s of [...vat.sessions]) {
        if (s.state !== 'ended') s.abort(reason);
      }
      for (const g of [...kept]) dropKept(g);
      const e = err(reason);
      for (const d of dials) {
        const requests = d.requests;
        d.requests = [];
        for (const r of requests) r.fail(e);
      }
    },
  };
}
