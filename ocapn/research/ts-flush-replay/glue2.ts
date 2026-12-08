// Throwaway TCP glue: one vat of the revised transcription served on tcp-testing-only, with the
// suite's fixtures, a sturdyref enlivener (finds or dials the peer), and a minimal third-party
// handoff layer built only on the node's Contract (hooks, bootstrapMethods, sessions).
import net from 'node:net';
import { createVat, Ref } from './ref2.ts';
import { frame, createFrameDecoder, signEnvelope, verifyEnvelope } from '../../../../../../home/user/ocapn-spec-graph/ocapn/gen/messages/index.ts';
import { peerLocator, samePeer, sturdyRefFromSyrup } from '../../../../../../home/user/ocapn-spec-graph/ocapn/gen/locators/index.ts';
import { generateKeyPair, publicId, generateGiftId } from '../../../../../../home/user/ocapn-spec-graph/ocapn/gen/crypto/index.ts';

const port = Number(process.argv[2] ?? 22046);
const handoffs = process.argv[3] !== 'nohandoff';
const location = peerLocator('tcp-testing-only', 'a2ef69ddd5f84840970612ff660f5058', [['host', '127.0.0.1'], ['port', String(port)]]);
const sym = (s) => Symbol.for(s);
const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const hexOf = (b) => Buffer.from(b).toString('hex');
const log = (...a) => { if (process.env.GLUE_LOG) console.log(...a); };

const turns = [];
let draining = false;
const drain = () => { if (draining) return; draining = true; try { while (turns.length) turns.shift()(); } finally { draining = false; } };

const keys = new Map();      // Session -> KeyPair
const counters = new Map();  // Session -> next handoff-count
const gifts = new Map();     // `${gifter session id}:${gifter side}:${gift id}` -> Ref
const waiting = new Map();   // same key -> resolver
const usedCounts = new Map(); // Session -> Set of handoff counts
const whenUp = new Map();     // Session -> [fn]

const V = createVat({
  enqueue: (t) => turns.push(t),
  exportHook: handoffs ? (ref, from, to) => {
    const giftId = generateGiftId();
    V.send(from.bootstrap(), [sym('deposit-gift'), giftId, ref]);
    const kp = keys.get(from);
    return signEnvelope(kp.privateKey, {
      type: 'desc:handoff-give', receiverKey: to.peerPublicKey, exporterLocation: from.peerLocation,
      session: from.sessionId, gifterSide: publicId(kp.publicKey), giftId,
    });
  } : undefined,
  importHook: handoffs ? (desc, session) => {
    if (desc.type !== 'desc:sig-envelope' || desc.signed.type !== 'desc:handoff-give') return undefined;
    const give = desc.signed;
    if (!eq(give.receiverKey, keys.get(session).publicKey)) return undefined;
    const withdraw = (E) => {
      const n = counters.get(E) ?? 0; counters.set(E, n + 1);
      const receive = { type: 'desc:handoff-receive', receivingSession: E.sessionId, receivingSide: publicId(keys.get(E).publicKey), handoffCount: n, signedGive: desc };
      return V.send(E.bootstrap(), [sym('withdraw-gift'), signEnvelope(keys.get(session).privateKey, receive)], { answer: true });
    };
    const E = V.sessions.find((s) => s.state === 'established' && samePeer(s.peerLocation, give.exporterLocation));
    if (E) return withdraw(E);
    const p = V.makePromise();
    connect(give.exporterLocation, (E2) => V.resolve(p.resolver, withdraw(E2)));
    return p.promise;
  } : undefined,
});

function bootstrapMethodsFor(getSession) {
  return (args) => {
    const X = getSession();
    if (args[0] === sym('deposit-gift') && args.length === 3 && args[1] instanceof Uint8Array && args[2] instanceof Ref) {
      const key = `${hexOf(X.sessionId)}:${hexOf(publicId(X.peerPublicKey))}:${hexOf(args[1])}`;
      const w = waiting.get(key);
      if (w) { waiting.delete(key); V.resolve(w, args[2]); } else gifts.set(key, args[2]);
      return true;
    }
    if (args[0] === sym('withdraw-gift') && args.length === 2 && args[1]?.type === 'desc:sig-envelope' && args[1].signed.type === 'desc:handoff-receive') {
      const env = args[1], receive = env.signed, signedGive = receive.signedGive, give = signedGive.signed;
      if (!verifyEnvelope(give.receiverKey, env)) throw new Error('bad receive signature');
      const G = V.sessions.find((s) => s.sessionId && eq(s.sessionId, give.session) && eq(publicId(s.peerPublicKey), give.gifterSide));
      if (!G || !verifyEnvelope(G.peerPublicKey, signedGive)) throw new Error('bad give');
      if (!eq(receive.receivingSession, X.sessionId) || !eq(receive.receivingSide, publicId(X.peerPublicKey))) throw new Error('wrong session');
      const used = usedCounts.get(X) ?? new Set(); usedCounts.set(X, used);
      if (used.has(receive.handoffCount)) throw new Error('count reused');
      used.add(receive.handoffCount);
      const key = `${hexOf(give.session)}:${hexOf(give.gifterSide)}:${hexOf(give.giftId)}`;
      const g = gifts.get(key);
      if (g) { gifts.delete(key); return g; }
      const p = V.makePromise(); waiting.set(key, p.resolver); return p.promise;
    }
    throw new Error('unknown bootstrap method');
  };
}

const fixtures = new Map();
const factory = V.makeObject((args) => {
  const s = args[0];
  if (Array.isArray(s) && s.length === 2 && typeof s[0] === 'symbol' && typeof s[1] === 'symbol') {
    const text = `Vroom! I am a ${Symbol.keyFor(s[0])} ${Symbol.keyFor(s[1])} car!`;
    return V.makeObject(() => text);
  }
  throw new Error('bad car');
});
fixtures.set('JadQ0++RzsD4M+40uLxTWVaVqM10DcBJ', V.makeObject(() => factory));
fixtures.set('IO58l1laTyhcrgDKbEzFOO32MDd6zE5w', V.makeObject((args) => { for (const a of args) if (a instanceof Ref) V.release(a); return args; }));
fixtures.set('VMDDd1voKWarCe2GvgLbxbVFysNzRPzx', V.makeObject((args) => { const q = V.send(args[0], ['Hello'], { answer: true }); V.release(q); V.release(args[0]); return true; }));
fixtures.set('IokCxYmMj04nos2JN1TDoY1bT8dXh6Lr', V.makeObject(() => { const p = V.makePromise(); return [p.promise, p.resolver]; }));
fixtures.set('gi02I1qghIwPiKGKleCQAOhpy3ZtYRpB', V.makeObject((args) => {
  const sr = sturdyRefFromSyrup(args[0]);
  const fetchOn = (E) => V.send(E.bootstrap(), [sym('fetch'), sr.swissNum], { answer: true });
  const E = V.sessions.find((s) => s.state === 'established' && samePeer(s.peerLocation, sr.peer));
  if (E) return fetchOn(E);
  const p = V.makePromise();
  connect(sr.peer, (E2) => V.resolve(p.resolver, fetchOn(E2)));
  return p.promise;
}));
const fetch = (swiss) => fixtures.get(Buffer.from(swiss).toString('latin1'));

function attach(sock, expectedPeer, onUp) {
  const kp = generateKeyPair();
  let S;
  S = V.openSession({
    keyPair: kp, location, expectedPeer, fetch,
    bootstrapMethods: handoffs ? bootstrapMethodsFor(() => S) : undefined,
    output: (op) => { log('>', op.type); if (!sock.destroyed) sock.write(frame(op)); },
    onEstablished: () => { log('established'); if (onUp) onUp(S); },
    onEnd: (r) => { log('end', r); setImmediate(() => sock.end()); },
  });
  keys.set(S, kp);
  const dec = createFrameDecoder((op) => { log('<', op.type); S.receive(op); drain(); });
  sock.on('data', (chunk) => { try { dec.push(chunk); } catch (e) { S.receiveInvalid(e); } drain(); });
  sock.on('close', () => { S.disconnected(); drain(); });
  sock.on('error', () => {});
  drain();
  return S;
}
function connect(peer, onUp) {
  const hints = new Map(peer.hints || []);
  const sock = net.connect(Number(hints.get('port')), hints.get('host'), () => { attach(sock, peer, (S) => { onUp(S); drain(); }); });
  sock.on('error', () => {});
}
net.createServer((sock) => { attach(sock, undefined, undefined); }).listen(port, '127.0.0.1', () => console.log('listening', port));
