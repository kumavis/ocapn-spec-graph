// Generated units against the transcriptions, schedule by schedule. Each runtime runs in its own
// child process (a process loads one runtime) and records, for every schedule, the operations each
// step put on the queues and the deliveries it made. Two kinds of schedule:
//   - the hand-built ones (schedules.ts), flush on and off;
//   - seeded random runs of every workload and the four-vat scenario, flush on and off: each run
//     picks every next step uniformly among the enabled ones, so as long as the two runtimes behave
//     the same the two runs take the same steps, and the first step whose operations differ is the
//     first difference in behaviour.
// Operations are compared with their positions erased (allocation of positions is not in the
// Contract); a difference in positions only is reported separately.
// Usage: node replay/differential.ts [runs per workload and flush, default 200]
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const research = fileURLToPath(new URL('../research/ts-flush-replay/', import.meta.url));
const RUNS = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 200);

interface Rec { key: string; steps: string[]; ops: string[][] }

if (process.argv.includes('--emit')) {
  const { build, stepLabel, describe } = await import('./sched.ts');
  const { scenarios, fourVat, WORKLOADS } = await import('./workloads.ts');
  const { runRows, bounceRows, handoffRows, run1, run2, review5 } = await import('./schedules.ts');
  const out: Rec[] = [];
  const record = (key: string, W: any, steps: string[], perStep: string[][]) => { out.push({ key, steps, ops: perStep }); void W; };
  // seeded random runs, recording each step's emitted operations and deliveries
  for (const name of [...WORKLOADS, 'four-vat']) for (const flush of [false, true]) {
    const sc = name === 'four-vat' ? fourVat : scenarios[name]!;
    for (let seed = 1; seed <= RUNS; seed++) {
      let x = (seed * 2654435761) >>> 0 || 1;
      const rnd = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
      const W = build(sc, { flush, trace: true });
      const steps: string[] = [], perStep: string[][] = [];
      for (;;) {
        const en = W.enabled(sc.app);
        if (en.length === 0) break;
        const s = en[Math.floor(rnd() * en.length)]!;
        const w0 = W.wire.length, d0 = W.delivered.length;
        W.do(s, sc.app);
        steps.push(stepLabel(s));
        perStep.push([...W.wire.slice(w0).filter((l: string) => !l.startsWith('  ')), ...W.delivered.slice(d0).map((d: [string, string]) => `deliver ${d[1]} to ${d[0]}`)]);
      }
      record(`${name} flush ${flush ? 'on' : 'off'} seed ${seed}`, W, steps, perStep);
    }
  }
  // the hand-built schedules: the operations and deliveries at their end
  for (const [title, sc, rows] of [['object-on-holders-own-vat', scenarios.bounce!, bounceRows], ['object-on-third-peer', scenarios.handoff!, handoffRows],
    ['REVIEW.md section 5', fourVat, review5], ['REPLACEMENT-RUN.md', fourVat, run1], ['REPLACEMENT-RUN-2.md', fourVat, run2]] as const) {
    for (const flush of [false, true]) {
      const r = runRows(title, sc, { flush }, rows as any);
      out.push({ key: `${title} flush ${flush ? 'on' : 'off'}`, steps: r.steps.map(stepLabel), ops: [[...r.notes.map((n) => `note ${n}`), `delivered ${r.afterQuiescence.join(' ')}`, `lost ${!!r.lost}`]] });
    }
  }
  void describe;
  const { runtimeLabel } = await import('./load.ts');
  process.stdout.write(JSON.stringify({ runtime: runtimeLabel, out }));
} else {
  const run = (env: Record<string, string>) => {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--emit', String(RUNS)], { env: { ...process.env, ...env }, encoding: 'utf8', maxBuffer: 1 << 30, cwd: here });
    if (r.status !== 0) throw new Error(r.stderr);
    const j = JSON.parse(r.stdout) as { runtime: string; out: Rec[] };
    console.log(`ran: ${j.runtime}`);
    return j.out;
  };
  const gen = run({ OCAPN_REPLAY_SESSION: fileURLToPath(new URL('../gen/session/index.ts', import.meta.url)), OCAPN_REPLAY_PEER: fileURLToPath(new URL('../gen/peer/index.ts', import.meta.url)) });
  const tr = run({ OCAPN_REPLAY_SESSION: `${research}ref.ts`, OCAPN_REPLAY_PEER: `${research}peer-ref.ts` });
  const strip = (s: string) => s.replace(/(export|answer|import-object|import-promise):\d+/g, '$1:_').replace(/ans=\d+/g, 'ans=_').replace(/\[[\d,]*\] \[[\d,]*\]/g, '[_] [_]').replace(/gc-answers \[[\d,]*\]/g, 'gc-answers [_]').replace(/b\(\d+\)/g, 'b(_)');
  let same = 0, posOnly = 0;
  const diffs: string[] = [];
  const byGroup = new Map<string, { runs: number; differ: number }>();
  for (let i = 0; i < gen.length; i++) {
    const a = gen[i]!, b = tr[i]!;
    const group = a.key.replace(/ seed \d+$/, '');
    const g = byGroup.get(group) ?? { runs: 0, differ: 0 };
    g.runs++;
    byGroup.set(group, g);
    let k = -1, raw = -1;
    const n = Math.max(a.ops.length, b.ops.length);
    for (let j = 0; j < n; j++) {
      const x = a.ops[j] ?? [], y = b.ops[j] ?? [];
      if (raw < 0 && JSON.stringify(x) !== JSON.stringify(y)) raw = j;
      if (JSON.stringify(x.map(strip)) !== JSON.stringify(y.map(strip)) || a.steps[j] !== b.steps[j]) { k = j; break; }
    }
    if (k < 0) { same++; if (raw >= 0) posOnly++; continue; }
    g.differ++;
    if (g.differ <= 1) {
      diffs.push(`${a.key}: first difference at step ${k + 1}`);
      diffs.push(`  schedule up to it: ${a.steps.slice(0, k + 1).join('; ')}`);
      diffs.push(`  generated:     ${a.steps[k] ?? '(no step)'} -> ${(a.ops[k] ?? []).join(' | ') || '(nothing)'}`);
      diffs.push(`  transcription: ${b.steps[k] ?? '(no step)'} -> ${(b.ops[k] ?? []).join(' | ') || '(nothing)'}`);
    }
  }
  console.log(`differential: ${gen.length} schedules; ${same} behave the same on both (${posOnly} of them with different positions only); ${gen.length - same} differ`);
  console.log('| schedules | runs | differ |');
  console.log('|---|---|---|');
  for (const [k, g] of byGroup) console.log(`| ${k} | ${g.runs} | ${g.differ} |`);
  if (diffs.length) { console.log('\nFirst difference in each group that differs:'); for (const d of diffs) console.log(d); }
}
