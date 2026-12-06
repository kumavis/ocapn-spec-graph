// What the ts target sets up in a project (`init`) and checks of it (`doctor`): the strict
// tsconfig.json at the spec root, ES modules for gen/, and the packages the target loads.

import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import type { DoctorLine, InitPlan, SetupContext } from '../../workflow/tools/target-api.ts';

/** The tsconfig.json the spec root must hold (TS-1, TS-2); ADOPTING.md, "Setup", gives the same text. */
export const TSCONFIG_TEMPLATE = path.join(import.meta.dirname, 'tsconfig.template.json');

/** The packages the target needs, as ADOPTING.md, "Packages", installs them. */
export const PACKAGES = ['typescript@~6.0.3', '@types/node@~22.20.5'];

/** `init`: the tsconfig.json, and "type": "module" in the spec root's package.json (created there when it has none). */
export function tsInit(ctx: SetupContext): InitPlan {
  const notes = ["ask the owner which units no-deps, deterministic and non-quadratic cover (this target's ADOPTING.md, section 3, \"Constraints\")"];
  for (const l of tsPackages(ctx)) if (l.status !== 'ok') notes.push(`${l.message}`);
  return {
    files: [{ path: 'tsconfig.json', content: fs.readFileSync(TSCONFIG_TEMPLATE, 'utf8') }],
    // At the spec root: in a new repository its package.json (as `npm pkg set type=module`); in a
    // subdirectory of an existing one, a package.json of its own, so existing .js files keep their meaning.
    json: [{ path: 'package.json', fields: { type: 'module' }, create: { private: true } }],
    notes,
  };
}

/** Whether `spec` resolves from `dir`. */
function resolves(dir: string, spec: string): boolean {
  try {
    createRequire(path.join(dir, 'package.json')).resolve(spec);
    return true;
  } catch {
    return false;
  }
}

/** The packages, from the target's directory (it imports typescript) and from the spec root (the typecheck's types). */
function tsPackages(ctx: SetupContext): DoctorLine[] {
  const out: DoctorLine[] = [];
  for (const [where, dir] of [['the target', ctx.moduleDir], ['the spec root', ctx.root]] as const) {
    const missing = [['typescript', 'typescript'], ['@types/node', '@types/node/package.json']].filter(([, s]) => !resolves(dir, s ?? '')).map(([n]) => n);
    out.push(
      missing.length === 0
        ? { status: 'ok', message: `typescript and @types/node resolve from ${where}` }
        : { status: 'fail', message: `${missing.join(' and ')} ${missing.length === 1 ? 'does' : 'do'} not resolve from ${where}: npm install --save-dev ${PACKAGES.join(' ')} at the repository root` },
    );
  }
  return out;
}

/** The nearest package.json from `dir` upward. */
function nearestPackage(dir: string): string | null {
  for (let d = path.resolve(dir); ; d = path.dirname(d)) {
    const p = path.join(d, 'package.json');
    if (fs.existsSync(p)) return p;
    if (path.dirname(d) === d) return null;
  }
}

/** `doctor`: the packages, the tsconfig.json at the spec root, and ES modules for gen/. */
export function tsDoctor(ctx: SetupContext): DoctorLine[] {
  const out = tsPackages(ctx);
  const cfg = path.join(ctx.root, 'tsconfig.json');
  if (!fs.existsSync(cfg)) out.push({ status: 'fail', message: 'no tsconfig.json at the spec root (TS-1, TS-2): run init, or copy tsconfig.template.json of this target there' });
  else {
    let same = false;
    try {
      same = JSON.stringify(JSON.parse(fs.readFileSync(cfg, 'utf8'))) === JSON.stringify(JSON.parse(fs.readFileSync(TSCONFIG_TEMPLATE, 'utf8')));
    } catch {
      same = false;
    }
    out.push(same ? { status: 'ok', message: 'tsconfig.json at the spec root is the strict one' } : { status: 'note', message: "tsconfig.json at the spec root differs from this target's tsconfig.template.json (TS-1 and TS-2 rest on it: read the difference)" });
  }
  const pkg = nearestPackage(path.join(ctx.root, 'gen'));
  let type: unknown;
  try {
    type = pkg === null ? undefined : (JSON.parse(fs.readFileSync(pkg, 'utf8')) as Record<string, unknown>)['type']; // narrow: a package.json is an object
  } catch {
    type = undefined;
  }
  out.push(
    type === 'module'
      ? { status: 'ok', message: `gen/ is ES modules ("type": "module" in ${path.relative(ctx.root, pkg ?? '') || 'package.json'})` }
      : { status: 'fail', message: `gen/ is not ES modules: ${pkg === null ? 'no package.json above it (run init)' : `${path.relative(ctx.root, pkg) || 'package.json'} has no "type": "module" (run init; where init kept another "type", in a new repository run npm pkg set type=module)`}` },
  );
  return out;
}
