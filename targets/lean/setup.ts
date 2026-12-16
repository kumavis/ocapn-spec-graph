// What the lean target sets up in a project (`init`) and checks of it (`doctor`): the ignore line
// of its tools directory, and the Lean toolchain (the pinned one fetch-lean unpacks, or the
// project's own).

import * as fs from 'node:fs';
import * as path from 'node:path';
import type { DoctorLine, InitPlan, SetupContext } from '../../workflow/tools/target-api.ts';
import { LEAN_TOOLCHAIN, leanLoadConfig } from './lean.ts';
import { defaultToolchainPath, resolveToolchainAt } from './tools.ts';

/** `init`: the ignore line of the tools directory, and a note to fetch the toolchain while it is absent. */
export function leanInit(ctx: SetupContext): InitPlan {
  const c = leanLoadConfig(ctx.config, ctx.root).config;
  const fetched = c.toolchain !== null || fs.existsSync(path.join(defaultToolchainPath(ctx.root), 'bin', 'lean'));
  return {
    ignore: ['.tools/'],
    notes: fetched ? [] : [`run: npm run spec -- fetch-lean (once per checkout: it downloads the pinned Lean ${LEAN_TOOLCHAIN.version} toolchain, about 660 MB, and unpacks it into .tools/, about 3.6 GB; Linux x86_64 only: elsewhere install Lean yourself and set lean.toolchain in spec/config.json)`],
  };
}

/** `doctor`: the toolchain runs and has leanchecker. */
export function leanDoctor(ctx: SetupContext): DoctorLine[] {
  const c = leanLoadConfig(ctx.config, ctx.root).config;
  const tc = resolveToolchainAt(ctx.root, c.toolchain);
  if ('error' in tc) return [{ status: 'fail', message: tc.error.replace('specgraph --root <project> fetch-lean', 'npm run spec -- fetch-lean') }];
  const shown = path.relative(ctx.root, tc.dir).startsWith('..') ? tc.dir : path.relative(ctx.root, tc.dir);
  return [{ status: 'ok', message: `${tc.version}: ${shown}/${c.toolchain === null ? ` (the pinned ${LEAN_TOOLCHAIN.version}, fetched by fetch-lean)` : ' (lean.toolchain in spec/config.json)'}` }];
}
