// The peer: one vat, its sessions over links, dials, sturdyrefs and the three handoff roles.
import { createVat, Ref } from '../session/index.ts';
import type { Vat, Session, SessionOptions, Value, ValueList, HandoffDesc } from '../session/index.ts';
import { generateKeyPair, generateGiftId, publicId } from '../crypto/index.ts';
import type { KeyPair } from '../crypto/index.ts';
import { signEnvelope, verifyEnvelope, MAX_GIFT_ID_LENGTH } from '../messages/index.ts';
import type { DescSigEnvelope, DescHandoffGive, DescHandoffReceive } from '../messages/index.ts';
import { samePeer, peerKey } from '../locators/index.ts';
import type { PeerLocator, SturdyRef } from '../locators/index.ts';
import { record, symbol } from '../syrup/index.ts';
import { bytesEqual, bytesKey } from './bytes.ts';
import type { Link, Connection, PeerOptions, Peer } from './types.ts';

/** `record(symbol('desc:error'), [s])`, the break reasons this unit makes. */
function err(s: string): Value {
  return record(symbol('desc:error'), [s]);
}

/** `record(symbol('void'), [])`, the value a deposit answers. */
const VOID: Value = record(symbol('void'), []);

/** A fetch or a withdrawal waiting for a session with a peer. */
interface Request {
  run(session: Session): void;
  fail(reason: string): void;
}

interface Dial {
  readonly locator: PeerLocator;
  readonly key: string;
  readonly requests: Request[];
  pending: boolean;
}

/** A withdrawal waiting under (gifter session, gift id). */
interface Waiting {
  readonly resolver: Ref;
  readonly gifter: SessionInfo;
  readonly receivedOn: SessionInfo;
  readonly key: string;
}

/** What this unit keeps for one session it opened. */
interface SessionInfo {
  session: Session | undefined;
  readonly order: number;
  readonly keyPair: KeyPair;
  readonly ownSide: Uint8Array;
  readonly link: Link;
  readonly dial: Dial | undefined;
  /** Set when the session becomes established. */
  peer: { readonly key: string; readonly idKey: string; readonly side: Uint8Array; readonly publicKey: Uint8Array } | undefined;
  counter: number;
  readonly usedCounts: Set<number>;
  /** Gifts held with this session as gifter session, by gift id. */
  readonly gifts: Map<string, Ref>;
  /** Withdrawals waiting under a key with this session as gifter session, in the order received. */
  readonly waiting: Map<string, Waiting>;
  /** Withdrawals waiting that were received on this session. */
  readonly received: Set<Waiting>;
  ended: boolean;
}

function safeVerify(publicKey: Uint8Array, envelope: DescSigEnvelope): boolean {
  try {
    return verifyEnvelope(publicKey, envelope);
  } catch {
    return false;
  }
}

export function createPeer(options: PeerOptions): Peer {
  const location = options.location;
  const random = options.random;
  const enqueue = options.enqueue;
  const dialFn = options.dial;

  let closed = false;
  let closeReason = '';
  let opened = 0;
  // req: PEER-REF-1
  const table = new Map<string, Ref>();
  const infos = new Map<Session, SessionInfo>();
  // req: PEER-NQ-1 (every table below is a Map keyed by a string of O(b) length)
  /** Established sessions of this peer, by peerKey of their peerLocation. */
  const establishedByPeer = new Map<string, Set<SessionInfo>>();
  /** Established sessions of this peer, by their Session ID. */
  const establishedById = new Map<string, SessionInfo>();
  /** Pending dials, by peerKey of their locator, in creation order. */
  const dials = new Map<string, Dial>();

  // req: PEER-API-1
  const vat: Vat = createVat({ enqueue, exportHook, importHook });

  function makeBroken(reason: Value): Ref {
    const p = vat.makePromise();
    vat.breakPromise(p.resolver, reason);
    return p.promise;
  }

  // ---------- Sessions ----------

  // req: PEER-CONN-2
  function openSessionOn(link: Link, dial: Dial | undefined): Session {
    // req: PEER-KEY-1
    const keyPair = generateKeyPair(random);
    opened += 1;
    const info: SessionInfo = {
      session: undefined,
      order: opened,
      keyPair,
      ownSide: publicId(keyPair.publicKey),
      link,
      dial,
      peer: undefined,
      counter: 0,
      usedCounts: new Set(),
      gifts: new Map(),
      waiting: new Map(),
      received: new Set(),
      ended: false,
    };
    const sessionOptions: SessionOptions = {
      keyPair,
      location,
      output: (op) => {
        link.send(op);
      },
      ...(dial !== undefined ? { expectedPeer: dial.locator } : {}),
      fetch: (swissNum) => table.get(bytesKey(swissNum)),
      bootstrapMethods: (args) => bootstrapMethod(info, args),
      onEstablished: () => {
        established(info);
      },
      onEnd: (reason) => {
        ended(info, reason);
      },
    };
    const session = vat.openSession(sessionOptions);
    info.session = session;
    infos.set(session, info);
    return session;
  }

  // req: PEER-DIAL-3
  function established(info: SessionInfo): void {
    const s = info.session!;
    const peerLocation = s.peerLocation!;
    const peerPublicKey = s.peerPublicKey!;
    const key = peerKey(peerLocation);
    info.peer = { key, idKey: bytesKey(s.sessionId!), side: publicId(peerPublicKey), publicKey: peerPublicKey };
    let set = establishedByPeer.get(key);
    if (set === undefined) {
      set = new Set();
      establishedByPeer.set(key, set);
    }
    set.add(info);
    establishedById.set(info.peer.idKey, info);
    const d = dials.get(key);
    if (d !== undefined) {
      endDial(d);
      for (const r of d.requests) r.run(s);
    }
  }

  // req: PEER-END-1
  function ended(info: SessionInfo, reason: string): void {
    info.ended = true;
    // req: PEER-CONN-5
    info.link.close();
    if (info.peer !== undefined) {
      const set = establishedByPeer.get(info.peer.key);
      if (set !== undefined) {
        set.delete(info);
        if (set.size === 0) establishedByPeer.delete(info.peer.key);
      }
      if (establishedById.get(info.peer.idKey) === info) establishedById.delete(info.peer.idKey);
    }
    info.gifts.clear();
    for (const w of info.received) w.gifter.waiting.delete(w.key);
    info.received.clear();
    info.usedCounts.clear();
    info.counter = 0;
    const broken = [...info.waiting.values()];
    info.waiting.clear();
    for (const w of broken) w.receivedOn.received.delete(w);
    // req: PEER-TURN-1
    enqueue(() => {
      endTurn(info, broken, reason);
    });
  }

  // req: PEER-END-2
  function endTurn(info: SessionInfo, broken: readonly Waiting[], reason: string): void {
    for (const w of broken) vat.breakPromise(w.resolver, err('gifter session ended'));
    const d = info.dial;
    // req: PEER-DIAL-5
    if (d !== undefined && d.pending) {
      endDial(d);
      const r = info.session?.endReason ?? reason;
      for (const q of d.requests) q.fail(r);
    }
  }

  // ---------- Connections ----------

  function newConnection(dial: Dial | undefined, initial: Session | undefined): Connection {
    // req: PEER-CONN-3
    let session = initial;
    return {
      get session(): Session | undefined {
        return session;
      },
      opened(link: Link): void {
        if (dial === undefined || session !== undefined) return;
        // req: PEER-CLOSE-2
        if (closed) {
          link.close();
          return;
        }
        // req: PEER-DIAL-2
        session = openSessionOn(link, dial);
      },
      // req: PEER-DIAL-4
      failed(reason: string): void {
        if (dial === undefined || !dial.pending) return;
        endDial(dial);
        for (const r of dial.requests) r.fail(reason);
      },
      // req: PEER-CONN-4
      receive(op): void {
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

  // ---------- Finding the session with a peer ----------

  function endDial(d: Dial): void {
    d.pending = false;
    if (dials.get(d.key) === d) dials.delete(d.key);
  }

  // req: PEER-DIAL-1
  function find(locator: PeerLocator, request: Request): void {
    const key = peerKey(locator);
    const set = establishedByPeer.get(key);
    if (set !== undefined) {
      let best: SessionInfo | undefined;
      for (const i of set) {
        if (i.session !== undefined && i.session.state === 'established' && (best === undefined || i.order < best.order)) best = i;
      }
      if (best !== undefined) {
        request.run(best.session!);
        return;
      }
    }
    const pending = dials.get(key);
    if (pending !== undefined) {
      pending.requests.push(request);
      return;
    }
    const d: Dial = { locator, key, requests: [request], pending: true };
    dials.set(key, d);
    dialFn(locator, newConnection(d, undefined));
  }

  // ---------- Gifter ----------

  // req: PEER-GIVE-1, PEER-GIVE-2, PEER-KEY-2
  function exportHook(ref: Ref, from: Session, to: Session): HandoffDesc | undefined {
    const t = infos.get(from)!;
    const giftId = generateGiftId(random);
    vat.send(from.bootstrap(), [symbol('deposit-gift'), giftId, ref]);
    const give: DescHandoffGive = {
      type: 'desc:handoff-give',
      receiverKey: to.peerPublicKey!,
      exporterLocation: from.peerLocation!,
      session: from.sessionId!,
      gifterSide: t.ownSide,
      giftId,
    };
    return signEnvelope(t.keyPair.privateKey, give);
  }

  // ---------- Receiver ----------

  // req: PEER-RCV-1
  function importHook(desc: HandoffDesc, session: Session): Value | undefined {
    if (desc.type !== 'desc:sig-envelope') return undefined;
    const give = desc.signed;
    if (give.type !== 'desc:handoff-give') return undefined;
    const envelope: DescSigEnvelope<DescHandoffGive> = { type: 'desc:sig-envelope', signed: give, signature: desc.signature };
    const p = vat.makePromise();
    // req: PEER-TURN-1
    enqueue(() => {
      handoffTurn(p.resolver, envelope, session);
    });
    return p.promise;
  }

  // req: PEER-RCV-2
  function handoffTurn(resolver: Ref, envelope: DescSigEnvelope<DescHandoffGive>, s: Session): void {
    const give = envelope.signed;
    if (closed) {
      vat.breakPromise(resolver, err(closeReason));
      return;
    }
    const k = infos.get(s)!;
    if (!bytesEqual(give.receiverKey, k.keyPair.publicKey)) {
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
        const n = ei.counter;
        ei.counter = n + 1;
        const receive: DescHandoffReceive = {
          type: 'desc:handoff-receive',
          receivingSession: e.sessionId!,
          receivingSide: ei.ownSide,
          handoffCount: n,
          signedGive: envelope,
        };
        const q = vat.send(e.bootstrap(), [symbol('withdraw-gift'), signEnvelope(k.keyPair.privateKey, receive)], { answer: true });
        if (q !== undefined) vat.resolve(resolver, q);
      },
      fail(r: string): void {
        vat.breakPromise(resolver, err(r));
      },
    });
  }

  // ---------- Exporter ----------

  // req: PEER-EXP-1
  function bootstrapMethod(x: SessionInfo, args: ValueList): Value {
    const method = args[0];
    if (method === symbol('deposit-gift')) return deposit(x, args);
    if (method === symbol('withdraw-gift')) return withdraw(x, args);
    return makeBroken(err('unknown bootstrap method'));
  }

  // req: PEER-EXP-2
  function deposit(x: SessionInfo, args: ValueList): Value {
    const id = args[1];
    const gift = args[2];
    if (args.length !== 3 || !(id instanceof Uint8Array) || id.length > MAX_GIFT_ID_LENGTH || !(gift instanceof Ref)) {
      return makeBroken(err('bad deposit-gift arguments'));
    }
    const key = bytesKey(id);
    if (x.gifts.has(key)) return makeBroken(err('gift id in use'));
    const w = x.waiting.get(key);
    if (w !== undefined) {
      x.waiting.delete(key);
      w.receivedOn.received.delete(w);
      vat.resolve(w.resolver, gift);
    } else if (!x.ended) {
      x.gifts.set(key, gift);
    }
    return VOID;
  }

  // req: PEER-EXP-3
  function withdraw(x: SessionInfo, args: ValueList): Value {
    const env = args[1];
    if (
      args.length !== 2 ||
      env === undefined ||
      typeof env !== 'object' ||
      env instanceof Ref ||
      !('type' in env) ||
      env.type !== 'desc:sig-envelope'
    ) {
      return makeBroken(err('bad withdraw-gift arguments'));
    }
    const receive = env.signed;
    if (receive.type !== 'desc:handoff-receive') return makeBroken(err('bad withdraw-gift arguments'));
    const give = receive.signedGive.signed;
    const xs = x.session!;
    const xPeer = x.peer;
    if (xs.sessionId === undefined || !bytesEqual(receive.receivingSession, xs.sessionId)) {
      return makeBroken(err('wrong receiving session'));
    }
    if (xPeer === undefined || !bytesEqual(receive.receivingSide, xPeer.side)) {
      return makeBroken(err('wrong receiving side'));
    }
    if (!safeVerify(give.receiverKey, env)) return makeBroken(err('bad handoff-receive signature'));
    const g = establishedById.get(bytesKey(give.session));
    if (g === undefined || g.peer === undefined) return makeBroken(err('unknown gifter session'));
    if (!bytesEqual(give.gifterSide, g.peer.side)) return makeBroken(err('wrong gifter side'));
    if (!safeVerify(g.peer.publicKey, receive.signedGive)) return makeBroken(err('bad handoff-give signature'));
    if (x.usedCounts.has(receive.handoffCount)) return makeBroken(err('handoff count reused'));
    const key = bytesKey(give.giftId);
    if (g.waiting.has(key)) return makeBroken(err('gift already claimed'));
    // req: PEER-EXP-4, PEER-EXP-5
    x.usedCounts.add(receive.handoffCount);
    const held = g.gifts.get(key);
    if (held !== undefined) {
      g.gifts.delete(key);
      return held;
    }
    const p = vat.makePromise();
    if (!x.ended) {
      const w: Waiting = { resolver: p.resolver, gifter: g, receivedOn: x, key };
      g.waiting.set(key, w);
      x.received.add(w);
    }
    return p.promise;
  }

  // ---------- The Peer ----------

  return {
    vat,
    location,
    accept(link: Link): Connection {
      // req: PEER-CLOSE-2
      if (closed) {
        link.close();
        return newConnection(undefined, undefined);
      }
      // req: PEER-CONN-1
      return newConnection(undefined, openSessionOn(link, undefined));
    },
    register(swissNum: Uint8Array, ref: Ref | undefined): void {
      const key = bytesKey(swissNum);
      if (ref === undefined) table.delete(key);
      else table.set(key, ref);
    },
    enliven(sturdyRef: SturdyRef): Ref {
      // req: PEER-REF-3
      if (closed) return makeBroken(err(closeReason));
      if (samePeer(sturdyRef.peer, location)) {
        const ref = table.get(bytesKey(sturdyRef.swissNum));
        if (ref === undefined) return makeBroken(err('unknown swiss number'));
        const own = vat.makePromise();
        vat.resolve(own.resolver, ref);
        return own.promise;
      }
      // req: PEER-REF-2
      const p = vat.makePromise();
      const swissNum = Uint8Array.from(sturdyRef.swissNum);
      find(sturdyRef.peer, {
        run(s: Session): void {
          const q = vat.send(s.bootstrap(), [symbol('fetch'), swissNum], { answer: true });
          if (q !== undefined) vat.resolve(p.resolver, q);
        },
        fail(r: string): void {
          vat.breakPromise(p.resolver, err(r));
        },
      });
      return p.promise;
    },
    // req: PEER-CLOSE-1
    close(reason: string): void {
      if (closed) return;
      closed = true;
      closeReason = reason;
      const stopped = [...dials.values()];
      for (const d of stopped) d.pending = false;
      dials.clear();
      for (const s of [...vat.sessions]) {
        if (s.state !== 'ended' && infos.has(s)) s.abort(reason);
      }
      for (const d of stopped) {
        for (const r of d.requests) r.fail(reason);
      }
    },
  };
}
