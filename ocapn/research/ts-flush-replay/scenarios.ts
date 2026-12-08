// The ordering node's workloads (ORD-WL-1) that fit the scheduler, and the four-vat scenario of
// research/pr277-four-party, as engine programs. Each object records the first argument of every
// message delivered to it; application messages are strings named as in the model.
import type { Scenario, World, AppAction } from './sched.ts';

const after = (id: string) => (W: World) => W.appDone.has(id);
const start = () => true;

/** A sends x (asking for an answer) to bob, then z and w on x's answer. */
function xzw(extra: AppAction[] = []): AppAction[] {
  return [
    { vat: 'A', id: 'x', pre: start, run: (W) => { W.vats.get('A').refs.set('ans(x)', W.appSend('A', 'bob', W.vats.get('A').refs.get('bob'), 'x', true)); } },
    { vat: 'A', id: 'z', pre: after('x'), run: (W) => { W.appSend('A', 'ans(x)', W.vats.get('A').refs.get('ans(x)'), 'z', false); } },
    { vat: 'A', id: 'w', pre: after('z'), run: (W) => { W.appSend('A', 'ans(x)', W.vats.get('A').refs.get('ans(x)'), 'w', false); } },
    ...extra,
  ];
}
/** A message a handler sends with an answer, recorded as a send of that vat. */
function handlerSend(W: World, vat: string, refName: string, msg: string) {
  return W.appSend(vat, refName, W.vats.get(vat).refs.get(refName), msg, true);
}

export const bounce: Scenario = {
  name: 'bounce', vats: ['A', 'B'], msgs: ['x', 'z', 'w'],
  setup(W) {
    W.object('A', 'a');
    W.object('B', 'bob', () => W.vats.get('B').refs.get('a'));
    W.presence('A', 'bob', 'B');
    W.presence('B', 'a', 'A');
  },
  app: xzw(),
};

export const handoff: Scenario = {
  name: 'handoff', vats: ['A', 'B', 'C'], msgs: ['x', 'z', 'w'],
  setup(W) {
    W.object('C', 'carol');
    W.object('B', 'bob', () => W.vats.get('B').refs.get('carol'));
    W.presence('A', 'bob', 'B');
    W.presence('B', 'carol', 'C');
  },
  app: xzw(),
};

export const pingpong: Scenario = {
  name: 'pingpong', vats: ['A', 'B'], msgs: ['x', 'y', 'z', 'w'],
  setup(W) {
    W.object('A', 'a', () => W.vats.get('A').refs.get('bob'));
    W.object('B', 'bob', (args) => (args[0] === 'x' ? handlerSend(W, 'B', 'a', 'y') : true));
    W.presence('A', 'bob', 'B');
    W.presence('B', 'a', 'A');
  },
  app: xzw(),
};

export const pingpong3: Scenario = {
  name: 'pingpong3', vats: ['A', 'B'], msgs: ['x', 'y', 'y2', 'z', 'w'],
  setup(W) {
    W.object('A', 'a', () => handlerSend(W, 'A', 'bob', 'y2'));
    W.object('A', 'a2', () => W.vats.get('A').refs.get('a2'));
    W.object('B', 'bob', (args) => (args[0] === 'x' ? handlerSend(W, 'B', 'a', 'y') : args[0] === 'y2' ? W.vats.get('B').refs.get('a2') : true));
    W.presence('A', 'bob', 'B');
    W.presence('B', 'a', 'A');
    W.presence('B', 'a2', 'A');
  },
  app: xzw(),
};

export const bounceq: Scenario = {
  name: 'bounceq', vats: ['A', 'B'], msgs: ['x', 'z', 'u', 'w'],
  setup(W) {
    W.object('A', 'a', () => W.vats.get('A').refs.get('a'));
    W.object('B', 'bob', () => W.vats.get('B').refs.get('a'));
    W.presence('A', 'bob', 'B');
    W.presence('B', 'a', 'A');
  },
  app: [
    { vat: 'A', id: 'x', pre: start, run: (W) => { W.vats.get('A').refs.set('ans(x)', W.appSend('A', 'bob', W.vats.get('A').refs.get('bob'), 'x', true)); } },
    { vat: 'A', id: 'z', pre: after('x'), run: (W) => { W.vats.get('A').refs.set('ans(z)', W.appSend('A', 'ans(x)', W.vats.get('A').refs.get('ans(x)'), 'z', true)); } },
    { vat: 'A', id: 'u', pre: after('z'), run: (W) => { W.appSend('A', 'ans(z)', W.vats.get('A').refs.get('ans(z)'), 'u', false); } },
    { vat: 'A', id: 'w', pre: after('u'), run: (W) => { W.appSend('A', 'ans(z)', W.vats.get('A').refs.get('ans(z)'), 'w', false); } },
  ],
};

/**
 * The four-vat scenario (REPLACEMENT-RUN.md, Setup; REVIEW.md section 5): bob@B, c1@C, c2@C, d1@D.
 * x: A to bob; bob sends y1 to c1 and returns its answer P2; c1 sends y2 to d1 and returns P3; d1
 * sends y3 to c2 and returns P4; c2 returns itself. A sends z, then w, on x's answer P1.
 */
export const fourVat: Scenario = {
  name: 'four-vat', vats: ['A', 'B', 'C', 'D'], msgs: ['x', 'y1', 'y2', 'y3', 'z', 'w'],
  setup(W) {
    W.object('B', 'bob', () => handlerSend(W, 'B', 'c1', 'y1'));
    W.object('C', 'c1', () => handlerSend(W, 'C', 'd1', 'y2'));
    W.object('D', 'd1', () => handlerSend(W, 'D', 'c2', 'y3'));
    W.object('C', 'c2', () => W.vats.get('C').refs.get('c2'));
    W.presence('A', 'bob', 'B');
    W.presence('B', 'c1', 'C');
    W.presence('C', 'd1', 'D');
    W.presence('D', 'c2', 'C');
  },
  app: xzw(),
};

export const all = { bounce, handoff, pingpong, pingpong3, bounceq, fourVat };
