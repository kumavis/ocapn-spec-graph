// Throwaway transcription of the peer node's requirements, on the session transcription ref2.ts
// (used as a library through the session Contract) and the generated dependency units.
import { createVat, Ref } from './ref.ts';
import { symbol, record } from '/home/user/ocapn-spec-graph/ocapn/gen/syrup/index.ts';
import { samePeer, peerKey } from '/home/user/ocapn-spec-graph/ocapn/gen/locators/index.ts';
import { generateKeyPair, generateGiftId, publicId } from '/home/user/ocapn-spec-graph/ocapn/gen/crypto/index.ts';
import { signEnvelope, verifyEnvelope, MAX_GIFT_ID_LENGTH } from '/home/user/ocapn-spec-graph/ocapn/gen/messages/index.ts';

const err = (s) => record(symbol('desc:error'), [s]);
const VOID = record(symbol('void'), []);
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const S_FETCH = symbol('fetch');
const S_DEPOSIT = symbol('deposit-gift');
const S_WITHDRAW = symbol('withdraw-gift');

export function createPeer(options) {
  const { location, random, enqueue, dial } = options;
  const recs = new Map();     // Session -> { keyPair, link, dial, nextCount, used: Set, waitingAsReceiver: [] }
  const dials = new Map();    // peerKey -> { locator, actions: [{run, fail}] }
  const swiss = new Map();    // hex -> Ref
  const gifts = new Map();    // Session (gifter) -> Map(hex giftId -> Ref)
  const waiting = new Map();  // Session (gifter) -> Map(hex giftId -> { resolver, X })
  let closedReason;
  const byPeer = new Map();   // peerKey -> established Session
  const bySid = new Map();    // hex(sessionId) -> established Session

  const vat = createVat({ enqueue, exportHook, importHook, ...(options.vatExtra ?? {}) });

  // ---------- sessions ----------
  function open(link, dialRec, extra) {
    const keyPair = generateKeyPair(random);                                  // PEER-KEY-1
    const rec = { keyPair, link, dial: dialRec, nextCount: 0, used: new Set(), asReceiver: [] };
    let S;
    S = vat.openSession({
      keyPair,
      location,
      output: (op) => link.send(op),
      ...(dialRec ? { expectedPeer: dialRec.locator } : {}),
      fetch: (s) => swiss.get(hex(s)),
      bootstrapMethods: (args) => bootstrapMethods(S, args),
      onEstablished: () => established(S),
      onEnd: (reason) => ended(S, reason),
      ...(extra ?? options.sessionExtra ?? {}),
    });
    recs.set(S, rec);
    return S;
  }
  function established(S) {
    const k = peerKey(S.peerLocation);
    byPeer.set(k, S); bySid.set(hex(S.sessionId), S);
    const d = dials.get(k);
    if (d) { dials.delete(k); for (const a of d.actions) a.run(S); }      // PEER-DIAL-4
  }
  function ended(S, reason) {
    const rec = recs.get(S);
    rec.link.close();                                                     // PEER-CONN-4
    if (S.sessionId !== undefined) {
      if (byPeer.get(peerKey(S.peerLocation)) === S) byPeer.delete(peerKey(S.peerLocation));
      bySid.delete(hex(S.sessionId));
    }
    gifts.delete(S);                                                      // PEER-END-1
    for (const [G, key] of rec.asReceiver) { const m = waiting.get(G); if (m && m.get(key)?.X === S) m.delete(key); }
    const w = waiting.get(S); waiting.delete(S);
    const d = rec.dial;
    enqueue(() => {                                                       // PEER-END-2
      if (w) for (const { resolver } of w.values()) vat.breakPromise(resolver, err('gifter session ended'));
      if (d && dials.get(peerKey(d.locator)) === d) {
        dials.delete(peerKey(d.locator));
        for (const a of d.actions) a.fail(err(reason));
      }
    });
  }
  function established1(locator) {
    return byPeer.get(peerKey(locator));
  }
  function findOrDial(locator, action) {
    const S = established1(locator);
    if (S) { action.run(S); return; }
    const k = peerKey(locator);
    const d = dials.get(k);
    if (d) { d.actions.push(action); return; }
    const nd = { locator, actions: [action] };
    dials.set(k, nd);
    dial(locator, makeConnection(nd));
  }
  function makeConnection(dialRec) {
    let S;
    let link;
    let done = false;
    return {
      get session() { return S; },
      opened(l) {
        if (closedReason !== undefined) { l.close(); return; }
        link = l; S = open(l, dialRec);
      },
      failed(reason) {
        if (done) return; done = true;
        if (dials.get(peerKey(dialRec.locator)) === dialRec) {
          dials.delete(peerKey(dialRec.locator));
          for (const a of dialRec.actions) a.fail(err(reason));
        }
      },
      receive(op) { if (S) S.receive(op); },
      receiveInvalid(e) { if (S) S.receiveInvalid(e); },
      closed() { if (S) S.disconnected(); },
    };
  }

  // ---------- handoffs ----------
  function exportHook(ref, T, S) {                                        // PEER-GIFT-*
    const t = recs.get(T);
    const giftId = generateGiftId(random);
    vat.send(T.bootstrap(), [S_DEPOSIT, giftId, ref]);
    return signEnvelope(t.keyPair.privateKey, {
      type: 'desc:handoff-give', receiverKey: S.peerPublicKey, exporterLocation: T.peerLocation,
      session: T.sessionId, gifterSide: publicId(t.keyPair.publicKey), giftId,
    });
  }
  function importHook(desc, S) {
    if (desc.type !== 'desc:sig-envelope' || desc.signed.type !== 'desc:handoff-give') return undefined;
    const p = vat.makePromise();
    enqueue(() => handoffTurn(p.resolver, desc, S));
    return p.promise;
  }
  function handoffTurn(resolver, env, S) {
    const give = env.signed;
    const rec = recs.get(S);
    if (closedReason !== undefined) { vat.breakPromise(resolver, err(closedReason)); return; }
    if (!eq(give.receiverKey, rec.keyPair.publicKey)) { vat.breakPromise(resolver, err('not the receiver')); return; }
    if (samePeer(give.exporterLocation, location)) { vat.breakPromise(resolver, err('exporter is this peer')); return; }
    findOrDial(give.exporterLocation, {
      run: (E) => {
        const e = recs.get(E);
        const n = e.nextCount++;
        const receive = { type: 'desc:handoff-receive', receivingSession: E.sessionId, receivingSide: publicId(e.keyPair.publicKey), handoffCount: n, signedGive: env };
        const q = vat.send(E.bootstrap(), [S_WITHDRAW, signEnvelope(rec.keyPair.privateKey, receive)], { answer: true });
        vat.resolve(resolver, q);
      },
      fail: (reason) => vat.breakPromise(resolver, reason),
    });
  }
  function broken(text) {
    const p = vat.makePromise();
    vat.breakPromise(p.resolver, err(text));
    return p.promise;
  }
  function bootstrapMethods(X, args) {
    const rec = recs.get(X);
    if (args[0] === S_DEPOSIT) {
      if (args.length !== 3 || !(args[1] instanceof Uint8Array) || args[1].length > MAX_GIFT_ID_LENGTH || !(args[2] instanceof Ref)) return broken('bad deposit-gift arguments');
      const key = hex(args[1]);
      const g = gifts.get(X) ?? new Map();
      if (g.has(key)) return broken('gift id in use');
      const w = waiting.get(X);
      const wt = w?.get(key);
      if (wt) { w.delete(key); vat.resolve(wt.resolver, args[2]); return VOID; }
      g.set(key, args[2]); gifts.set(X, g);
      return VOID;
    }
    if (args[0] === S_WITHDRAW) {
      const env = args[1];
      if (args.length !== 2 || env === null || typeof env !== 'object' || env.type !== 'desc:sig-envelope' || env.signed.type !== 'desc:handoff-receive') return broken('bad withdraw-gift arguments');
      const receive = env.signed;
      const give = receive.signedGive.signed;
      if (!eq(receive.receivingSession, X.sessionId)) return broken('wrong receiving session');
      if (!eq(receive.receivingSide, publicId(X.peerPublicKey))) return broken('wrong receiving side');
      if (!verifyEnvelope(give.receiverKey, env)) return broken('bad handoff-receive signature');
      const G = bySid.get(hex(give.session));
      if (!G) return broken('unknown gifter session');
      if (!eq(give.gifterSide, publicId(G.peerPublicKey))) return broken('wrong gifter side');
      if (!verifyEnvelope(G.peerPublicKey, receive.signedGive)) return broken('bad handoff-give signature');
      if (rec.used.has(receive.handoffCount)) return broken('handoff count reused');
      const key = hex(give.giftId);
      const w = waiting.get(G) ?? new Map();
      if (w.has(key)) return broken('gift already claimed');
      rec.used.add(receive.handoffCount);
      const g = gifts.get(G);
      if (g && g.has(key)) { const ref = g.get(key); g.delete(key); return ref; }
      const p = vat.makePromise();
      w.set(key, { resolver: p.resolver, X }); waiting.set(G, w);
      rec.asReceiver.push([G, key]);
      return p.promise;
    }
    return broken('unknown bootstrap method');
  }

  // ---------- the application's surface ----------
  return {
    vat,
    location,
    acceptWith(link, extra) {
      const S = open(link, undefined, extra);
      return { session: S, receive(op) { S.receive(op); }, receiveInvalid(e) { S.receiveInvalid(e); }, closed() { S.disconnected(); } };
    },
    accept(link) {
      if (closedReason !== undefined) {
        link.close();
        return { session: undefined, opened() {}, failed() {}, receive() {}, receiveInvalid() {}, closed() {} };
      }
      const S = open(link, undefined);
      return {
        session: S,
        opened() {}, failed() {},
        receive(op) { S.receive(op); },
        receiveInvalid(e) { S.receiveInvalid(e); },
        closed() { S.disconnected(); },
      };
    },
    register(swissNum, ref) {
      if (ref === undefined) swiss.delete(hex(swissNum)); else swiss.set(hex(swissNum), ref);
    },
    enliven(sr) {
      const p = vat.makePromise();
      if (closedReason !== undefined) { vat.breakPromise(p.resolver, err(closedReason)); return p.promise; }
      if (samePeer(sr.peer, location)) {
        const r = swiss.get(hex(sr.swissNum));
        if (r) vat.resolve(p.resolver, r); else vat.breakPromise(p.resolver, err('unknown swiss number'));
        return p.promise;
      }
      findOrDial(sr.peer, {
        run: (S) => { vat.resolve(p.resolver, vat.send(S.bootstrap(), [S_FETCH, sr.swissNum], { answer: true })); },
        fail: (reason) => vat.breakPromise(p.resolver, reason),
      });
      return p.promise;
    },
    close(reason) {
      if (closedReason !== undefined) return;
      closedReason = reason;
      const pending = [...dials.values()];
      dials.clear();
      for (const S of vat.sessions) S.abort(reason);
      for (const d of pending) for (const a of d.actions) a.fail(err(reason));
    },
  };
}
