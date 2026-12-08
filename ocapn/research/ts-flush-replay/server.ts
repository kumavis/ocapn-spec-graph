// TCP glue: one peer (the transcription in peer-ref.ts, on ref2.ts) served over the netlayer unit,
// with the suite's test objects registered under their swiss numbers.
import { randomBytes } from 'node:crypto';
import { listenTcp } from '/home/user/ocapn-spec-graph/ocapn/gen/netlayer-tcp/index.ts';
import { formatUri, sturdyRefFromSyrup } from '/home/user/ocapn-spec-graph/ocapn/gen/locators/index.ts';
import { systemRandom } from '/home/user/ocapn-spec-graph/ocapn/gen/crypto/index.ts';
import { Ref } from './ref.ts';
const PEER = process.env.PEER_MODULE ?? './peer-ref.ts'; const FLUSH_ON = process.env.SESSION_FLUSH === '1';
const { createPeer } = await import(PEER);

const turns = [];
const drain = () => { for (let t = turns.shift(); t !== undefined; t = turns.shift()) t(); };
const linkOf = (conn) => ({ send: (op) => { if (conn.open) conn.send(op); }, close: () => conn.close() });
const handlers = (get) => ({
  onOp: (op) => { get().receive(op); drain(); },
  onFrameError: (e) => { get().receiveInvalid(e); drain(); },
  onClose: (info) => { if (info.reason === 'truncated') get().receiveInvalid(info); else get().closed(); drain(); },
});

const outbound = new Map();
let peer;
const netlayer = await listenTcp(
  { host: '127.0.0.1', port: Number(process.argv[2] ?? 0), designator: randomBytes(16).toString('hex') },
  (conn) => {
    if (conn.outbound) return handlers(() => outbound.get(conn));
    const c = peer.accept(linkOf(conn));
    return handlers(() => c);
  },
);
peer = createPeer({
  sessionExtra: FLUSH_ON ? { flush: true } : {},
  location: netlayer.location,
  random: systemRandom,
  enqueue: (t) => { turns.push(t); },
  dial: (loc, c) => {
    netlayer.connect(loc).then(
      (conn) => { outbound.set(conn, c); c.opened(linkOf(conn)); drain(); },
      (e) => { c.failed(String(e?.code ?? e)); drain(); },
    );
  },
});

// ---------- the suite's test objects ----------
const V = peer.vat;
const sym = (s) => Symbol.for(s);
const refsIn = (v) => (v instanceof Ref ? [v] : Array.isArray(v) ? v.flatMap(refsIn) : []);
const factory = V.makeObject((args) => {
  const s = args[0];
  if (Array.isArray(s) && s.length === 2 && s.every((x) => typeof x === 'symbol')) {
    const text = `Vroom! I am a ${Symbol.keyFor(s[0])} ${Symbol.keyFor(s[1])} car!`;
    return V.makeObject(() => text);
  }
  throw new Error('bad car');
});
const reg = (s, r) => peer.register(new TextEncoder().encode(s), r);
reg('JadQ0++RzsD4M+40uLxTWVaVqM10DcBJ', V.makeObject(() => factory));
reg('IO58l1laTyhcrgDKbEzFOO32MDd6zE5w', V.makeObject((args) => { turns.push(() => { for (const r of refsIn(args)) V.release(r); }); return args; }));
reg('VMDDd1voKWarCe2GvgLbxbVFysNzRPzx', V.makeObject((args) => {
  const target = args[0];
  if (!(target instanceof Ref)) throw new Error('greeter: expected a reference');
  const q = V.send(target, ['Hello'], { answer: true });
  if (q !== undefined) V.whenSettled(q, () => V.release(q));
  V.release(target);
  return true;
}));
reg('IokCxYmMj04nos2JN1TDoY1bT8dXh6Lr', V.makeObject(() => { const p = V.makePromise(); return [p.promise, p.resolver]; }));
reg('gi02I1qghIwPiKGKleCQAOhpy3ZtYRpB', V.makeObject((args) => peer.enliven(sturdyRefFromSyrup(args[0]))));

const stop = () => { peer.close('shutdown'); drain(); void netlayer.close().then(() => process.exit(0)); };
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
console.log(formatUri(netlayer.location));
