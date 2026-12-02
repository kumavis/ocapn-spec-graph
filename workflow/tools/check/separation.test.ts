// The core names and imports no target (design/separation-design.md, section 5):
//   1. the core (workflow/tools/*.ts) imports only node: built-ins and other core modules at run
//      time, never the `typescript` package, and no string literal or identifier in it names a
//      target or a target's tools;
//   2. the core runs without the `typescript` package: `status` on a text-target project with
//      a loader hook that refuses it;
//   3. a target (the example in workflow/examples/, the reference ones in targets/ when that
//      directory exists) imports the core only as types, so the run-time dependency points one
//      way: the core lends a target what it needs through `host`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import test from 'node:test';
import ts from 'typescript';
import { REPO } from './fixture.ts';
import { makeTextFixture } from './text-fixture.ts';

const TOOLS = path.join(REPO, 'tools');
/** The reference targets, a sibling of the workflow directory; absent in a published copy of the workflow alone. */
const TARGETS = path.join(REPO, '..', 'targets');

/** The core's modules: the .ts files directly in workflow/tools/. */
const coreFiles = (): string[] => fs.readdirSync(TOOLS).filter((f) => f.endsWith('.ts')).sort().map((f) => path.join(TOOLS, f));

/** Words of an identifier (camelCase, PascalCase, snake_case and SCREAMING_CASE split), lowercased. */
const words = (id: string): string[] => id.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').split(/[\s_$]+/).filter((w) => w !== '').map((w) => w.toLowerCase());

/** Identifier words that name a target or its tools. */
const NAMED_WORDS = new Set(['ts', 'tla', 'tlc', 'sany', 'tsc', 'tsconfig', 'java', 'typescript']);
/** Text in a string literal that names a target or its tools. */
const NAMED_TEXT: RegExp[] = [/^ts$/, /^tla$/, /\btla\b/i, /\bTLC\b/, /\bSANY\b/, /\btsc\b/, /tsconfig/, /\.test\.ts\b/, /\bindex\.ts\b/, /--test\b/, /AssertionError/, /ERR_ASSERTION/, /\bjava\b/i, / \.ts\b/, /\bcheck\/\w+\.ts\b/];

/**
 * TEMPORARY (stage 2, step 7): what the core still names and imports until the reference
 * targets move out of it (step 8), as `<file>: <what>` (line numbers left out). Step 8 empties it.
 */
const UNTIL_THE_MOVE = new Set<string>([
  "specgraph.ts: type import of './tla/tla.ts'",
  "targets.ts: import of './tla/target.ts'",
  "targets.ts: import of './ts/target.ts'",
  'specgraph-svg.ts: string ".ts"',
  'specgraph.ts: identifier tla',
  'specgraph.ts: identifier TlaConfig',
  'specgraph.ts: string "tla"',
  'specgraph.ts: regex "/^adv-[^/]*.test.ts$/"',
  'specgraph.ts: string "; after it only adv-*.test.ts files may be added. Put the..."',
  'mutate.ts: string "\' is not an implementation .ts file of gen/"',
  'compare.ts: string "check/compare.ts produced different cases for the two gen..."',
  'specgraph.ts: string "usage: specgraph [--root <dir>] [--json] <command>\\n  stat..."',
  'targets.ts: string "ts"',
  'targets.ts: identifier tsFactory',
  'targets.ts: identifier tlaFactory',
  'targets.ts: string "tla"',
]);
const notYet = (finding: string): boolean => !UNTIL_THE_MOVE.has(finding.replace(/:\d+: /, ': '));
/** Where `node_modules` may appear: where the core refuses it (the loader) or skips it (the site's walk). */
const NODE_MODULES_OK = new Set(['targets.ts', 'site.ts']);
/** Where a `.ts` file may be singled out: the site, which describes the tool's own modules (the tool runs on Node's type stripping). */
const TS_FILES_OK = new Set(['site.ts']);

/** What a file of the core names: `<file>:<line>: <what>`. */
function namings(file: string): string[] {
  const text = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const base = path.basename(file);
  const out: string[] = [];
  const at = (n: ts.Node): string => `${base}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`;
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) return; // module specifiers: the import scan's
    if (ts.isIdentifier(n) || ts.isPrivateIdentifier(n)) {
      const hit = words(n.text).find((w) => NAMED_WORDS.has(w));
      if (hit !== undefined) out.push(`${at(n)}: identifier ${n.text}`);
    } else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || ts.isRegularExpressionLiteral(n)) {
      const s = ts.isRegularExpressionLiteral(n) ? n.text.replaceAll('\\', '') : n.text;
      if (ts.isCallExpression(n.parent) && n.parent.expression.kind === ts.SyntaxKind.ImportKeyword) return;
      const hit = NAMED_TEXT.find((re) => re.test(s)) ?? (s === '.ts' && !TS_FILES_OK.has(base) ? /\.ts/ : undefined);
      if (hit !== undefined) out.push(`${at(n)}: ${ts.isRegularExpressionLiteral(n) ? 'regex' : 'string'} ${JSON.stringify(s.length > 60 ? `${s.slice(0, 57)}...` : s)}`);
      if (s.includes('node_modules') && !NODE_MODULES_OK.has(base)) out.push(`${at(n)}: string names node_modules`);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

/** A module's imports and re-exports: specifier, whether only types, line. */
function importsOf(file: string): { spec: string; typeOnly: boolean; line: number }[] {
  const text = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const out: { spec: string; typeOnly: boolean; line: number }[] = [];
  const line = (n: ts.Node): number => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const visit = (n: ts.Node): void => {
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier !== undefined && ts.isStringLiteral(n.moduleSpecifier)) {
      const clause = ts.isImportDeclaration(n) ? n.importClause : undefined;
      const typeOnly = ts.isImportDeclaration(n)
        ? clause !== undefined && (clause.isTypeOnly || (clause.name === undefined && clause.namedBindings !== undefined && ts.isNamedImports(clause.namedBindings) && clause.namedBindings.elements.length > 0 && clause.namedBindings.elements.every((e) => e.isTypeOnly)))
        : n.isTypeOnly || (n.exportClause !== undefined && ts.isNamedExports(n.exportClause) && n.exportClause.elements.every((e) => e.isTypeOnly));
      out.push({ spec: n.moduleSpecifier.text, typeOnly, line: line(n) });
    } else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const a = n.arguments[0];
      out.push({ spec: a !== undefined && ts.isStringLiteral(a) ? a.text : '(computed)', typeOnly: false, line: line(n) });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

test('separation: the core imports only node: built-ins and core modules at run time', () => {
  const core = new Set(coreFiles());
  const findings: string[] = [];
  for (const file of core) {
    for (const i of importsOf(file)) {
      if (i.spec.startsWith('node:')) continue;
      const resolved = i.spec.startsWith('.') ? path.resolve(path.dirname(file), i.spec) : null;
      if (resolved !== null && core.has(resolved)) continue;
      if (i.typeOnly && resolved !== null && core.has(resolved)) continue;
      findings.push(`${path.basename(file)}:${i.line}: ${i.typeOnly ? 'type ' : ''}import of '${i.spec}'`);
    }
  }
  assert.deepEqual(findings.filter(notYet), []);
});

test('separation: no string literal or identifier of the core names a target or its tools', () => {
  const findings = coreFiles().flatMap(namings);
  assert.deepEqual(findings.filter(notYet), []);
});

// TEMPORARY (step 7): todo until the built-in targets, which import typescript, leave the core (step 8).
test('separation: the core runs without the typescript package', { todo: 'the built-in targets are still imported by the core' }, () => {
  const f = makeTextFixture();
  try {
    const hook = path.join(f.root, 'no-typescript.mjs');
    fs.writeFileSync(
      hook,
      [
        "import { registerHooks } from 'node:module';",
        'registerHooks({ resolve(specifier, context, next) {',
        "  if (specifier === 'typescript' || specifier.startsWith('typescript/')) throw new Error('the core imported typescript');",
        '  return next(specifier, context);',
        '} });',
        '',
      ].join('\n'),
    );
    const r = spawnSync(process.execPath, ['--import', hook, path.join(TOOLS, 'specgraph.ts'), '--root', f.root, 'status'], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /alpha {2}missing/);
    const c = spawnSync(process.execPath, ['--import', hook, path.join(TOOLS, 'specgraph.ts'), '--root', f.root, 'check'], { encoding: 'utf8' });
    assert.equal(c.status, 0, c.stdout + c.stderr);
  } finally {
    f.cleanup();
  }
});

/** The code of every target present: the example (workflow/examples/*) and the reference targets (targets/*), check/ excluded. */
function targetFiles(): string[] {
  const dirs = [path.join(REPO, 'examples'), TARGETS].filter((d) => fs.existsSync(d));
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (e.name === 'node_modules' || e.name === 'check' || e.name.startsWith('.')) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && e.name.endsWith('.ts')) out.push(p);
    }
  };
  for (const d of dirs) walk(d);
  return out;
}

test('separation: a target imports the core only as types', () => {
  const files = targetFiles();
  assert.ok(files.some((f) => f.endsWith(path.join('text-target', 'target.ts'))), 'expected to scan the example text target');
  const findings: string[] = [];
  for (const file of files) {
    for (const i of importsOf(file)) {
      if (!i.spec.startsWith('.')) continue;
      const resolved = path.resolve(path.dirname(file), i.spec);
      const inCore = resolved.startsWith(TOOLS + path.sep);
      if (inCore && !(i.typeOnly && path.basename(resolved) === 'target-api.ts')) findings.push(`${path.relative(path.join(REPO, '..'), file)}:${i.line}: ${i.typeOnly ? 'type ' : ''}import of '${i.spec}'`);
    }
  }
  assert.deepEqual(findings, []);
});
