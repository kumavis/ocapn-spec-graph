// Throwaway reference transcription of the revised session node: a vat holding sessions.
// Uses the dependency units only through their contracts.
import { symbol, struct, record } from '/home/user/ocapn-spec-graph/ocapn/gen/syrup/index.ts';
import { samePeer } from '/home/user/ocapn-spec-graph/ocapn/gen/locators/index.ts';
import { publicId, sessionId as sid, comparePublicIds } from '/home/user/ocapn-spec-graph/ocapn/gen/crypto/index.ts';
import {
  buildStartSession, verifyStartSession, descToSyrup, collectDescriptors, MessageError,
} from '/home/user/ocapn-spec-graph/ocapn/gen/messages/index.ts';

const MAX_DEPTH = 1000;
const FULFILL = Symbol.for('fulfill');
const BREAK = Symbol.for('break');
const FETCH = Symbol.for('fetch');
export const err = (s) => record(symbol('desc:error'), [s]);
export const VOID = record(symbol('void'), []);
const HANDOFF = new Set(['desc:sig-envelope', 'desc:handoff-give', 'desc:handoff-receive']);
const PROMISE_KINDS = new Set(['promise', 'import-promise', 'question']);

export class SessionError extends Error {
  constructor(code, message) { super(message); this.code = code; }
  get name() { return 'SessionError'; }
}

const ST = new WeakMap();
const TOKEN = {};
export class Ref {
  constructor(token, type) { if (token !== TOKEN) throw new TypeError('private'); this.type = type; }
}
function mkRef(vat, sess, type, extra = {}) {
  const r = new Ref(TOKEN, type);
  const st = { vat, sess, type, ...extra };
  if (PROMISE_KINDS.has(type)) { st.outcome = undefined; st.waiters = []; if (type === 'promise') st.queue = []; }
  ST.set(r, st);
  return r;
}
const S = (r) => ST.get(r);
function isRef(v) { return v instanceof Ref; }
function kindOf(v) {
  if (isRef(v)) return 'ref';
  if (v instanceof Uint8Array) return 'leaf';
  if (Array.isArray(v)) return 'list';
  if (v !== null && typeof v === 'object') {
    if (v.kind === 'struct') return 'struct';
    if (v.kind === 'record') return 'record';
    if (HANDOFF.has(v.type)) return 'handoff';
  }
  return 'leaf';
}
const kids = (v, k) => (k === 'list' ? v : k === 'struct' ? v.entries.flatMap((e) => [e[0], e[1]]) : [v.label, ...v.fields]);
// Iterative depth-first pre-order walk: f(ref) per Ref; returns max container count on a path,
// over the whole Value.
function walkRefs(v, f) {
  const stack = [[v, 0]];
  let max = 0;
  while (stack.length) {
    const [x, d] = stack.pop();
    const k = kindOf(x);
    if (k === 'ref') { f(x); continue; }
    if (k === 'leaf' || k === 'handoff') continue;
    const nd = d + 1;
    if (nd > max) max = nd;
    const ks = kids(x, k);
    for (let i = ks.length - 1; i >= 0; i--) stack.push([ks[i], nd]);
  }
  return max;
}
function mapValue(v, f) {
  const k = kindOf(v);
  if (k === 'ref' || k === 'handoff') return f(v);
  if (k === 'leaf') return v;
  if (k === 'list') return Object.freeze(v.map((c) => mapValue(c, f)));
  if (k === 'struct') return struct(v.entries.map((e) => [mapValue(e[0], f), mapValue(e[1], f)]));
  return record(mapValue(v.label, f), v.fields.map((c) => mapValue(c, f)));
}
function eqBytes(a, b) { return a.length === b.length && a.every((x, i) => x === b[i]); }
const typedDesc = (rec) => ({ type: Symbol.keyFor(rec.label), position: Number(rec.fields[0]) });

export function createVat(vo) {
  const vat = {};
  const PR = vo.__mode === 'pr277'; // scratch-only control: PR #277's concurrent rule
  const outstanding = []; // this vat's outstanding flush records (for the PR control)
  const sessions = []; // opened, in order

  // ---------- refs ----------
  function walk(r) {
    for (;;) {
      const st = S(r);
      if (PROMISE_KINDS.has(st.type) && st.outcome && st.outcome.k === 'f' && isRef(st.outcome.v)) r = st.outcome.v;
      else return r;
    }
  }
  function classify(x) {
    const st = S(x);
    if (PROMISE_KINDS.has(st.type)) {
      if (!st.outcome) return st.type === 'promise' ? 'WAIT' : 'REMOTE';
      return st.outcome.k === 'b' ? 'BROKEN' : 'DATA';
    }
    return 'OBJECT';
  }
  const isRemote = (x) => { const st = S(x); return st.type === 'import-object' || st.type === 'import-promise' || st.type === 'question'; };
  function settlementOf(r) {
    const x = walk(r);
    const c = classify(x);
    if (c === 'BROKEN') return Object.freeze({ state: 'broken', reason: S(x).outcome.r });
    if (c === 'DATA') return Object.freeze({ state: 'fulfilled', value: S(x).outcome.v });
    if (c === 'OBJECT') return Object.freeze({ state: 'fulfilled', value: x });
    return Object.freeze({ state: 'pending' });
  }
  // live on its own session (entry or answer position live)
  function liveRef(r) {
    const st = S(r);
    if (st.type === 'import-object' || st.type === 'import-promise') return st.sess.imports.get(st.pos)?.ref === r;
    if (st.type === 'question') return st.live;
    return true;
  }

  // ---------- writing a Value on session W ----------
  // returns a writer (() => SyrupValue) or null when not passable on W
  function prepareWrite(W, v) {
    let ok = true;
    const crossing = [];
    const d = walkRefs(v, (r) => {
      if (!ok) return;
      const st = S(r);
      if (st.vat !== vat) { ok = false; return; }
      if (!isRemote(r)) return;
      if (st.sess === W) { if (!liveRef(r)) ok = false; return; }
      if (st.sess.state === 'ended' || !liveRef(r)) { ok = false; return; }
      crossing.push(r);
    });
    if (!ok || d > MAX_DEPTH) return null;
    const descs = [];
    for (const r of crossing) {
      const x = vo.exportHook ? vo.exportHook(r, S(r).sess.api, W.api) : undefined;
      if (x === undefined) return null;
      descs.push(x);
    }
    return () => {
      let i = 0;
      return mapValue(v, (x) => {
        if (!isRef(x)) return descToSyrup(x);
        const st = S(x);
        if (isRemote(x) && st.sess !== W) return descToSyrup(descs[i++]);
        return W.exportRef(x);
      });
    };
  }

  // ---------- promises ----------
  function settle(p, outcome) {
    const st = S(p);
    if (st.outcome) return;
    if (outcome.k === 'f' && isRef(outcome.v) && walk(outcome.v) === p) outcome = { k: 'b', r: err('promise cycle') };
    st.outcome = outcome;
    if (st.type === 'promise') {
      const q = st.queue; st.queue = [];
      for (const m of q) {
        if (outcome.k === 'b') breakAnswer(m, outcome.r);
        else if (isRef(outcome.v)) route(outcome.v, m);
        else breakAnswer(m, err('not a reference'));
      }
    }
    const ws = st.waiters; st.waiters = [];
    for (const w of ws) addWaiter(p, w);
  }
  function breakAnswer(m, r) { if (m.answer) settle(m.answer, { k: 'b', r }); }
  function addWaiter(r, w) {
    if (w.k === 'peer') return w.sess.notifyPeer(r, w.entry);
    return notifyLocal(r, w.fn);
  }
  function notifyLocal(r, fn) {
    const x = walk(r);
    const c = classify(x);
    if (c === 'WAIT' || c === 'REMOTE') {
      const st = S(x);
      st.waiters.push({ k: 'cb', fn });
      if (c === 'REMOTE' && st.type === 'import-promise' && !st.listened && st.sess.state === 'established' && liveRef(x)) {
        st.listened = true;
        st.sess.listenOn(x);
      }
      return;
    }
    const s = settlementOf(x);
    vo.enqueue(() => fn(s));
  }

  // ---------- routing ----------
  function route(target, m) {
    const e = walk(target);
    const st = S(e);
    if (st.prDivert && m.origin !== st.prDivert.holder) return route(st.prDivert.f, m);
    const c = classify(e);
    if (c === 'BROKEN') return breakAnswer(m, st.outcome.r);
    if (c === 'DATA') return breakAnswer(m, err('not a reference'));
    if (c === 'WAIT') { st.queue.push(m); return; }
    if (st.type === 'object' || st.type === 'resolver') { vo.enqueue(() => runDelivery(e, m)); return; }
    routeRemote(e, m);
  }
  function routeRemote(e, m) {
    const T = S(e).sess;
    if (T.state === 'ended') return breakAnswer(m, err(T.endReason));
    if (!liveRef(e)) return breakAnswer(m, err('released reference'));
    const w = prepareWrite(T, m.args);
    if (!w) return breakAnswer(m, err('unpassable value'));
    if (m.answer) settle(m.answer, { k: 'f', v: T.sendQuestion(e, w) });
    else T.sendOnly(e, w);
  }
  function runDelivery(e, m) {
    if (m.origin && m.origin.state === 'ended') return;
    const st = S(e);
    if (st.type === 'resolver' && st.flush) {
      if (!m.flushResponse) return breakAnswer(m, err('bad resolver message'));
      const fr = st.flush;
      fr.sess.notifyPeer(fr.tgt, m.flushResponse, { confirm: true, noWalk: PR });
      if (PR) { for (const q of fr.diverts) { const qs = S(q); const f = qs.prDivert.f; delete qs.prDivert; settle(q, { k: 'f', v: f }); } }
      if (m.answer) settle(m.answer, { k: 'f', v: VOID });
      return;
    }
    if (st.type === 'resolver') {
      const a = m.args;
      const ok = a.length === 2 && (a[0] === FULFILL || a[0] === BREAK);
      if (!ok) return breakAnswer(m, err('bad resolver message'));
      const t = st.target;
      if (!S(t).outcome) settle(t, a[0] === FULFILL ? { k: 'f', v: a[1] } : { k: 'b', r: a[1] });
      if (m.answer) settle(m.answer, { k: 'f', v: VOID });
      return;
    }
    let handler = st.handler;
    if (st.bootstrapOf) {
      const o = st.bootstrapOf.o;
      const a = m.args;
      if (a.length >= 1 && a[0] === FETCH) {
        if (!(a.length === 2 && a[1] instanceof Uint8Array)) return breakAnswer(m, err('bad fetch arguments'));
        let r;
        try { r = o.fetch ? o.fetch(a[1]) : undefined; } catch { return breakAnswer(m, err('handler failed')); }
        if (r === undefined) return breakAnswer(m, err('unknown swiss number'));
        return deliverResult(m, r);
      }
      if (!o.bootstrapMethods) return breakAnswer(m, err('unknown bootstrap method'));
      handler = o.bootstrapMethods;
    }
    let v;
    try { v = handler(m.args); } catch { return breakAnswer(m, err('handler failed')); }
    deliverResult(m, v);
  }
  function deliverResult(m, v) {
    let bad = false;
    const d = walkRefs(v, (r) => { if (S(r).vat !== vat) bad = true; });
    if (bad || d > MAX_DEPTH) return breakAnswer(m, err('unpassable value'));
    if (m.answer) settle(m.answer, { k: 'f', v });
  }

  // ---------- application API ----------
  function checkRef(r) {
    if (S(r).vat !== vat) throw new SessionError('FOREIGN_REF', 'foreign');
    if (S(r).appReleased) throw new SessionError('RELEASED', 'released');
  }
  function checkAppValue(v) {
    let fault;
    const d = walkRefs(v, (r) => {
      if (fault) return;
      if (S(r).vat !== vat) fault = 'FOREIGN_REF';
      else if (S(r).appReleased) fault = 'RELEASED';
    });
    if (fault) throw new SessionError(fault, fault);
    if (d > MAX_DEPTH) throw new SessionError('TOO_DEEP', 'deep');
  }
  vat.makeObject = (handler) => mkRef(vat, null, 'object', { handler });
  vat.makePromise = () => {
    const promise = mkRef(vat, null, 'promise');
    const resolver = mkRef(vat, null, 'resolver', { target: promise });
    return Object.freeze({ promise, resolver });
  };
  function resolveApp(resolver, outcome) {
    checkRef(resolver);
    if (resolver.type !== 'resolver') throw new SessionError('NOT_RESOLVER', 'x');
    checkAppValue(outcome.k === 'f' ? outcome.v : outcome.r);
    if (S(resolver).flush) return;
    const t = S(resolver).target;
    if (!S(t).outcome) settle(t, outcome);
  }
  vat.resolve = (r, v) => resolveApp(r, { k: 'f', v });
  vat.breakPromise = (r, reason) => resolveApp(r, { k: 'b', r: reason });
  vat.send = (target, args, options) => {
    checkRef(target);
    checkAppValue(args);
    const list = Object.freeze([...args]);
    const wantAnswer = options?.answer === true;
    const e = walk(target);
    const c = classify(e);
    if (wantAnswer && !S(e).prDivert && (c === 'REMOTE' || (c === 'OBJECT' && S(e).type === 'import-object'))) {
      const T = S(e).sess;
      if (T.state !== 'ended' && liveRef(e)) {
        const w = prepareWrite(T, list);
        if (w) return T.sendQuestion(e, w);
        const answer = mkRef(vat, null, 'promise');
        settle(answer, { k: 'b', r: err('unpassable value') });
        return answer;
      }
    }
    const answer = wantAnswer ? mkRef(vat, null, 'promise') : null;
    route(target, { args: list, answer, origin: null });
    return answer ?? undefined;
  };
  vat.whenSettled = (r, fn) => { checkRef(r); notifyLocal(r, fn); };
  vat.settlement = (r) => { checkRef(r); return settlementOf(r); };
  vat.release = (r) => {
    if (S(r).vat !== vat) throw new SessionError('FOREIGN_REF', 'x');
    const st = S(r);
    if (st.appReleased) return;
    if (st.type === 'import-object' || st.type === 'import-promise') {
      if (st.pos === 0) return;
      st.appReleased = true;
      const e = st.sess.imports.get(st.pos);
      if (e && e.ref === r) { e.appHeld = false; st.sess.maybeDropImport(e); }
      return;
    }
    if (st.type === 'question') {
      st.appReleased = true;
      if (st.live) { st.live = false; st.sess.emit({ type: 'op:gc-answers', answerPositions: Object.freeze([st.ansPos]) }); }
    }
  };
  Object.defineProperty(vat, 'sessions', { get: () => Object.freeze(sessions.filter((s) => s.state !== 'ended').map((s) => s.api)) });

  // ---------- sessions ----------
  vat.openSession = (o) => {
    const me = { o, state: 'handshaking', endReason: undefined };
    const api = {};
    me.api = api;
    let peerKey, peerLoc, theSid;
    const exportsByPos = new Map();
    const exportPos = new Map();
    let nextExport = 1;
    const imports = new Map();
    me.imports = imports;
    const answers = new Map();
    let nextQuestion = 0;
    const remotePromises = [];
    const bootstrapRef = mkRef(vat, null, 'object', { bootstrapOf: me });

    const emit = (op) => { if (me.state !== 'ended') o.output(op); };
    me.emit = emit;
    me.exportRef = (r) => {
      const st = S(r);
      if (r === bootstrapRef) return record(symbol('desc:import-object'), [0n]);
      if (st.type === 'import-object' || st.type === 'import-promise') return record(symbol('desc:export'), [BigInt(st.pos)]);
      if (st.type === 'question') return record(symbol('desc:answer'), [BigInt(st.ansPos)]);
      let pos = exportPos.get(r);
      if (pos === undefined) { pos = nextExport++; exportPos.set(r, pos); exportsByPos.set(pos, { ref: r, count: 0 }); }
      exportsByPos.get(pos).count += 1;
      return record(symbol(st.type === 'promise' ? 'desc:import-promise' : 'desc:import-object'), [BigInt(pos)]);
    };
    me.sendOnly = (e, w) => {
      emit({ type: 'op:deliver', to: typedDesc(me.exportRef(e)), args: Object.freeze(w()), answerPos: false, resolveMe: false });
    };
    me.sendQuestion = (e, w) => {
      const to = typedDesc(me.exportRef(e));
      const n = nextQuestion++;
      const q = mkRef(vat, me, 'question', { ansPos: n, live: true });
      remotePromises.push(q);
      const wargs = Object.freeze(w());
      const res = mkRef(vat, me, 'resolver', { target: q });
      const rm = typedDesc(me.exportRef(res));
      emit({ type: 'op:deliver', to, args: wargs, answerPos: n, resolveMe: rm });
      return q;
    };
    me.listenOn = (x) => {
      const res = mkRef(vat, me, 'resolver', { target: x });
      emit({ type: 'op:listen', to: { type: 'desc:export', position: S(x).pos }, resolver: typedDesc(me.exportRef(res)), wantsPartial: false });
    };
    me.notifyPeer = (r, entry, opt = {}) => {
      if (me.state === 'ended') return;
      const x = opt.noWalk ? r : walk(r);
      const c = classify(x);
      if (c === 'WAIT' && !opt.confirm) { S(x).waiters.push({ k: 'peer', entry, sess: me }); return; }
      const remoteTarget = S(x).type === 'import-object' || c === 'REMOTE';
      if (!opt.confirm && o.flush === true && entry.pos !== 0 && remoteTarget) { me.sendFlush(entry, x); return; }
      let args;
      if (c === 'WAIT' || opt.noWalk) args = [FULFILL, x];
      else if (c === 'BROKEN') args = [BREAK, S(x).outcome.r];
      else if (c === 'DATA') args = [FULFILL, S(x).outcome.v];
      else args = [FULFILL, x];
      let w = prepareWrite(me, args);
      if (!w) w = prepareWrite(me, [BREAK, err('unpassable value')]);
      emit({ type: 'op:deliver', to: { type: 'desc:export', position: entry.pos }, args: Object.freeze(w()), answerPos: false, resolveMe: false });
      entry.obligations -= 1;
      me.maybeDropImport(entry);
    };
    me.sendFlush = (entry, x) => {
      const fr = { sess: me, tgt: x, outstanding: true, diverts: [] };
      const cc = mkRef(vat, null, 'resolver', { flush: fr });
      const conf = typedDesc(me.exportRef(cc));
      emit({ type: 'op:flush', to: { type: 'desc:export', position: entry.pos }, confirm: conf });
      outstanding.push(fr);
      entry.obligations -= 1;
      me.maybeDropImport(entry);
    };
    me.maybeDropImport = (entry) => {
      if (me.state === 'ended' || entry.pos === 0) return;
      if (entry.obligations === 0 && !entry.appHeld && imports.get(entry.pos) === entry) {
        imports.delete(entry.pos);
        emit({ type: 'op:gc-exports', exportPositions: Object.freeze([entry.pos]), wireDeltas: Object.freeze([entry.wireCount]) });
      }
    };

    function end(reason) {
      me.state = 'ended';
      me.endReason = reason;
      for (const r of remotePromises) {
        const st = S(r);
        if (!st.outcome && !(st.type === 'question' && st.appReleased)) settle(r, { k: 'b', r: err(reason) });
      }
      if (o.onEnd) o.onEnd(reason);
    }
    function protocolAbort(code) { o.output({ type: 'op:abort', reason: code }); end(code); }
    me.abortWith = (reason) => { if (me.state !== 'ended') { o.output({ type: 'op:abort', reason }); end(reason); } };

    function importKindOk(pos, kind, pending) {
      const want = pending.get(pos) ?? imports.get(pos)?.kind ?? (pos === 0 ? 'import-object' : undefined);
      if (want !== undefined && want !== kind) return false;
      pending.set(pos, kind);
      return true;
    }
    function getImport(pos, kind) {
      let e = imports.get(pos);
      if (!e) {
        e = { pos, kind, wireCount: 0, obligations: 0, appHeld: false };
        e.ref = mkRef(vat, me, kind, { pos });
        if (kind === 'import-promise') remotePromises.push(e.ref);
        imports.set(pos, e);
      }
      return e;
    }
    function targetOf(d) {
      if (d.type === 'desc:export') {
        if (d.position === 0) return bootstrapRef;
        const x = exportsByPos.get(d.position);
        return x ? x.ref : 'UNKNOWN_EXPORT';
      }
      return answers.get(d.position) ?? 'UNKNOWN_ANSWER';
    }
    function checkValue(v, pending) {
      let descs;
      try { descs = collectDescriptors(v, { maxDepth: MAX_DEPTH }); } catch (e) { if (e instanceof MessageError) return 'INVALID_MESSAGE'; throw e; }
      for (const d of descs) {
        if (d.type === 'desc:export' || d.type === 'desc:answer') { const t = targetOf(d); if (typeof t === 'string') return t; }
        else if (d.type === 'desc:import-object' || d.type === 'desc:import-promise') {
          if (!importKindOk(d.position, d.type.slice(5), pending)) return 'IMPORT_KIND';
        }
      }
      return undefined;
    }
    function peerBootstrapEntry() {
      let e = imports.get(0);
      if (!e) { e = { pos: 0, kind: 'import-object', wireCount: 0, obligations: 0, appHeld: false, ref: mkRef(vat, me, 'import-object', { pos: 0 }) }; imports.set(0, e); }
      return e;
    }
    function fromWire(v) {
      const conv = (x) => {
        if (!(x && typeof x === 'object' && x.kind === 'record' && typeof x.label === 'symbol')) return undefined;
        const name = Symbol.keyFor(x.label);
        if (name === 'desc:export' || name === 'desc:answer') return targetOf({ type: name, position: Number(x.fields[0]) });
        if (name === 'desc:import-object' || name === 'desc:import-promise') {
          const pos = Number(x.fields[0]);
          if (pos === 0) return peerBootstrapEntry().ref;
          const e = getImport(pos, name.slice(5));
          e.wireCount += 1; e.appHeld = true; S(e.ref).appReleased = false;
          return e.ref;
        }
        if (HANDOFF.has(name)) {
          const d = collectDescriptors(x)[0];
          const r = vo.importHook ? vo.importHook(d, api) : undefined;
          return r === undefined ? d : r;
        }
        return undefined;
      };
      const m = (x) => {
        const c = conv(x);
        if (c !== undefined) return c;
        if (Array.isArray(x)) return Object.freeze(x.map(m));
        if (x && typeof x === 'object' && x.kind === 'struct') return struct(x.entries.map((e) => [m(e[0]), m(e[1])]));
        if (x && typeof x === 'object' && x.kind === 'record') return record(m(x.label), x.fields.map(m));
        return x;
      };
      return m(v);
    }
    function resolverEntry(d) {
      if (d.position === 0) return peerBootstrapEntry();
      const e = getImport(d.position, d.type.slice(5));
      e.wireCount += 1;
      return e;
    }
    function receiveDeliver(op) {
      const pending = new Map();
      const t = targetOf(op.to);
      if (typeof t === 'string') return protocolAbort(t);
      const ve = checkValue(op.args, pending);
      if (ve) return protocolAbort(ve);
      if (op.answerPos !== false && answers.has(op.answerPos)) return protocolAbort('ANSWER_IN_USE');
      if (op.resolveMe !== false && !importKindOk(op.resolveMe.position, op.resolveMe.type.slice(5), pending)) return protocolAbort('IMPORT_KIND');
      const fr = S(t).flush && S(t).flush.sess === me ? S(t).flush : undefined;
      let args, flushResponse;
      if (fr) {
        if (!fr.outstanding) return protocolAbort('FLUSH_ANSWERED');
        const a = op.args;
        const d = a.length === 2 && a[0] === FULFILL && a[1] && typeof a[1] === 'object' && a[1].kind === 'record' && typeof a[1].label === 'symbol'
          && (Symbol.keyFor(a[1].label) === 'desc:import-object' || Symbol.keyFor(a[1].label) === 'desc:import-promise') ? a[1] : undefined;
        if (!d) return protocolAbort('BAD_FLUSH_RESPONSE');
        fr.outstanding = false;
        const oi = outstanding.indexOf(fr); if (oi >= 0) outstanding.splice(oi, 1);
        flushResponse = resolverEntry({ type: Symbol.keyFor(d.label), position: Number(d.fields[0]) });
        flushResponse.obligations += 1;
        args = Object.freeze([FULFILL, flushResponse.ref]);
      } else args = fromWire(op.args);
      let rme;
      if (op.resolveMe !== false) { rme = resolverEntry(op.resolveMe); rme.obligations += 1; }
      let answer = null;
      if (op.answerPos !== false || rme) {
        answer = mkRef(vat, null, 'promise');
        if (op.answerPos !== false) answers.set(op.answerPos, answer);
        if (rme) S(answer).waiters.push({ k: 'peer', entry: rme, sess: me });
      }
      route(t, { args, answer, origin: me, flushResponse });
    }
    function receiveFlush(op) {
      const pending = new Map();
      const t = targetOf(op.to);
      if (typeof t === 'string') return protocolAbort(t);
      if (!(S(t).type === 'resolver' && S(t).target)) return protocolAbort('FLUSH_NOT_RESOLVER');
      if (!importKindOk(op.confirm.position, op.confirm.type.slice(5), pending)) return protocolAbort('IMPORT_KIND');
      const e = resolverEntry(op.confirm); e.obligations += 1;
      vo.enqueue(() => {
        if (me.state === 'ended') return;
        const p = vat.makePromise();
        remotePromises.push(p.promise);
        const q = S(t).target;
        const fr = PR ? outstanding.find((x) => x.tgt === q) : undefined;
        if (fr) { S(q).prDivert = { f: p.promise, holder: fr.sess }; fr.diverts.push(q); }
        else if (!S(q).outcome) settle(q, { k: 'f', v: p.promise });
        me.notifyPeer(p.resolver, e);
      });
    }
    function receiveListen(op) {
      const pending = new Map();
      const t = targetOf(op.to);
      if (typeof t === 'string') return protocolAbort(t);
      if (!importKindOk(op.resolver.position, op.resolver.type.slice(5), pending)) return protocolAbort('IMPORT_KIND');
      const e = resolverEntry(op.resolver); e.obligations += 1;
      me.notifyPeer(t, e);
    }
    function receiveGcExports(op) {
      const left = new Map();
      for (let i = 0; i < op.exportPositions.length; i++) {
        const k = op.exportPositions[i], d = op.wireDeltas[i];
        if (k === 0) continue;
        const x = exportsByPos.get(k);
        if (!x) return protocolAbort('GC_UNKNOWN_EXPORT');
        const c = (left.has(k) ? left.get(k) : x.count) - d;
        if (c < 0) return protocolAbort('GC_DELTA');
        left.set(k, c);
      }
      for (const [k, c] of left) {
        const x = exportsByPos.get(k);
        x.count = c;
        if (c === 0) { exportsByPos.delete(k); exportPos.delete(x.ref); }
      }
    }
    function receiveGcAnswers(op) {
      const seen = new Set();
      for (const n of op.answerPositions) {
        if (!answers.has(n) || seen.has(n)) return protocolAbort('GC_UNKNOWN_ANSWER');
        seen.add(n);
      }
      for (const n of seen) answers.delete(n);
    }
    function receivePipe(op) {
      const t = targetOf(op.receiver);
      if (typeof t === 'string') return protocolAbort(t);
      if (answers.has(op.newAnswerPos)) return protocolAbort('ANSWER_IN_USE');
      const a = mkRef(vat, null, 'promise');
      answers.set(op.newAnswerPos, a);
      settle(a, { k: 'b', r: err('unsupported operation') });
    }
    function receiveStart(op) {
      if (!verifyStartSession(op)) return protocolAbort('BAD_SIGNATURE');
      if (eqBytes(op.sessionPubkey, o.keyPair.publicKey)) return protocolAbort('SAME_KEY');
      if (o.expectedPeer && !samePeer(op.acceptableLocation, o.expectedPeer)) return protocolAbort('WRONG_PEER');
      const others = sessions.filter((s) => s !== me && s.state !== 'ended');
      if (others.some((s) => s.state === 'established' && samePeer(s.api.peerLocation, op.acceptableLocation))) return protocolAbort('DUPLICATE_SESSION');
      for (const s of others) {
        if (s.state === 'handshaking' && s.o.expectedPeer && samePeer(s.o.expectedPeer, op.acceptableLocation)) {
          if (comparePublicIds(publicId(s.o.keyPair.publicKey), publicId(op.sessionPubkey)) === -1) s.abortWith('CROSSED_HELLOS');
          else return protocolAbort('CROSSED_HELLOS');
        }
      }
      peerKey = op.sessionPubkey; peerLoc = op.acceptableLocation;
      theSid = sid(publicId(o.keyPair.publicKey), publicId(peerKey));
      me.state = 'established';
      if (o.onEstablished) o.onEstablished();
    }

    api.receive = (op) => {
      if (me.state === 'ended') return;
      if (me.state === 'handshaking') {
        if (op.type === 'op:abort') return end(op.reason);
        if (op.type !== 'op:start-session') return protocolAbort('NOT_STARTED');
        return receiveStart(op);
      }
      switch (op.type) {
        case 'op:start-session': return protocolAbort('UNEXPECTED_START');
        case 'op:abort': return end(op.reason);
        case 'op:deliver': return receiveDeliver(op);
        case 'op:listen': return receiveListen(op);
        case 'op:gc-exports': return receiveGcExports(op);
        case 'op:gc-answers': return receiveGcAnswers(op);
        case 'op:get': case 'op:index': case 'op:untag': return receivePipe(op);
        case 'op:flush': return receiveFlush(op);
      }
    };
    api.receiveInvalid = () => { if (me.state !== 'ended') protocolAbort('INVALID_MESSAGE'); };
    api.abort = (reason) => me.abortWith(reason);
    api.disconnected = () => { if (me.state !== 'ended') end('disconnected'); };
    api.bootstrap = () => {
      if (me.state === 'handshaking') throw new SessionError('NOT_ESTABLISHED', 'x');
      if (me.state === 'ended') throw new SessionError('ENDED', 'x');
      return peerBootstrapEntry().ref;
    };
    Object.defineProperties(api, {
      state: { get: () => me.state },
      sessionId: { get: () => theSid },
      peerPublicKey: { get: () => peerKey },
      peerLocation: { get: () => peerLoc },
      endReason: { get: () => me.endReason },
    });
    sessions.push(me);
    o.output(buildStartSession(o.keyPair.privateKey, o.location));
    return api;
  };
  return vat;
}
