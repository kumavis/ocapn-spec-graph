// Seeded random sample of complete interleavings: each run picks every next step uniformly among
// the enabled ones until nothing is enabled. Usage: node sample.ts <workload> on|off [pr] <runs> <seed>
import { build, stepLabel } from './sched.ts';
import { all } from './scenarios.ts';
const [name, fl, maybePr] = process.argv.slice(2);
const pr = maybePr === 'pr';
const rest = process.argv.slice(pr ? 5 : 4);
const runs = Number(rest[0] ?? 1000), seed = Number(rest[1] ?? 1);
let x = seed >>> 0 || 1;
const rnd = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
const sc = (all as any)[name!];
const opt = { flush: fl === 'on', mode: pr ? 'pr277' : undefined } as any;
let violations = 0, problems = 0, steps = 0, first: string | undefined;
const t0 = Date.now();
for (let r = 0; r < runs; r++) {
  const W = build(sc, opt);
  const path: string[] = [];
  for (;;) {
    const v = W.e2eViolation();
    if (v) { violations++; if (!first) first = `${v} after ${path.join('; ')}`; break; }
    const en = W.enabled(sc.app);
    if (en.length === 0) { const p = W.doneProblems(sc.msgs); if (p.length) { problems++; if (!first) first = p.join(', ') + ' after ' + path.join('; '); } break; }
    const s = en[Math.floor(rnd() * en.length)]!;
    path.push(stepLabel(s)); W.do(s, sc.app); steps++;
  }
}
console.log(`${name} ${fl}${pr ? ' PR#277' : ''} sample seed ${seed}: ${runs} runs, ${steps} steps, ${violations} order violations, ${problems} runs ending with a problem, ${Date.now() - t0} ms`);
if (first) console.log('  first:', first);
