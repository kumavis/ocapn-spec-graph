// The model's workloads (ORD-WL-1 of spec/nodes/ordering.md) as engine scenarios.
//
// `WL` below is ORD-WL-1's record, transcribed field for field (P(from, on, after, answer, result);
// a reference name is obj(o) or ans(m)). `scenarioOf` turns a workload into a scenario by one fixed
// mapping, the same for every workload:
//   model vat v                 -> a peer named v (location tcp-testing-only "vat-v")
//   object o, Home[o] = v       -> an object made with v's vat.makeObject, registered under swiss "o"
//   o in Holds[v], Home[o] # v  -> v's presence of o, fetched from Home[o]'s bootstrap object in setup
//   reference name Obj(o) at v  -> o itself at its home, v's presence elsewhere (RefCell)
//   reference name Ans(m) at v  -> the promise Ref v's vat.send returned for m (v = Prog[m].from)
//   workload message m          -> vat.send(RefCell(v, on), [m], { answer }) whose first argument
//                                  is the string m; an object records the first argument of every
//                                  delivery (the model's `delivered`)
//   after <<"start">> / <<"sent", m0>>
//                               -> an application action (a step of its own), enabled once m0 is sent
//   after <<"turn", m0>>        -> sent inside the handler of the object m0 is delivered to, before
//                                  the handler returns (ORD-DLV-1: send first, result last)
//   result n2 (answer = TRUE)   -> the handler returns RefCell(v, n2); with answer = FALSE, `true`
// The four-vat scenario of research/pr277-four-party is written in the same form.
import type { Scenario, AppAction, World } from './sched.ts';

type Name = { obj: string } | { ans: string };
interface P { from: string; on: Name; after: ['start'] | ['sent', string] | ['turn', string]; answer: boolean; result: Name | null }
export interface Workload { vats: string[]; home: Record<string, string>; holds: Record<string, string[]>; prog: Record<string, P> }

const St: ['start'] = ['start'];
const S = (m: string): ['sent', string] => ['sent', m];
const T = (m: string): ['turn', string] => ['turn', m];
const Obj = (o: string): Name => ({ obj: o });
const Ans = (m: string): Name => ({ ans: m });
const None = null;
const p = (from: string, on: Name, after: P['after'], answer: boolean, result: Name | null): P => ({ from, on, after, answer, result });

export const WL: Record<string, Workload> = {
  local: { vats: ['A', 'B'], home: { bob: 'B', b2: 'B' }, holds: { A: ['bob'], B: [] },
    prog: { x: p('A', Obj('bob'), St, true, Obj('b2')), x2: p('A', Obj('bob'), S('x'), false, None),
      z: p('A', Ans('x'), S('x'), false, None), w: p('A', Ans('x'), S('z'), false, None) } },
  bounce: { vats: ['A', 'B'], home: { bob: 'B', a: 'A' }, holds: { A: ['bob'], B: ['a'] },
    prog: { x: p('A', Obj('bob'), St, true, Obj('a')), z: p('A', Ans('x'), S('x'), false, None), w: p('A', Ans('x'), S('z'), false, None) } },
  bounce3: { vats: ['A', 'B'], home: { bob: 'B', a: 'A' }, holds: { A: ['bob'], B: ['a'] },
    prog: { x: p('A', Obj('bob'), St, true, Obj('a')), z: p('A', Ans('x'), S('x'), false, None),
      w: p('A', Ans('x'), S('z'), false, None), w2: p('A', Ans('x'), S('w'), false, None) } },
  handoff: { vats: ['A', 'B', 'C'], home: { bob: 'B', carol: 'C' }, holds: { A: ['bob'], B: ['carol'], C: [] },
    prog: { x: p('A', Obj('bob'), St, true, Obj('carol')), z: p('A', Ans('x'), S('x'), false, None), w: p('A', Ans('x'), S('z'), false, None) } },
  chain: { vats: ['A', 'B', 'C'], home: { bob: 'B', carol: 'C' }, holds: { A: ['bob'], B: ['carol'], C: [] },
    prog: { x: p('A', Obj('bob'), St, true, Ans('y')), y: p('B', Obj('carol'), T('x'), true, Obj('carol')),
      z: p('A', Ans('x'), S('x'), false, None), w: p('A', Ans('x'), S('z'), false, None) } },
  handoffp: { vats: ['A', 'B', 'C'], home: { bob: 'B', carol: 'C', c3: 'C' }, holds: { A: ['bob'], B: ['carol'], C: [] },
    prog: { x: p('A', Obj('bob'), St, true, Ans('y')), y: p('B', Obj('carol'), T('x'), true, Ans('y2')),
      y2: p('C', Obj('c3'), T('y'), true, Obj('c3')), z: p('A', Ans('x'), S('x'), false, None), w: p('A', Ans('x'), S('z'), false, None) } },
  localchain: { vats: ['A', 'B'], home: { bob: 'B', b2: 'B' }, holds: { A: ['bob'], B: [] },
    prog: { x: p('A', Obj('bob'), St, true, Ans('y')), y: p('B', Obj('b2'), T('x'), true, Obj('b2')),
      z: p('A', Ans('x'), S('x'), false, None), w: p('A', Ans('x'), S('z'), false, None) } },
  twolisten: { vats: ['A', 'B'], home: { bob: 'B', b2: 'B' }, holds: { A: ['bob'], B: [] },
    prog: { x: p('A', Obj('bob'), St, true, Ans('y')), x2: p('A', Obj('bob'), S('x'), true, Ans('y')),
      y: p('B', Obj('b2'), T('x'), true, Obj('b2')), z: p('A', Ans('x'), S('x2'), false, None), w: p('A', Ans('x'), S('z'), false, None) } },
  bouncep: { vats: ['A', 'B'], home: { bob: 'B', a: 'A', a2: 'A' }, holds: { A: ['bob'], B: ['a'] },
    prog: { x: p('A', Obj('bob'), St, true, Ans('y')), y: p('B', Obj('a'), T('x'), true, Ans('y3')),
      y3: p('A', Obj('a2'), T('y'), true, Obj('a2')), z: p('A', Ans('x'), S('x'), false, None), w: p('A', Ans('x'), S('z'), false, None) } },
  pingpong: { vats: ['A', 'B'], home: { bob: 'B', a: 'A' }, holds: { A: ['bob'], B: ['a'] },
    prog: { x: p('A', Obj('bob'), St, true, Ans('y')), y: p('B', Obj('a'), T('x'), true, Obj('bob')),
      z: p('A', Ans('x'), S('x'), false, None), w: p('A', Ans('x'), S('z'), false, None) } },
  pingpong3: { vats: ['A', 'B'], home: { bob: 'B', a: 'A', a2: 'A' }, holds: { A: ['bob'], B: ['a', 'a2'] },
    prog: { x: p('A', Obj('bob'), St, true, Ans('y')), y: p('B', Obj('a'), T('x'), true, Ans('y2')),
      y2: p('A', Obj('bob'), T('y'), true, Obj('a2')), z: p('A', Ans('x'), S('x'), false, None), w: p('A', Ans('x'), S('z'), false, None) } },
  bounceq: { vats: ['A', 'B'], home: { bob: 'B', a: 'A' }, holds: { A: ['bob'], B: ['a'] },
    prog: { x: p('A', Obj('bob'), St, true, Obj('a')), z: p('A', Ans('x'), S('x'), true, Obj('a')),
      u: p('A', Ans('z'), S('z'), false, None), w: p('A', Ans('z'), S('u'), false, None) } },
};

/**
 * The four-vat scenario (research/pr277-four-party/REVIEW.md section 5, REPLACEMENT-RUN.md): bob@B,
 * c1@C, c2@C, d1@D. Not a workload of the model: PR #277's rule fails in it as in pingpong3.
 */
export const FOUR_VAT: Workload = {
  vats: ['A', 'B', 'C', 'D'], home: { bob: 'B', c1: 'C', c2: 'C', d1: 'D' }, holds: { A: ['bob'], B: ['c1'], C: ['d1'], D: ['c2'] },
  prog: { x: p('A', Obj('bob'), St, true, Ans('y1')), y1: p('B', Obj('c1'), T('x'), true, Ans('y2')),
    y2: p('C', Obj('d1'), T('y1'), true, Ans('y3')), y3: p('D', Obj('c2'), T('y2'), true, Obj('c2')),
    z: p('A', Ans('x'), S('x'), false, None), w: p('A', Ans('x'), S('z'), false, None) },
};

/** The application's name of a reference: o, or ans(m) (as the model's NameStr). */
export const nameStr = (n: Name) => ('obj' in n ? n.obj : `ans(${n.ans})`);

export function scenarioOf(name: string, wl: Workload): Scenario {
  const msgs = Object.keys(wl.prog);
  const send = (W: World, m: string) => {
    const P = wl.prog[m]!;
    W.appSend(P.from, nameStr(P.on), m, P.answer);
  };
  const app: AppAction[] = [];
  for (const m of msgs) {
    const P = wl.prog[m]!;
    if (P.after[0] === 'turn') continue;
    const dep = P.after[0] === 'sent' ? P.after[1] : undefined;
    app.push({ vat: P.from, id: m, pre: dep === undefined ? () => true : (W) => W.sent.some((s) => s.msg === dep), run: (W) => send(W, m) });
  }
  return {
    name, vats: wl.vats, msgs,
    setup(W) {
      for (const [o, v] of Object.entries(wl.home)) {
        W.object(v, o, (args) => {
          const m = args[0] as string;
          for (const [m2, P2] of Object.entries(wl.prog)) if (P2.after[0] === 'turn' && P2.after[1] === m) send(W, m2);
          const P = wl.prog[m];
          if (!P || !P.answer || !P.result) return true;
          const ref = W.vats.get(v)!.refs.get(nameStr(P.result));
          if (!ref) throw new Error(`${v} has no reference ${nameStr(P.result)} to return for ${m}`);
          return ref;
        });
      }
      for (const v of wl.vats) for (const o of wl.holds[v] ?? []) if (wl.home[o] !== v) W.presence(v, o, wl.home[o]!);
    },
    app,
  };
}

export const WORKLOADS = Object.keys(WL);
export const scenarios: Record<string, Scenario> = Object.fromEntries(WORKLOADS.map((n) => [n, scenarioOf(n, WL[n]!)]));
export const fourVat = scenarioOf('four-vat', FOUR_VAT);
export const objectsOf = (name: string) => Object.keys((name === 'four-vat' ? FOUR_VAT : WL[name]!).home);
