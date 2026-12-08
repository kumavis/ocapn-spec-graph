// The comparison of the TypeScript runtime with the TLA+ model of message ordering, in three parts,
// each printing a table:
//   VERDICTS        ORD-E2E-1 per workload and value of flush: the model's verdict (the unit's check
//                   configurations; with --tlc, re-checked by TLC) beside the engine's (exhaustive
//                   search where it finishes within the budget, a seeded sample otherwise)
//   TRACES          every saved model trace translated into a schedule, replayed, deliveries compared
//   DELIVERY SETS   the final delivery orders each side can reach, for the workloads small enough
// Usage: node replay/compare.ts [--parts=verdicts,traces,sets] [--long] [--tlc] [--jobs=N]
//                               [--only=wl,wl] [--details=FILE]
// Budgets (per job; several jobs run at once): default exhaustive 75 s (flush on) / 45 s (flush off,
// breadth-first to the first violation) and 25 s of sampling after an unfinished search; --long:
// --long[=S]: S s (default 1200) exhaustive for flush on and for delivery sets, 300 s breadth-first
// for flush off, 120 s of sampling. The run time of `npm run replay` is kept under about ten minutes by these.
import { spawn } from 'node:child_process';
import { cpus } from 'node:os';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { WORKLOADS } from './workloads.ts';
import { modelVerdict, tlcAvailable, tlcE2E, tlcFinals } from './model.ts';
import { runtimeLabel, isGenerated } from './load.ts';
import type { Job } from './job.ts';

const args = process.argv.slice(2);
const flag = (n: string) => args.find((a) => a === `--${n}` || a.startsWith(`--${n}=`));
const val = (n: string, d: string) => flag(n)?.split('=')[1] ?? d;
const parts = new Set(val('parts', 'verdicts,traces,sets').split(','));
const LONG = !!flag('long');
const TLC = !!flag('tlc');
const JOBS = Number(val('jobs', String(Math.max(1, cpus().length))));
const ONLY = flag('only') ? val('only', '').split(',') : undefined;
const here = dirname(fileURLToPath(import.meta.url));
const detailsFile = resolve(process.cwd(), val('details', resolve(here, 'out', LONG ? 'details-long.txt' : 'details.txt')));
const longS = Number(val('long', '1200')) || 1200;
const budget = LONG ? { on: longS * 1000, off: 300_000, sample: 120_000, finals: longS * 1000 } : { on: 75_000, off: 45_000, sample: 25_000, finals: 60_000 };
const details: string[] = [];
const t0 = Date.now();

function runJobs(jobs: Job[]): Promise<any[]> {
  const results: any[] = new Array(jobs.length);
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const i = next++;
      results[i] = await new Promise((res, rej) => {
        const p = spawn(process.execPath, [resolve(here, 'job.ts'), JSON.stringify(jobs[i])], { stdio: ['ignore', 'pipe', 'inherit'], env: process.env });
        let out = '';
        p.stdout.on('data', (d) => { out += d; });
        p.on('close', (code) => {
          if (code !== 0) { rej(new Error(`job ${JSON.stringify(jobs[i])} exited with ${code}`)); return; }
          res(JSON.parse(out.trim().split('\n').at(-1)!).result);
        });
      });
    }
  };
  return Promise.all(Array.from({ length: Math.min(JOBS, jobs.length) }, worker)).then(() => results);
}

function table(head: string[], rows: string[][]) {
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? '').length)));
  const line = (r: string[]) => '| ' + r.map((c, i) => (c ?? '').padEnd(w[i]!)).join(' | ') + ' |';
  console.log(line(head));
  console.log('|' + w.map((n) => '-'.repeat(n + 2)).join('|') + '|');
  for (const r of rows) console.log(line(r));
}
const secs = (ms: number) => `${(ms / 1000).toFixed(0)} s`;

console.log(`Runtime: ${runtimeLabel}${isGenerated ? '' : '  (NOT the generated units)'}`);
console.log(`Budget per job: ${LONG ? 'long' : 'default'}; ${JOBS} jobs at once${TLC ? '; model verdicts re-checked with TLC' : ''}\n`);
const wls = WORKLOADS.filter((w) => !ONLY || ONLY.includes(w));
let disagreements = 0;

// ---------- VERDICTS ----------
if (parts.has('verdicts')) {
  const jobs: Job[] = [];
  for (const wl of [...wls, ...(!ONLY || ONLY.includes('four-vat') ? ['four-vat'] : [])]) for (const flush of [false, true]) {
    jobs.push({ kind: 'verdict', wl, flush, exhaustiveMs: flush ? budget.on : budget.off, sampleMs: budget.sample, seed: 7 });
  }
  const res = await runJobs(jobs);
  const rows: string[][] = [];
  for (const r of res) {
    let model: { lost: boolean; how: string } | undefined;
    if (r.wl !== 'four-vat') {
      model = modelVerdict(r.wl, r.flush);
      if (TLC && tlcAvailable()) {
        const t = tlcE2E(r.wl, r.flush);
        model = { lost: t.violated, how: t.completed ? (t.violated ? `TLC: violated, ${t.depth} steps` : `TLC: holds, ${t.distinct} distinct states`) : `TLC did not finish: ${t.tail}` };
      }
    }
    const engine = r.lost ? 'order lost' : 'order kept';
    const agree = model ? (model.lost === r.lost ? 'yes' : 'NO') : '(no model workload)';
    if (agree === 'NO') disagreements++;
    const how = r.method.startsWith('exhaustive') ? `${r.method}, ${r.states} states${r.terminals !== undefined ? `, ${r.terminals} terminal` : ''}` : `${r.method}`;
    rows.push([r.wl, r.flush ? 'on' : 'off', model ? (model.lost ? 'order lost' : 'order kept') : '-', engine, agree, `${how}; ${secs(r.ms)}${r.problems ? `; ${r.problems} runs ending with a problem` : ''}`]);
    details.push(`VERDICT ${r.wl} flush ${r.flush ? 'on' : 'off'}: model ${model ? `${model.lost ? 'lost' : 'kept'} (${model.how})` : '-'}; engine ${engine} (${how})`);
    if (r.schedule) details.push(`  ${r.flush ? 'violating' : r.shortest ? 'shortest violating' : 'violating (shrunk)'} schedule (${r.schedule.split(';').length} steps): ${r.schedule}`);
    if (r.problem) details.push(`  problem: ${r.problem}`);
  }
  console.log('VERDICTS (ORD-E2E-1: is the order of messages on one reference ever lost?)');
  table(['workload', 'flush', 'model', 'engine', 'agree', 'engine method'], rows);
  console.log('Shortest (breadth-first) or shrunk violating schedules are in the details file.\n');
}

// ---------- MODEL (TLC alone; --parts=model) ----------
if (parts.has('model')) {
  const rows: string[][] = [];
  for (const wl of wls) for (const flush of [false, true]) {
    const cfg = modelVerdict(wl, flush);
    const t = tlcE2E(wl, flush);
    const agree = t.completed && t.violated === cfg.lost;
    if (!agree) disagreements++;
    rows.push([wl, flush ? 'on' : 'off', cfg.lost ? 'order lost' : 'order kept', !t.completed ? 'did not finish' : t.violated ? `violated (${t.depth} steps)` : `holds (${t.distinct} distinct states)`, secs(t.ms), agree ? 'yes' : 'NO']);
  }
  console.log('MODEL (ORD-E2E-1 re-checked by TLC alone, cfg in model.ts: E2EFifo as the only invariant)');
  table(['workload', 'flush', 'unit cfgs say', 'TLC now', 'time', 'agree'], rows);
  console.log('');
}

// ---------- TRACES ----------
if (parts.has('traces')) {
  const [res] = await runJobs([{ kind: 'traces' }]);
  const rows: string[][] = [];
  const count = { exact: 0, differences: 0, untranslated: 0 };
  let sameAll = 0;
  for (const r of (res as any[]).filter((x) => !ONLY || ONLY.includes(x.workload))) {
    count[r.status as keyof typeof count]++;
    if (r.same) sameAll++;
    const res2 = r.status === 'exact' ? 'step for step, same deliveries'
      : r.status === 'differences' ? `replayed with ${r.differences.length} stated difference(s)${r.same ? ', same deliveries' : ', DIFFERENT deliveries'}`
      : `not translated past step ${r.failure.index} of ${r.modelSteps}`;
    rows.push([r.trace.replace(/^Ordering/, '').replace(/\.json$/, ''), `${r.translated}/${r.modelSteps}`, `${r.engineSteps} (+${r.extraSteps})`, res2, r.model, r.engine]);
    details.push(`TRACE ${r.trace}: ${r.status}; model steps ${r.modelSteps}, translated ${r.translated}, engine steps ${r.engineSteps} (${r.extraSteps} extra)`);
    if (r.failure) details.push(`  first step without a counterpart: ${r.failure.index}. ${r.failure.step}: ${r.failure.why}`);
    for (const d of r.differences) details.push(`  - ${d}`);
    details.push(`  engine schedule: ${r.schedule}`);
    details.push(`  deliveries: model ${r.model} | engine ${r.engine}`);
  }
  console.log('TRACES (each saved model trace translated into an engine schedule and replayed)');
  table(['trace', 'model steps translated', 'engine steps (extra)', 'result', 'model deliveries', 'engine deliveries'], rows);
  console.log(`${rows.length} traces: ${count.exact} step for step with the same deliveries, ${count.differences} with stated differences, ${count.untranslated} not translated to the end; deliveries equal in ${sameAll}. The first step without a counterpart and every difference are in the details file.\n`);
}

// ---------- DELIVERY SETS ----------
if (parts.has('sets')) {
  const small = (LONG ? ['local', 'bounce', 'bounce3', 'localchain', 'twolisten', 'pingpong', 'bouncep'] : ['local', 'bounce', 'localchain']).filter((w) => wls.includes(w));
  const jobs: Job[] = [];
  for (const wl of small) for (const flush of [false, true]) jobs.push({ kind: 'finals', wl, flush, limitMs: budget.finals });
  const res = await runJobs(jobs);
  const rows: string[][] = [];
  const haveTlc = tlcAvailable();
  for (const r of res) {
    let model: Set<string> | undefined, mnote = '';
    if (haveTlc) {
      const t = tlcFinals(r.wl, r.flush);
      if (t.completed) model = t.finals; else mnote = 'TLC did not finish';
    } else mnote = 'TLC not available';
    const eng = new Set<string>(r.finals);
    let rel = '-';
    if (model && r.complete) {
      const eInM = [...eng].every((x) => model!.has(x)), mInE = [...model].every((x) => eng.has(x));
      rel = eInM && mInE ? 'EQUAL' : eInM ? "engine's set is a proper subset of the model's" : mInE ? "model's set is a proper subset of the engine's" : 'neither contains the other';
      if (!eInM) disagreements++;
    } else if (!r.complete) rel = `engine search unfinished (${r.states} states)`;
    rows.push([r.wl, r.flush ? 'on' : 'off', model ? String(model.size) : mnote, `${eng.size}${r.complete ? '' : ' (incomplete)'}`, rel, `${r.states} states, ${secs(r.ms)}`]);
    const fmt = (s: string) => Object.entries(JSON.parse(s) as Record<string, string[]>).filter(([, v]) => v.length).map(([o, v]) => `${o}:${v.join(',')}`).join(' ');
    details.push(`SETS ${r.wl} flush ${r.flush ? 'on' : 'off'}: model ${model ? model.size : mnote}, engine ${eng.size}: ${rel}`);
    if (model) for (const x of [...model].sort()) details.push(`  model ${eng.has(x) ? '  both' : '  ONLY'} ${fmt(x)}`);
    for (const x of [...eng].sort()) if (!model || !model.has(x)) details.push(`  engine ONLY ${fmt(x)}`);
  }
  console.log('DELIVERY SETS (the final delivery orders, per object, each side can reach)');
  table(['workload', 'flush', 'model (TLC, Done states)', 'engine (exhaustive, terminal states)', 'relation', 'engine search'], rows);
  console.log('');
}

mkdirSync(dirname(detailsFile), { recursive: true });
writeFileSync(detailsFile, `Runtime: ${runtimeLabel}\n${details.join('\n')}\n`);
console.log(`Details: ${detailsFile}`);
console.log(`compare: ${disagreements === 0 ? 'no disagreement between model and code' : `${disagreements} DISAGREEMENT(S) between model and code`}; ${secs(Date.now() - t0)}`);
process.exitCode = disagreements === 0 ? 0 : 1;
