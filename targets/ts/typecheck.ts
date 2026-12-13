// The ts target: the typecheck of its units, and its constraint findings (TS-n, BOUND-n,
// NODEPS-1, DET-n, NQ-1, and where a none-citation may stand).

import * as fs from 'node:fs';
import { isBuiltin } from 'node:module';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import type { Finding, TargetFindings, UnitView } from '../../workflow/tools/target-api.ts';
import { cmp, isInside, relTo, unitDirOf, unitFiles } from './host.ts';
import { analyzeTsUnit, inPlaceTsFiles } from './analyze.ts';

interface TypecheckResult {
  program: ts.Program;
  diags: { file: string | null; line: number; code: number; message: string }[];
  configProblems: { req: string; message: string }[];
}

function typecheck(root: string, files: string[]): TypecheckResult {
  const configProblems: { req: string; message: string }[] = [];
  const configPath = path.join(root, 'tsconfig.json');
  let options: ts.CompilerOptions = {
    strict: true,
    noUncheckedIndexedAccess: true,
    exactOptionalPropertyTypes: true,
    erasableSyntaxOnly: true,
    verbatimModuleSyntax: true,
    allowImportingTsExtensions: true,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    target: ts.ScriptTarget.ES2023,
    types: ['node'],
    skipLibCheck: true,
  };
  if (!fs.existsSync(configPath)) {
    configProblems.push({ req: 'TS-1', message: 'no tsconfig.json at the repository root' });
  } else {
    const cfg = ts.readConfigFile(configPath, (p) => ts.sys.readFile(p));
    if (cfg.error) {
      configProblems.push({ req: 'TS-1', message: `tsconfig.json: ${ts.flattenDiagnosticMessageText(cfg.error.messageText, '\n')}` });
    } else {
      const parsed = ts.parseJsonConfigFileContent(cfg.config, ts.sys, root, undefined, configPath);
      for (const e of parsed.errors) {
        if (e.code === 18003) continue; // "No inputs were found" — we supply root files ourselves
        configProblems.push({ req: 'TS-1', message: `tsconfig.json: ${ts.flattenDiagnosticMessageText(e.messageText, '\n')}` });
      }
      options = parsed.options;
    }
  }
  for (const k of ['strict', 'noUncheckedIndexedAccess', 'exactOptionalPropertyTypes'] as const) {
    if (options[k] !== true) configProblems.push({ req: 'TS-1', message: `tsconfig.json does not enable ${k}` });
  }
  if (options.erasableSyntaxOnly !== true) configProblems.push({ req: 'TS-2', message: 'tsconfig.json does not enable erasableSyntaxOnly' });
  const program = ts.createProgram({ rootNames: files, options: { ...options, noEmit: true } });
  const diags: TypecheckResult['diags'] = [];
  for (const d of ts.getPreEmitDiagnostics(program)) {
    if (d.category !== ts.DiagnosticCategory.Error) continue;
    const message = ts.flattenDiagnosticMessageText(d.messageText, '\n');
    if (d.file) {
      const line = d.start === undefined ? 1 : d.file.getLineAndCharacterOfPosition(d.start).line + 1;
      diags.push({ file: path.resolve(d.file.fileName), line, code: d.code, message: `TS${d.code}: ${message}` });
    } else {
      diags.push({ file: null, line: 0, code: d.code, message: `TS${d.code}: ${message}` });
    }
  }
  return { program, diags, configProblems };
}

/**
 * The ts target's constraint findings: one typecheck over every unit's files, then per unit the
 * non-.ts sources, TS-1/TS-2 from the compiler, the per-file findings and imports (TS-3, DET-n,
 * BOUND-1/3, NODEPS-1), BOUND-2 (index.ts exports vs the contract), the placement of
 * `// req-none:` (TRACE-2) and NQ-1. TRACE-1..3 proper are the core's.
 *
 * An in-place unit (its node's `code:` and `checks:`): its files are typechecked in a program of
 * their own (existing code never adds a diagnostic to a generated unit); BOUND-1 reads its own
 * files where gen/<id>/ would be, and an in-place dependency's code beside a generated one's
 * index.ts; BOUND-2 and BOUND-3 (index.ts against the contract, checks through index.ts) and the
 * index.ts rule of `// req-none:` do not apply to it. Which of these constraints apply to it at
 * all is the core's decision (a `scope: all` constraint does not).
 */
export function tsFindings(units: UnitView[]): Map<string, TargetFindings> {
  const out = new Map<string, TargetFindings>();
  const first = units[0];
  if (first === undefined) return out;
  const { spec } = first;
  const { root } = spec;
  const genDir = path.join(root, 'gen');
  const tsFiles: string[] = [];
  const inPlaceFiles: string[] = [];
  for (const u of units) {
    // Only TypeScript files go into the in-place program: JavaScript is read for citations, not type checked.
    if (u.node?.inPlace != null) inPlaceFiles.push(...inPlaceTsFiles(spec, u.id).map((f) => f.abs).filter((abs) => /\.[mc]?ts$/.test(abs)));
    else for (const abs of unitFiles(root, u.id).values()) if (abs.endsWith('.ts')) tsFiles.push(abs);
  }
  const tc = typecheck(root, tsFiles);
  const tcInPlace = inPlaceFiles.length > 0 ? typecheck(root, inPlaceFiles) : null;
  const checker = tc.program.getTypeChecker();
  /** The code files of each in-place unit, absolute: what an in-place dependency may be used through. */
  const inPlaceCode = new Map<string, Set<string>>();
  for (const n of spec.nodes.values()) if (n.inPlace !== null) inPlaceCode.set(n.id, new Set(n.inPlace.code.map((rel) => path.resolve(root, rel))));

  for (const u of units) {
    const { id, node } = u;
    if (node === null) continue;
    const ip = node.inPlace;
    const dir = unitDirOf(root, id);
    const checkDir = path.join(dir, 'check');
    const indexAbs = path.join(dir, 'index.ts');
    const findings = new Map<string, Finding[]>();
    const warnings: Finding[] = [];
    const add = (req: string, file: string, line: number, message: string): void => {
      const arr = findings.get(req) ?? [];
      arr.push({ file, line, message });
      findings.set(req, arr);
    };
    // Root-relative path → absolute: gen/<id>/'s files, or an in-place unit's code and checks.
    const files = ip !== null
      ? new Map([...ip.code, ...ip.checks].map((rel) => [rel, path.resolve(root, rel)]))
      : new Map([...unitFiles(root, id)].map(([rel, abs]) => [`gen/${id}/${rel}`, abs]));
    const own = new Set(files.values());
    const mine = (abs: string): boolean => (ip !== null ? own.has(abs) : isInside(abs, dir));
    const analyses = u.analyses ?? analyzeTsUnit(spec, id, true);

    // Non-TS sources escape the typecheck.
    for (const [rel] of files) {
      if (/\.(m?js|cjs|mts|cts|tsx|jsx)$/.test(rel)) add('TS-1', rel, 0, 'non-.ts source file is not type-checked');
    }

    // TS-1 / TS-2 from the compiler.
    const unitTc = ip !== null && tcInPlace !== null ? tcInPlace : tc;
    for (const p of unitTc.configProblems) add(p.req, 'tsconfig.json', 0, p.message);
    for (const d of unitTc.diags) {
      if (d.file === null) add('TS-1', '(global)', 0, d.message);
      else if (mine(d.file)) add(d.code === 1294 ? 'TS-2' : 'TS-1', relTo(root, d.file), d.line, d.message);
    }

    // Per-file findings and imports.
    for (const fa of analyses) {
      for (const f of fa.findings) add(f.req, fa.rel, f.line, f.message);
      for (const w of fa.warnings) warnings.push({ file: fa.rel, line: w.line, message: w.message });
      for (const imp of fa.imports) {
        if (imp.spec === null) {
          add('BOUND-1', fa.rel, imp.line, 'non-literal module specifier cannot be verified');
          continue;
        }
        const s = imp.spec;
        if (s.startsWith('node:')) {
          if (!isBuiltin(s)) add('NODEPS-1', fa.rel, imp.line, `'${s}' is not a Node built-in`);
          continue;
        }
        if (s.startsWith('.') || s.startsWith('/') || s.startsWith('file:')) {
          if (!s.endsWith('.ts') && !s.endsWith('.json')) add('TS-2', fa.rel, imp.line, `relative import '${s}' must carry the .ts extension`);
          const target = s.startsWith('file:') ? fileURLToPath(s) : path.resolve(path.dirname(fa.abs), s);
          if (ip !== null) {
            // An in-place unit: its own files, a dependency's index.ts in gen/, an in-place dependency's code.
            const fromGenIp = path.relative(genDir, target).split(path.sep);
            const viaGen = !path.relative(genDir, target).startsWith('..') && node.depends.includes(fromGenIp[0] ?? '') && fromGenIp.length === 2 && fromGenIp[1] === 'index.ts';
            const viaInPlace = node.depends.some((d) => inPlaceCode.get(d)?.has(target) === true);
            if (!own.has(target) && !viaGen && !viaInPlace) add('BOUND-1', fa.rel, imp.line, `imports '${s}', which is neither a file of the in-place unit nor a dependency's contract (gen/<dep>/index.ts, or the code of an in-place dependency)`);
            continue;
          }
          if (isInside(target, dir)) {
            if (fa.inCheck && !isInside(target, checkDir) && target !== indexAbs) {
              add('BOUND-3', fa.rel, imp.line, `imports '${s}'; checks may import the unit only through gen/${id}/index.ts`);
            }
            continue;
          }
          const fromGen = path.relative(genDir, target);
          if (!fromGen.startsWith('..') && !path.isAbsolute(fromGen) && fromGen !== '') {
            const parts = fromGen.split(path.sep);
            const dep = parts[0] ?? '';
            if (!node.depends.includes(dep)) add('BOUND-1', fa.rel, imp.line, `imports gen/${dep}, which is not in depends`);
            else if (parts.length !== 2 || parts[1] !== 'index.ts') {
              add('BOUND-1', fa.rel, imp.line, `imports '${s}'; dependency ${dep} may be used only through gen/${dep}/index.ts`);
            }
            continue;
          }
          add('BOUND-1', fa.rel, imp.line, `imports '${s}', which is outside gen/`);
          continue;
        }
        add('NODEPS-1', fa.rel, imp.line, isBuiltin(s) ? `built-in '${s}' must be imported as 'node:${s}'` : `imports npm package '${s}'`);
        add('BOUND-1', fa.rel, imp.line, `'${s}' is not a unit file, a dependency's index.ts, or a node: built-in`);
      }
    }

    // BOUND-2: exports of index.ts vs contract names (an in-place unit has no index.ts to compare).
    const indexRel = `gen/${id}/index.ts`;
    const sf = tc.program.getSourceFile(indexAbs);
    if (ip !== null) {
      // nothing: BOUND-2 does not apply to an in-place unit
    } else if (!sf) add('BOUND-2', indexRel, 0, 'index.ts does not exist');
    else {
      const msym = checker.getSymbolAtLocation(sf);
      const exported = new Map<string, ts.Symbol>();
      for (const s of msym ? checker.getExportsOfModule(msym) : []) exported.set(s.name, s);
      const want = new Set(node.contractNames);
      for (const n of node.contractNames) {
        if (!exported.has(n)) add('BOUND-2', node.file, node.contractLine, `contract name '${n}' is not exported from index.ts`);
      }
      for (const [n, s] of [...exported].sort((a, b) => cmp(a[0], b[0]))) {
        if (want.has(n)) continue;
        const decl = s.declarations?.[0];
        const dsf = decl?.getSourceFile();
        const where = decl && dsf ? { file: relTo(root, path.resolve(dsf.fileName)), line: dsf.getLineAndCharacterOfPosition(decl.getStart(dsf)).line + 1 } : { file: indexRel, line: 1 };
        add('BOUND-2', where.file, where.line, `index.ts exports '${n}', which is not in the contract`);
      }
    }

    // Where a none-citation may stand (TRACE-2), and whether an NQ-1 test exists.
    const testIds = new Set<string>();
    for (const fa of analyses) {
      for (const c of fa.citations) {
        for (const cid of c.ids) {
          if (c.kind === 'req-none' && fa.abs !== indexAbs && ip === null) add('TRACE-2', fa.rel, c.line, `// req-none: must be in index.ts`);
          if (c.kind === 'test') testIds.add(cid);
        }
      }
    }
    if (!testIds.has('NQ-1')) add('NQ-1', `gen/${id}/check`, 0, 'no test whose name starts with NQ-1 (scaling test)');
    out.set(id, { byRequirement: findings, warnings });
  }
  return out;
}

