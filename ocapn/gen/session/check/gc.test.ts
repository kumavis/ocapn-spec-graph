// Property checks of reference counting and garbage collection against the
// checks' own model of the counts: random sequences, on a vat with two or
// three established sessions, of peer mentions (import descriptors in args,
// as resolveMe, as op:listen resolvers; desc:export in args), application
// releases and sends, peer op:gc-exports (valid and faulty), turns run at
// random points, and sessions ended. Position 0 is counted and collected like
// any other position, in both directions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SyrupValue, SyrupRecord } from '../../syrup/index.ts';
import type { Op } from '../../messages/index.ts';
import { Ref, SessionError } from '../index.ts';
import type { Value, ValueList } from '../index.ts';
import { Rng, Rig, kp, loc, startOf, LOC_S, sym, E, IO, IP, deliver, listen, gcE, abortOp } from './fixtures.ts';
import type { Emitted } from './fixtures.ts';

type Kind = 'desc:import-object' | 'desc:import-promise';
type Key = string;
interface MEntry { pos: number; kind: Kind; wire: number; held: boolean; obl: number; key: Key }
interface MSess {
  ended: boolean;
  imports: Map<number, MEntry>;
  gens: Map<number, number>;
  exports: Map<Key, { pos: number; count: number }>;
  exportAt: Map<number, Key>;
  next: number;
}
interface MTurn { s: number; argKeys: Key[]; listener: MEntry | undefined }

const kindRule = (pos: number): Kind => (pos === 0 || pos % 2 === 1 ? 'desc:import-object' : 'desc:import-promise');
const descOf = (kind: Kind, pos: number): SyrupRecord => (kind === 'desc:import-object' ? IO(pos) : IP(pos));
const flip = (k: Kind): Kind => (k === 'desc:import-object' ? 'desc:import-promise' : 'desc:import-object');
const refType = (k: Kind): string => (k === 'desc:import-object' ? 'import-object' : 'import-promise');

class Fault { readonly code: string; constructor(code: string) { this.code = code; } }

/** The model of one vat: its sessions' import entries and export counts, and the application's Refs. */
class GcModel {
  readonly s: MSess[] = [];
  out: Emitted[] = [];
  released = new Set<Key>();
  appImports: Key[] = [];
  appLocals: Key[] = ['O1', 'O2'];
  turns: MTurn[] = [];
  learned: Key[] = [];
  constructor(n: number) {
    for (let i = 0; i < n; i++) {
      const key = `I${i}.0.0`;
      this.s.push({
        ended: false,
        imports: new Map([[0, { pos: 0, kind: 'desc:import-object', wire: 1, held: true, obl: 0, key }]]),
        gens: new Map([[0, 1]]),
        exports: new Map([[`B${i}`, { pos: 0, count: 1 }]]),
        exportAt: new Map([[0, `B${i}`]]),
        next: 1,
      });
      this.appImports.push(key);
    }
  }
  sess(i: number): MSess { const x = this.s[i]; if (x === undefined) throw new Error('no session'); return x; }
  emit(i: number, op: Op): void { if (!this.sess(i).ended) this.out.push({ s: i, op }); }
  end(i: number): void { this.sess(i).ended = true; }
  fault(i: number, code: string): void { this.emit(i, abortOp(code)); this.end(i); }
  sessionOfKey(k: Key): number { return Number(k.slice(1).split('.')[0]); }
  /** SES-GC-1, SES-GC-2 */
  gc(i: number, e: MEntry): void {
    const S = this.sess(i);
    if (S.ended || e.held || e.obl > 0 || S.imports.get(e.pos) !== e) return;
    S.imports.delete(e.pos);
    this.emit(i, gcE([e.pos], [e.wire]));
  }
  /** SES-IMP-1, SES-IMP-3 */
  count(i: number, kind: Kind, pos: number, held: boolean, obligation: boolean): MEntry {
    const S = this.sess(i);
    let e = S.imports.get(pos);
    if (e === undefined) {
      const g = S.gens.get(pos) ?? 0;
      S.gens.set(pos, g + 1);
      e = { pos, kind, wire: 0, held: false, obl: 0, key: `I${i}.${pos}.${g}` };
      S.imports.set(pos, e);
    }
    e.wire++;
    if (held) { e.held = true; this.released.delete(e.key); }
    if (obligation) e.obl++;
    return e;
  }
  checkKind(i: number, kinds: Map<number, Kind>, kind: Kind, pos: number): void {
    const prior = kinds.get(pos) ?? this.sess(i).imports.get(pos)?.kind;
    if (prior !== undefined && prior !== kind) throw new Fault('IMPORT_KIND');
    kinds.set(pos, kind);
  }
  /** SES-EXP-1: writing a local Ref on session i. */
  write(i: number, key: Key): SyrupRecord {
    const S = this.sess(i);
    const x = S.exports.get(key);
    if (x !== undefined) { x.count++; return IO(x.pos); }
    const pos = key === `B${i}` ? 0 : S.next++;
    S.exports.set(key, { pos, count: 1 });
    S.exportAt.set(pos, key);
    return IO(pos);
  }
  liveKey(k: Key): boolean {
    const i = this.sessionOfKey(k);
    const pos = Number(k.split('.')[1]);
    return this.sess(i).imports.get(pos)?.key === k;
  }
  learn(k: Key): void {
    if (k.startsWith('I')) { if (!this.appImports.includes(k)) this.appImports.push(k); }
    else if (!this.appLocals.includes(k)) this.appLocals.push(k);
  }
}

type Arg = { t: 'imp'; kind: Kind; pos: number } | { t: 'exp'; pos: number } | { t: 'leaf'; v: SyrupValue };

function argToSyrup(a: Arg): SyrupValue {
  if (a.t === 'imp') return descOf(a.kind, a.pos);
  if (a.t === 'exp') return E(a.pos);
  return a.v;
}

function runGc(seed: number, steps: number, stats: Map<string, number>): void {
  const rng = new Rng(seed);
  const n = 2 + rng.int(2);
  const received: Ref[] = [];
  const keep = (args: ValueList): Value => { for (const a of args) if (a instanceof Ref) received.push(a); return true; };
  const rig = new Rig();
  const model = new GcModel(n);
  for (let i = 0; i < n; i++) {
    const S = rig.open({ keyPair: kp(SEED_OF(i)), location: LOC_S, bootstrapMethods: keep });
    S.receive(startOf(PEER_OF(i), loc('peer-' + i), 'gc' + i));
  }
  rig.take();
  const refOf = new Map<Key, Ref>();
  const keyOf = new Map<Ref, Key>();
  const bind = (k: Key, r: Ref, where: string): void => {
    const known = refOf.get(k);
    if (known !== undefined) { assert.equal(r, known, where + ': the same Ref for ' + k + ' (SES-IMP-2)'); return; }
    assert.equal(keyOf.get(r), undefined, where + ': a new Ref for ' + k + ' (SES-IMP-2)');
    refOf.set(k, r); keyOf.set(r, k);
  };
  const O1 = rig.vat.makeObject(keep); const O2 = rig.vat.makeObject(keep);
  bind('O1', O1, 'setup'); bind('O2', O2, 'setup');
  for (let i = 0; i < n; i++) bind(`I${i}.0.0`, rig.session(i).bootstrap(), 'setup');
  const bump = (k: string): void => { stats.set(k, (stats.get(k) ?? 0) + 1); };

  const keyKinds = new Map<Key, Kind>();
  const kindOfKey = (k: Key): Kind => keyKinds.get(k) ?? 'desc:import-object';
  const runTurns = (where: string): void => {
    rig.run();
    for (const t of model.turns) {
      if (model.sess(t.s).ended) continue;
      model.learned.push(...t.argKeys);
      for (const k of t.argKeys) model.learn(k);
      if (t.listener !== undefined) {
        model.emit(t.s, deliver(E(t.listener.pos), [sym('fulfill'), true], false, false));
        t.listener.obl--;
        model.gc(t.s, t.listener);
      }
    }
    model.turns = [];
    assert.equal(received.length, model.learned.length, where + ': Refs the handlers received');
    received.forEach((r, j) => {
      const k = model.learned[j];
      if (k === undefined) return;
      bind(k, r, where);
      assert.equal(r.type, k.startsWith('I') ? refType(kindOfKey(k)) : 'object', where + ': Ref type of ' + k);
    });
    received.length = 0; model.learned = [];
  };

  const pickImportArg = (pos: number, flipP: number): Arg => {
    const k = kindRule(pos);
    return { t: 'imp', kind: rng.chance(flipP) ? flip(k) : k, pos };
  };

  for (let step = 0; step < steps; step++) {
    const i = rng.int(n);
    const S = rig.session(i);
    const M = model.sess(i);
    const where = `seed ${seed} step ${step} session ${i}`;
    const roll = rng.int(100);
    if (roll < 30) {
      // peer delivers to an export of S, with mentions in args and maybe a resolveMe
      const lives = [...M.exportAt.keys()];
      const to = rng.chance(0.95) && lives.length > 0 ? rng.pick(lives) : 50 + rng.int(5);
      const args: Arg[] = [];
      for (let j = rng.int(5); j > 0; j--) {
        const r = rng.int(10);
        if (r < 6) args.push(pickImportArg(rng.int(7), 0.06));
        else if (r < 8) args.push({ t: 'exp', pos: rng.chance(0.95) && lives.length > 0 ? rng.pick(lives) : 60 });
        else args.push({ t: 'leaf', v: rng.chance(0.5) ? 's' : 1n });
      }
      const resolveMe = rng.chance(0.4) ? pickImportArg(1 + rng.int(6), 0.05) : undefined;
      const op = deliver(E(to), args.map(argToSyrup), false, resolveMe === undefined || resolveMe.t !== 'imp' ? false : descOf(resolveMe.kind, resolveMe.pos));
      S.receive(op);
      if (!M.ended) {
        try {
          const kinds = new Map<number, Kind>();
          if (!M.exportAt.has(to)) throw new Fault('UNKNOWN_EXPORT');
          for (const a of args) {
            if (a.t === 'exp' && !M.exportAt.has(a.pos)) throw new Fault('UNKNOWN_EXPORT');
            if (a.t === 'imp') model.checkKind(i, kinds, a.kind, a.pos);
          }
          if (resolveMe !== undefined && resolveMe.t === 'imp') model.checkKind(i, kinds, resolveMe.kind, resolveMe.pos);
          const argKeys: Key[] = [];
          for (const a of args) {
            if (a.t === 'imp') { const e = model.count(i, a.kind, a.pos, true, false); keyKinds.set(e.key, e.kind); argKeys.push(e.key); }
            else if (a.t === 'exp') { const k = M.exportAt.get(a.pos); if (k !== undefined) argKeys.push(k); }
          }
          let listener: MEntry | undefined;
          if (resolveMe !== undefined && resolveMe.t === 'imp') { listener = model.count(i, resolveMe.kind, resolveMe.pos, false, true); keyKinds.set(listener.key, listener.kind); }
          model.turns.push({ s: i, argKeys, listener });
          bump('deliver');
        } catch (x) {
          if (!(x instanceof Fault)) throw x;
          bump('fault:' + x.code);
          model.fault(i, x.code);
        }
      }
    } else if (roll < 42) {
      // peer listens on an export of S
      const lives = [...M.exportAt.keys()];
      const to = rng.chance(0.95) && lives.length > 0 ? rng.pick(lives) : 70;
      const r = pickImportArg(1 + rng.int(6), 0.05);
      if (r.t !== 'imp') continue;
      S.receive(listen(E(to), descOf(r.kind, r.pos)));
      if (!M.ended) {
        const objKey = M.exportAt.get(to);
        if (objKey === undefined) { bump('fault:UNKNOWN_EXPORT'); model.fault(i, 'UNKNOWN_EXPORT'); }
        else {
          try {
            model.checkKind(i, new Map(), r.kind, r.pos);
            const e = model.count(i, r.kind, r.pos, false, true);
            keyKinds.set(e.key, e.kind);
            model.emit(i, deliver(E(r.pos), [sym('fulfill'), model.write(i, objKey)], false, false));
            e.obl--;
            model.gc(i, e);
            bump('listen');
          } catch (x) {
            if (!(x instanceof Fault)) throw x;
            bump('fault:' + x.code);
            model.fault(i, x.code);
          }
        }
      }
    } else if (roll < 55) {
      runTurns(where);
    } else if (roll < 70) {
      // the application releases one of its imports, of any session
      if (model.appImports.length === 0) continue;
      const k = rng.pick(model.appImports);
      const r = refOf.get(k);
      if (r === undefined) continue;
      rig.vat.release(r);
      if (!model.released.has(k)) {
        model.released.add(k);
        const si = model.sessionOfKey(k);
        const e = model.sess(si).imports.get(Number(k.split('.')[1]));
        if (e !== undefined && e.key === k) { e.held = false; model.gc(si, e); bump(k.includes('.0.') ? 'release:pos0' : 'release'); }
      }
    } else if (roll < 85) {
      // the application sends to one of its imports, with local objects and imports as arguments
      if (model.appImports.length === 0) continue;
      const tk = rng.pick(model.appImports);
      const target = refOf.get(tk);
      if (target === undefined) continue;
      const argKeys: Key[] = [];
      for (let j = rng.int(4); j > 0; j--) argKeys.push(rng.chance(0.6) ? rng.pick(model.appLocals) : rng.pick(model.appImports));
      const args: Value[] = argKeys.map((k) => refOf.get(k) ?? 'x');
      let thrown: unknown;
      try { rig.vat.send(target, args); } catch (x) { thrown = x; }
      const firstReleased = [tk, ...argKeys].find((k) => model.released.has(k));
      if (firstReleased !== undefined) {
        assert.ok(thrown instanceof SessionError && thrown.code === 'RELEASED', where + ': RELEASED (SES-API-7)');
        bump('send:RELEASED');
      } else {
        assert.equal(thrown, undefined, where + ': send threw');
        const T = model.sessionOfKey(tk);
        const MT = model.sess(T);
        const passable = model.liveKey(tk) && argKeys.every((k) => !k.startsWith('I') || (model.sessionOfKey(k) === T && model.liveKey(k)));
        if (!MT.ended && passable) {
          const written: SyrupValue[] = argKeys.map((k) => (k.startsWith('I') ? E(Number(k.split('.')[1])) : model.write(T, k)));
          model.emit(T, deliver(E(Number(tk.split('.')[1])), written, false, false));
          bump('send');
        } else bump('send:not-sent');
      }
    } else if (roll < 97) {
      // peer collects exports of S: valid lists mostly, a fault sometimes
      const lives = [...M.exports.values()];
      if (lives.length === 0) continue;
      const pos: number[] = []; const deltas: number[] = [];
      const left = new Map<number, number>(lives.map((x) => [x.pos, x.count]));
      for (let j = 1 + rng.int(3); j > 0; j--) {
        const x = rng.pick(lives);
        const l = left.get(x.pos) ?? 0;
        if (l === 0) continue;
        const d = 1 + rng.int(l);
        pos.push(x.pos); deltas.push(d); left.set(x.pos, l - d);
      }
      const bad = rng.int(20);
      if (bad === 0) { pos.push(80); deltas.push(1); }
      if (bad === 1) { const x = rng.pick(lives); pos.push(x.pos); deltas.push((left.get(x.pos) ?? 0) + 1); }
      if (pos.length === 0) continue;
      S.receive(gcE(pos, deltas));
      if (!M.ended) {
        let code: string | undefined;
        const rem = new Map<number, number>();
        for (let j = 0; j < pos.length && code === undefined; j++) {
          const p = pos[j] ?? -1; const d = deltas[j] ?? 0;
          const k = M.exportAt.get(p);
          if (k === undefined) { code = 'GC_UNKNOWN_EXPORT'; break; }
          const r = rem.get(p) ?? M.exports.get(k)?.count ?? 0;
          if (d > r) code = 'GC_DELTA';
          rem.set(p, r - d);
        }
        if (code !== undefined) { bump('fault:' + code); model.fault(i, code); }
        else {
          pos.forEach((p, j) => {
            const k = M.exportAt.get(p);
            if (k === undefined) return;
            const x = M.exports.get(k);
            if (x === undefined) return;
            x.count -= deltas[j] ?? 0;
            if (x.count === 0) { M.exports.delete(k); M.exportAt.delete(p); bump(p === 0 ? 'gc:export0-removed' : 'gc:export-removed'); }
          });
        }
      }
    } else {
      if (rng.chance(0.5)) S.receive(abortOp('bye')); else S.disconnected();
      model.end(i);
      bump('end');
    }
    assert.deepStrictEqual(rig.take(), model.out, where + ': operations emitted');
    model.out = [];
    for (let j = 0; j < n; j++) {
      assert.equal(rig.session(j).state === 'ended', model.sess(j).ended, where + ': state of session ' + j);
      // SES-GC-4: bootstrap() is the same Ref for the session's life, its entry removed or not
      if (!model.sess(j).ended) assert.equal(rig.session(j).bootstrap(), refOf.get(`I${j}.0.0`), where + ': bootstrap()');
    }
  }
  runTurns(`seed ${seed} end`);
  assert.deepStrictEqual(rig.take(), model.out, `seed ${seed} end: operations emitted`);
}

const SEED_OF = (i: number): number => 21 + i;
const PEER_OF = (i: number): number => 31 + i;

test('SES-GC-1, SES-GC-2, SES-GC-3, SES-GC-4, SES-GC-5, SES-GC-6, SES-IMP-1, SES-IMP-2, SES-IMP-3, SES-EXP-1, SES-EXP-2, SES-REL-1: random mentions, releases and op:gc-exports in both directions, position 0 included (model of the counts)', () => {
  const stats = new Map<string, number>();
  for (let seed = 1; seed <= 250; seed++) runGc(seed, 60, stats);
  for (const k of ['deliver', 'listen', 'release', 'release:pos0', 'send', 'send:RELEASED', 'send:not-sent', 'gc:export-removed', 'gc:export0-removed',
    'fault:UNKNOWN_EXPORT', 'fault:IMPORT_KIND', 'fault:GC_DELTA', 'fault:GC_UNKNOWN_EXPORT', 'end']) {
    assert.ok((stats.get(k) ?? 0) > 0, 'never exercised: ' + k);
  }
});
