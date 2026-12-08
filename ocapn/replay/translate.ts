// Translates a saved model trace into a schedule of the engine scenario and replays it, comparing
// the application deliveries. One model step becomes:
//   AppSend(v, m)    -> app v:m
//   Receive(u, v)    -> recv u>v of the engine operation that stands for the model's wire message
//                       (op:deliver of the same workload message; a fulfil, a confirmation of a
//                       flush, op:listen, op:flush, deposit-gift, withdraw-gift); engine operations
//                       queued before it on u>v that the model's channel does not hold are received
//                       first, each an extra step (a stated difference)
//   Deliver(v)       -> turn v; for an "app" item the turn must deliver the item's message to the
//                       item's object (engine turns that deliver nothing before it are extra steps);
//                       for other items the engine's turn cannot be identified (turns are opaque
//                       closures), so one turn is run and only the queue lengths are compared
//   Listen(v, c)     -> app v:listen(n), the application calling vat.whenSettled on its reference
//                       n, when End(c) of one of its references is c; otherwise no counterpart
//   Terminating      -> nothing
// The translation stops at the first model step that has no counterpart in the engine's state.
import { build, World, describe, stepLabel } from './sched.ts';
import type { Step, Scenario, AppAction, OpSig, Options } from './sched.ts';
import { scenarios, WL } from './workloads.ts';
import { historyDeliveries } from './model.ts';
import type { Trace, ModelStep, Json } from './model.ts';

export interface TranslateResult {
  trace: string; workload: string; flush: boolean;
  status: 'exact' | 'differences' | 'untranslated';
  modelSteps: number; translated: number; engineSteps: number; extraSteps: number;
  differences: string[];
  failure?: { index: number; step: string; why: string };
  schedule: Step[];
  modelDeliveries: [string, string][]; engineDeliveries: [string, string][]; sameDeliveries: boolean;
}

const key = (x: Json) => JSON.stringify(x);
function modelSig(M: Json): OpSig {
  switch (M.op) {
    case 'deliver': return { k: 'deliver', msg: M.msg };
    case 'fulfill': return { k: 'fulfill', confirm: Array.isArray(M.to) && M.to[0] === 'res' && Array.isArray(M.to[2]) && M.to[2][0] === 'fl' };
    case 'listen': return { k: 'listen' };
    case 'flush': return { k: 'flush' };
    case 'deposit': return { k: 'deposit' };
    case 'withdraw': return { k: 'withdraw' };
    default: return { k: 'other' };
  }
}
const sigMatch = (a: OpSig, b: OpSig) => a.k === b.k && (a.k !== 'deliver' || a.msg === b.msg) && (a.k !== 'fulfill' || !!a.confirm === !!b.confirm);
const sigStr = (s: OpSig) => (s.k === 'deliver' ? `deliver ${s.msg}` : s.k === 'fulfill' && s.confirm ? 'fulfill (flush confirmation)' : s.k);
const modelWireStr = (M: Json) => `${sigStr(modelSig(M))}${M.op === 'deliver' || M.op === 'withdraw' ? ` rm=${M.rm[0] === 'none' ? 'none' : 'resolver'}` : ''}`;
export const modelStepStr = (s: ModelStep) =>
  s.action === 'AppSend' ? `AppSend(${s.vat}, ${s.msg})` : s.action === 'Receive' ? `Receive(${s.from}, ${s.to}) of ${modelWireStr(s.wire)}`
  : s.action === 'Deliver' ? `Deliver(${s.vat}) of ${s.item.k}${s.item.k === 'app' ? ` ${s.item.msg} to ${s.item.obj[1]}` : ''}`
  : s.action === 'Listen' ? `Listen(${s.vat}, ${key(s.cell)})` : s.action;

/** The scenario with one more application action per reference: listen(n) calls vat.whenSettled on it. */
function withListens(sc: Scenario, wl: string): Scenario {
  const w = WL[wl]!;
  const extra: AppAction[] = [];
  const names = new Set<string>();
  for (const [m, P] of Object.entries(w.prog)) if (P.answer) names.add(`${P.from}:ans(${m})`);
  for (const v of w.vats) for (const o of w.holds[v] ?? []) names.add(`${v}:${o}`);
  for (const vn of names) {
    const [v, n] = vn.split(':') as [string, string];
    extra.push({ vat: v, id: `listen(${n})`, pre: (W) => W.vats.get(v)!.refs.has(n), run: (W) => { const V = W.vats.get(v)!; V.vat.whenSettled(V.refs.get(n), () => {}); } });
  }
  return { ...sc, app: sc.app.concat(extra) };
}

/** End(cells, c) of the model state. */
function End(cells: Json, c: Json): Json {
  for (let i = 0; i < 100; i++) { const r = cells[key(c)]; if (!r || r.k !== 'fwd') return c; c = r.to; }
  return c;
}

export function translate(trace: Trace, opt: Partial<Options> = {}): TranslateResult {
  const wl = trace.workload;
  const sc = withListens(scenarios[wl]!, wl);
  const W = build(sc, { flush: trace.flush, ...opt });
  const w = WL[wl]!;
  const schedule: Step[] = [];
  const differences: string[] = [];
  const noteOnce = new Set<string>();
  const differ = (k: string, s: string) => { if (!noteOnce.has(k)) { noteOnce.add(k); differences.push(s); } };
  let translated = 0, extra = 0;
  let failure: TranslateResult['failure'];
  const run = (s: Step, isExtra: boolean, why?: string) => {
    W.do(s, sc.app); schedule.push(s);
    if (isExtra) { extra++; differ(`extra:${stepLabel(s)}:${why}`, `extra engine step ${stepLabel(s)}: ${why}`); }
  };
  for (let i = 0; i < trace.steps.length; i++) {
    const ms = trace.steps[i]!;
    const prev = trace.states[i].vars, cur = trace.states[i + 1].vars;
    const fail = (why: string) => { failure = { index: i + 1, step: modelStepStr(ms), why }; };
    if (ms.action === 'Terminating') { translated++; continue; }
    if (ms.action === 'AppSend') {
      const a = sc.app.find((x) => x.id === ms.msg);
      if (!a || W.appDone.has(a.id) || !a.pre(W)) { fail(`the application action ${ms.msg} is not enabled in the engine`); break; }
      run({ k: 'app', vat: ms.vat!, id: ms.msg! }, false);
    } else if (ms.action === 'Listen') {
      const v = ms.vat!;
      const refCell = (n: string): Json => {
        if (n.startsWith('ans(')) return ['q', v, ['m', n.slice(4, -1)]];
        return w.home[n] === v ? ['obj', n] : ['imp', v, w.home[n], ['obj', n]];
      };
      const cand = [...W.vats.get(v)!.refs.keys()].filter((n) => key(End(prev.cells, refCell(n))) === key(ms.cell));
      if (cand.length === 0) { fail(`no application reference of ${v} designates the listened cell ${key(ms.cell)}; the engine listens only on a whenSettled call or by itself`); break; }
      run({ k: 'app', vat: v, id: `listen(${cand[0]})` }, false);
      if (key(refCell(cand[0]!)) !== key(ms.cell)) differ(`listen-${i}`, `step ${i + 1}: Listen on ${key(ms.cell)} translated as whenSettled(${cand[0]}), whose End it is`);
    } else if (ms.action === 'Receive') {
      const u = ms.from!, v = ms.to!;
      const Q = W.chan.get(`${u}>${v}`)!;
      const want = modelSig(ms.wire);
      let j = Q.findIndex((op) => sigMatch(W.sig(u, v, op), want));
      // The model sends some operations inside a receipt (the Receiver's withdraw, ORD-RES-5) that
      // the engine sends from a later turn of the sender: run the sender's turns until it appears.
      while (j < 0 && W.vats.get(u)!.turns.length > 0) {
        const before = W.delivered.length;
        run({ k: 'turn', vat: u }, true, `a turn of ${u} run early, because the model's ${u} sent ${sigStr(want)} on ${u}>${v} in an earlier step and the engine's had not`);
        if (W.delivered.length > before) { fail(`the engine's ${u} has not sent ${sigStr(want)} on ${u}>${v}; it would only after a turn that delivers ${W.delivered.slice(before).map((d) => `${d[1]} to ${d[0]}`).join(', ')} (the model's ${u} sent it earlier, by an option the engine does not take)`); break; }
        j = Q.findIndex((op) => sigMatch(W.sig(u, v, op), want));
      }
      if (failure) break;
      if (j < 0) {
        fail(`the engine has no ${sigStr(want)} queued on ${u}>${v} (engine queue: ${Q.map(describe).join(' | ') || 'empty'}; model channel: ${(prev.chan[key([u, v])] as Json[]).map(modelWireStr).join(' | ')})`);
        break;
      }
      // the engine operations before it must be ones the model's channel does not hold
      const modelQ = (prev.chan[key([u, v])] as Json[]).slice(1).map(modelSig);
      const ahead = Q.slice(0, j).map((op) => W.sig(u, v, op));
      const reordered = ahead.find((s) => modelQ.some((m) => sigMatch(m, s)));
      if (reordered) { fail(`on ${u}>${v} the engine queued ${sigStr(reordered)} before ${sigStr(want)}; the model's channel has them in the other order`); break; }
      for (const s of ahead) run({ k: 'recv', from: u, to: v }, true, `received ${sigStr(s)} on ${u}>${v}, which the model has no counterpart of`);
      const op = Q[0];
      if (ms.wire.op === 'deliver' || ms.wire.op === 'withdraw') {
        const mrm = ms.wire.rm[0] !== 'none', erm = op.resolveMe !== false;
        if (mrm !== erm) differ(`rm-${ms.wire.op}-${ms.wire.msg ?? ''}`, `step ${i + 1}: the model chose ${mrm ? 'a' : 'no'} resolve-me for ${modelWireStr(ms.wire)}, the engine sent ${erm ? 'one' : 'none'}`);
      }
      run({ k: 'recv', from: u, to: v }, false);
    } else if (ms.action === 'Deliver') {
      const v = ms.vat!;
      const V = W.vats.get(v)!;
      if (V.turns.length === 0) {
        if (ms.item.k === 'app') { fail(`the engine has no turn queued at ${v}`); break; }
        differ(`absorbed-${i}`, `step ${i + 1}: ${modelStepStr(ms)} has no engine turn: the engine did that work without a turn of its own, in the receipt or turn that queued the item in the model`);
        translated++;
        continue;
      }
      if (ms.item.k === 'app') {
        const target: [string, string] = [ms.item.obj[1], ms.item.msg];
        let ok = false;
        while (V.turns.length > 0) {
          const before = W.delivered.length;
          W.do({ k: 'turn', vat: v }, sc.app);
          const got = W.delivered.slice(before);
          if (got.some((d) => d[0] === target[0] && d[1] === target[1])) { schedule.push({ k: 'turn', vat: v }); ok = true; break; }
          if (got.length > 0) { schedule.push({ k: 'turn', vat: v }); fail(`the engine's next turn at ${v} delivered ${got.map((d) => `${d[1]} to ${d[0]}`).join(', ')}`); break; }
          schedule.push({ k: 'turn', vat: v }); extra++;
          differ(`extra-turn-${i}`, `step ${i + 1}: an extra engine turn at ${v} that delivers nothing ran before the delivery of ${target[1]}`);
        }
        if (failure) break;
        if (!ok) { fail(`no engine turn at ${v} delivers ${target[1]} to ${target[0]}`); break; }
      } else {
        const before = W.delivered.length;
        run({ k: 'turn', vat: v }, false);
        const got = W.delivered.slice(before);
        if (got.length > 0) { fail(`the model runs a ${ms.item.k} item at ${v}; the engine's turn delivered ${got.map((d) => `${d[1]} to ${d[0]}`).join(', ')}`); break; }
      }
    }
    translated++;
    // queue lengths after the step
    for (const n of W.names) {
      const et = W.vats.get(n)!.turns.length, mt = (cur.runq[n] as Json[]).length;
      if (et !== mt) differ(`runq-${n}`, `after step ${i + 1} (${modelStepStr(ms)}) ${n} has ${et} engine turns queued and ${mt} model run-queue items (first such step for ${n})`);
    }
    for (const [k, Q] of W.chan) {
      const [a, b] = k.split('>');
      const mq = (cur.chan[key([a, b])] as Json[]).map(modelSig);
      const eqs = Q.map((op) => W.sig(a!, b!, op)).filter((s) => s.k !== 'gc');
      if (eqs.length !== mq.length || !eqs.every((s, x) => sigMatch(s, mq[x]!))) {
        differ(`chan-${k}`, `after step ${i + 1} (${modelStepStr(ms)}) ${k} holds [${eqs.map(sigStr).join(', ')}] (engine, gc left out) and [${mq.map(sigStr).join(', ')}] (model) (first such step for ${k})`);
      }
    }
  }
  const modelDeliveries = historyDeliveries(trace.states);
  const engineDeliveries = W.delivered.slice();
  const sameDeliveries = key(modelDeliveries) === key(engineDeliveries);
  const status = failure ? 'untranslated' : extra === 0 && differences.length === 0 && sameDeliveries ? 'exact' : 'differences';
  const r: TranslateResult = {
    trace: trace.file, workload: wl, flush: trace.flush, status, modelSteps: trace.steps.length, translated,
    engineSteps: schedule.length, extraSteps: extra, differences, schedule, modelDeliveries, engineDeliveries, sameDeliveries,
  };
  if (failure) r.failure = failure;
  return r;
}

export const deliveriesStr = (d: [string, string][]) => d.filter(([o]) => o).map(([o, m]) => `${m}>${o}`).join(' ') || '-';
export type { World };
