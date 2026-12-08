// The control for PR #277's concurrent-shortening rule. NOT the product: the generated runtime
// implements only the project's rule (decision ordering-flush-concurrent-shortening); PR #277's
// rule exists only in the throwaway session transcription research/ts-flush-replay/ref.ts, behind
// createVat({ __mode: 'pr277' }). This script must run against the transcriptions:
//   node replay/control-pr277.ts
// It sets OCAPN_REPLAY_SESSION / OCAPN_REPLAY_PEER to research/ts-flush-replay/ref.ts and
// peer-ref.ts unless they are set. It replays REVIEW.md section 5 and the two sample.log schedules under PR #277's rule
// (the order must be lost: that is the old protocol's failure) and under the project's rule in the
// same transcription (the order must be kept). Exit status 1 if either expectation fails.
import { fileURLToPath } from 'node:url';
import type { ScriptResult } from './schedules.ts';
// default to the transcriptions (this script is the control, never the product)
const research = fileURLToPath(new URL('../research/ts-flush-replay/', import.meta.url));
process.env.OCAPN_REPLAY_SESSION ??= `${research}ref.ts`;
process.env.OCAPN_REPLAY_PEER ??= `${research}peer-ref.ts`;
const { runRows, runSchedule, review5, samplePingpong3Pr277, sampleFourVatPr277 } = await import('./schedules.ts');
const { scenarios, fourVat } = await import('./workloads.ts');
const { runtimeLabel, isGenerated } = await import('./load.ts');

if (isGenerated) {
  console.error('control-pr277: runs only against the transcription (research/ts-flush-replay/ref.ts has the pr277 control mode); run it without OCAPN_REPLAY_SESSION / OCAPN_REPLAY_PEER set');
  process.exit(2);
}
console.log(`Runtime: ${runtimeLabel} (control only, not the product)\n`);
const rows: [string, string, ScriptResult, boolean][] = [];

for (const mode of ['pr277', undefined] as const) {
  const opt = mode ? { flush: true, mode } : { flush: true };
  rows.push(['REVIEW.md section 5 (rows)', mode ?? 'project', runRows('REVIEW.md section 5', fourVat, opt, review5), !!mode]);
  // under PR #277's rule the schedules are replayed strictly (every step enabled: the same behaviour
  // sample.log recorded); under the project's rule steps that are not enabled are skipped
  rows.push([`sample.log pingpong3 (${mode ? 'strict' : 'lenient'})`, mode ?? 'project', runSchedule('pingpong3', scenarios.pingpong3!, opt, samplePingpong3Pr277, !!mode), !!mode]);
  rows.push([`sample.log four-vat (${mode ? 'strict' : 'lenient'})`, mode ?? 'project', runSchedule('four-vat', fourVat, opt, sampleFourVatPr277, !!mode), !!mode]);
}
let bad = 0;
console.log('| schedule | rule | delivered after quiescence | order | expected | ok |');
console.log('|---|---|---|---|---|---|');
for (const [name, rule, r, expectLoss] of rows) {
  const ok = !!r.lost === expectLoss;
  if (!ok) bad++;
  console.log(`| ${name} | ${rule === 'pr277' ? "PR #277's" : "the project's"} | ${r.afterQuiescence.join(', ')} | ${r.lost ? 'lost' : 'kept'} | ${expectLoss ? 'lost' : 'kept'} | ${ok ? 'yes' : 'NO'} |`);
  if (r.notes.length) console.log(`|   notes: ${r.notes.length} rows or steps not enabled (${r.notes.slice(0, 2).join('; ')}${r.notes.length > 2 ? '; ...' : ''}) | | | | | |`);
}
console.log(`\ncontrol-pr277: ${bad === 0 ? 'as expected' : `${bad} UNEXPECTED`}`);
process.exitCode = bad === 0 ? 0 : 1;
