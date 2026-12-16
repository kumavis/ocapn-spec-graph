// What the tla target sets up in a project (`init`) and checks of it (`doctor`): the ignore line
// of its tools directory, a Java runtime, the pinned TLA+ tools fetch-tools downloads, and, when a
// node says `proved:`, the proof system (and which way the project names it).

import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { DoctorLine, InitPlan, SetupContext } from '../../workflow/tools/target-api.ts';
import { TLA_TOOLS, defaultJarPath, javaVersion, tlaLoadConfig } from './tla.ts';
import { nodesHaveProved, proverSettings, proverSourceText, resolveProver } from './proofs.ts';

/** The oldest Java TLC runs on. */
export const MIN_JAVA = 11;

/** The major version of a `java -version` line (`openjdk version "17.0.2"` is 17, `java version "1.8.0"` is 8); null when it names none. */
export function javaMajor(line: string): number | null {
  const m = /version "(\d+)(?:\.(\d+))?/.exec(line);
  if (!m) return null;
  const major = Number(m[1]);
  return major === 1 ? Number(m[2] ?? '0') : major;
}

/** The jar the project's checks run with, and whether it is the one fetch-tools downloads. */
function jarOf(ctx: SetupContext): { jar: string; pinned: boolean } {
  const c = tlaLoadConfig(ctx.config, ctx.root).config;
  return c.jar === null ? { jar: defaultJarPath(ctx.root), pinned: true } : { jar: c.jar, pinned: false };
}

/** `init`: the ignore line of the tools directory, and a note to fetch the tools while they are absent. */
export function tlaInit(ctx: SetupContext): InitPlan {
  const { jar } = jarOf(ctx);
  return {
    ignore: ['.tools/'],
    notes: fs.existsSync(jar) ? [] : [`run: npm run spec -- fetch-tools (once per checkout: it downloads the pinned TLA+ tools into ${path.relative(ctx.root, path.dirname(jar)) || '.'}/; TLC also needs Java ${MIN_JAVA} or later)`],
  };
}

/** `doctor`: a Java runtime of version 11 or later, and the tools fetched (the pinned jar, by its sha256). */
export function tlaDoctor(ctx: SetupContext): DoctorLine[] {
  const out: DoctorLine[] = [];
  const c = tlaLoadConfig(ctx.config, ctx.root).config;
  const v = javaVersion(c.java);
  const major = v === null ? null : javaMajor(v);
  if (v === null) out.push({ status: 'fail', message: `Java was not found (tried '${c.java}'): TLC needs a Java runtime, ${MIN_JAVA} or later (or set tla.java in spec/config.json)` });
  else if (major !== null && major < MIN_JAVA) out.push({ status: 'fail', message: `${v}: TLC needs Java ${MIN_JAVA} or later` });
  else out.push({ status: 'ok', message: `${v} (${MIN_JAVA} or later)` });
  const { jar, pinned } = jarOf(ctx);
  const shown = path.relative(ctx.root, jar).startsWith('..') ? jar : path.relative(ctx.root, jar);
  if (!fs.existsSync(jar)) out.push({ status: 'fail', message: `the TLA+ tools are not fetched: no ${shown}; run: npm run spec -- fetch-tools` });
  else if (pinned && createHash('sha256').update(fs.readFileSync(jar)).digest('hex') !== TLA_TOOLS.sha256) out.push({ status: 'fail', message: `${shown} is not the pinned tla2tools.jar ${TLA_TOOLS.release} (its sha256 differs); run fetch-tools again` });
  else out.push({ status: 'ok', message: `the TLA+ tools are fetched: ${shown}${pinned ? ` (${TLA_TOOLS.release}, sha256 checked)` : ' (tla.jar in spec/config.json)'}` });
  // The proof system, when some node lists guarantees to prove.
  if (nodesHaveProved(ctx.root)) {
    const p = resolveProver(ctx.root, proverSettings(c));
    if ('error' in p) out.push({ status: 'fail', message: `a node says proved: and ${p.error}` });
    else {
      const where = path.relative(ctx.root, p.tlapm).startsWith('..') ? p.tlapm : path.relative(ctx.root, p.tlapm);
      // Which way the project names its prover: tla.tlapm, its own archive (tlapmUrl and tlapmSha256), a hash for the default address, or the tool's default.
      out.push({ status: 'ok', message: `the proof system is installed: ${where}, tlapm ${p.version} (${proverSourceText(p.source)}${p.source === 'tlapm' ? '' : '; archive sha256 checked'})` });
    }
  }
  return out;
}
