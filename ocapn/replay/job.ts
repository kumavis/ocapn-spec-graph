// One unit of the comparison's work, run in a child process so that several run at once:
//   node replay/job.ts '<json>'   prints one line of JSON (the result).
// Kinds: verdict (one workload, one value of flush), finals (the engine's final delivery orders),
// traces (translate and replay every saved model trace).
import { explore, exploreDfs, sample, stepLabel, shrink } from './sched.ts';
import { scenarios, fourVat, objectsOf } from './workloads.ts';
import { loadTraces } from './model.ts';
import { translate, deliveriesStr } from './translate.ts';
import { runtimeLabel } from './load.ts';

export interface VerdictJob { kind: 'verdict'; wl: string; flush: boolean; exhaustiveMs: number; sampleMs: number; seed: number }
export interface FinalsJob { kind: 'finals'; wl: string; flush: boolean; limitMs: number }
export interface TracesJob { kind: 'traces' }
export type Job = VerdictJob | FinalsJob | TracesJob;

const scenarioOf = (wl: string) => (wl === 'four-vat' ? fourVat : scenarios[wl]!);

export function runJob(job: Job): any {
  if (job.kind === 'verdict') {
    const sc = scenarioOf(job.wl);
    const opt = { flush: job.flush };
    if (!job.flush) {
      // breadth-first, stopping at the first violation: a shortest violating schedule
      const r = explore(sc, opt, { limitMs: job.exhaustiveMs, stopAtViolation: true });
      if (r.firstViolation) return { ...job, lost: true, method: 'exhaustive (breadth-first, stopped at the first violation)', states: r.states, schedule: r.firstViolation.map(stepLabel).join('; '), shortest: true, ms: r.ms, problems: r.problems };
      if (r.complete) return { ...job, lost: false, method: 'exhaustive', states: r.states, terminals: r.terminals, ms: r.ms, problems: r.problems };
      const s = sample(sc, opt, 1e9, job.seed, { limitMs: job.sampleMs, stopAtViolation: true });
      if (s.first && s.violations > 0) {
        const short = shrink(sc, opt, s.shortest!);
        return { ...job, lost: true, method: `sampled (seed ${job.seed}) after ${r.states} states breadth-first without a violation`, runs: s.runs, states: r.states, schedule: short.map(stepLabel).join('; '), shortest: false, ms: r.ms + s.ms, problems: s.problems };
      }
      return { ...job, lost: false, method: `NOT exhaustive: ${r.states} states breadth-first, then ${s.runs} sampled runs (seed ${job.seed})`, runs: s.runs, states: r.states, ms: r.ms + s.ms, problems: s.problems };
    }
    const r = exploreDfs(sc, opt, { limitMs: job.exhaustiveMs });
    if (r.complete) {
      const out: any = { ...job, lost: r.violations > 0, method: 'exhaustive', states: r.states, terminals: r.terminals, violations: r.violations, ms: r.ms, problems: r.problems };
      if (r.firstViolation) out.schedule = shrink(sc, opt, r.firstViolation).map(stepLabel).join('; ');
      if (r.firstProblem) out.problem = `${r.firstProblem[1].join(', ')} after ${r.firstProblem[0].map(stepLabel).join('; ')}`;
      return out;
    }
    const s = sample(sc, opt, 1e9, job.seed, { limitMs: job.sampleMs });
    const lost = r.violations > 0 || s.violations > 0;
    const out: any = { ...job, lost, method: `sampled: ${s.runs} runs (seed ${job.seed}), after an exhaustive search stopped at ${r.states} states`, states: r.states, runs: s.runs, sampleSteps: s.steps, violations: r.violations + s.violations, ms: r.ms + s.ms, problems: r.problems + s.problems };
    const v = r.firstViolation ?? s.shortest;
    if (v) out.schedule = shrink(sc, opt, v).map(stepLabel).join('; ');
    if (r.firstProblem) out.problem = `${r.firstProblem[1].join(', ')} after ${r.firstProblem[0].map(stepLabel).join('; ')}`;
    else if (s.problems && s.first) out.problem = `${s.first.what} after ${s.first.steps.map(stepLabel).join('; ')}`;
    return out;
  }
  if (job.kind === 'finals') {
    const r = exploreDfs(scenarioOf(job.wl), { flush: job.flush }, { limitMs: job.limitMs, finals: objectsOf(job.wl) });
    return { ...job, complete: r.complete, states: r.states, terminals: r.terminals, finals: [...r.finals!].sort(), ms: r.ms };
  }
  const out = [];
  for (const t of loadTraces()) {
    const r = translate(t);
    out.push({
      trace: r.trace, workload: r.workload, flush: r.flush, status: r.status, modelSteps: r.modelSteps, translated: r.translated,
      engineSteps: r.engineSteps, extraSteps: r.extraSteps, differences: r.differences, failure: r.failure,
      schedule: r.schedule.map(stepLabel).join('; '), model: deliveriesStr(r.modelDeliveries), engine: deliveriesStr(r.engineDeliveries), same: r.sameDeliveries,
    });
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const job = JSON.parse(process.argv[2]!) as Job;
  const result = runJob(job);
  process.stdout.write(JSON.stringify({ runtime: runtimeLabel, result }) + '\n');
}
