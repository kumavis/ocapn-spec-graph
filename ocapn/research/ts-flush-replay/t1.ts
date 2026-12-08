import { explore, stepLabel } from './sched.ts';
import { all } from './scenarios.ts';
const name = process.argv[2]!; const flush = process.argv[3] === 'on'; const mode = process.argv[4] === 'pr' ? 'pr277' : undefined;
const t0 = Date.now();
const r = explore((all as any)[name], { flush, mode } as any);
console.log(name, flush ? 'flush on' : 'flush off', mode ?? '', JSON.stringify({ states: r.states, terminals: r.terminals, violations: r.violations, problems: r.problems, complete: r.complete, maxLen: r.maxLen }), `${Date.now() - t0} ms`);
if (r.firstViolation) console.log(' first violation:', r.firstViolation.map(stepLabel).join('; '));
if (r.firstProblem) console.log(' first problem:', r.firstProblem[1].join(', '), '\n  after', r.firstProblem[0].map(stepLabel).join('; '));
