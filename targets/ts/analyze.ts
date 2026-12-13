// The ts target: reading a unit's TypeScript (contracts, citations, the per-file constraint
// scans) with the compiler API.

import * as fs from 'node:fs';
import * as path from 'node:path';
import ts from 'typescript';
import type { Citation, FileAnalysis, Spec } from '../../workflow/tools/target-api.ts';
import { cmp, isInside, parseIdList, relTo, splitLines, unitDirOf, unitFiles } from './host.ts';

// The requirement ID syntax (the core's ID_SRC, which the host lends as ID_SOURCE; held here
// too, because module-level expressions use it before any factory has run).
const ID_SRC = '[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+';
/** The IDs a test name starts with: `ID, ID: what it checks`. */
export const TEST_NAME_IDS_RE = new RegExp(`^(${ID_SRC}(?:, ${ID_SRC})*):`);
const RANDOM_RE =
  /^(randomBytes|randomUUID|randomInt|randomFill|randomFillSync|getRandomValues|webcrypto|pseudoRandomBytes|generateKey\w*|generatePrime\w*)$/;
const GLOBAL_OBJECTS = /^(globalThis|global|self|window)\./;
const NARROW_RE = /\/\/\s*narrow:/;
const TS_DIRECTIVE_RE = /(\/\/|\/\*).*@ts-(ignore|expect-error|nocheck)\b/;

function tsBlocks(lines: string[], start: number, end: number): { code: string; line: number }[] {
  const out: { code: string; line: number }[] = [];
  for (let i = start; i < end; i++) {
    if (/^\s*```\s*(ts|typescript)\b/.test(lines[i] ?? '')) {
      const body: string[] = [];
      let j = i + 1;
      while (j < end && !/^\s*```\s*$/.test(lines[j] ?? '')) body.push(lines[j++] ?? '');
      out.push({ code: body.join('\n'), line: i + 2 });
      i = j;
    }
  }
  return out;
}

function collectBindingNames(name: ts.BindingName, out: string[]): void {
  if (ts.isIdentifier(name)) out.push(name.text);
  else for (const el of name.elements) if (!ts.isOmittedExpression(el)) collectBindingNames(el.name, out);
}

/** Names declared at top level of the contract's ```ts blocks. */
export function contractNamesOf(code: string): { names: string[]; errors: string[] } {
  const errors: string[] = [];
  const diags = ts.transpileModule(code, {
    reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).diagnostics ?? [];
  for (const d of diags) {
    if (d.category === ts.DiagnosticCategory.Error) errors.push(ts.flattenDiagnosticMessageText(d.messageText, '\n'));
  }
  const sf = ts.createSourceFile('contract.ts', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const names: string[] = [];
  for (const st of sf.statements) {
    const mods = ts.canHaveModifiers(st) ? (ts.getModifiers(st) ?? []) : [];
    const isDefault = mods.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
    if (ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st)) {
      if (isDefault) names.push('default');
      else if (st.name) names.push(st.name.text);
    } else if (ts.isInterfaceDeclaration(st) || ts.isTypeAliasDeclaration(st) || ts.isEnumDeclaration(st)) {
      names.push(isDefault ? 'default' : st.name.text);
    } else if (ts.isModuleDeclaration(st)) {
      if (ts.isIdentifier(st.name)) names.push(st.name.text);
    } else if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) collectBindingNames(d.name, names);
    } else if (ts.isExportDeclaration(st)) {
      if (st.exportClause && ts.isNamedExports(st.exportClause)) {
        for (const el of st.exportClause.elements) names.push(el.name.text);
      } else if (st.exportClause && ts.isNamespaceExport(st.exportClause)) {
        names.push(st.exportClause.name.text);
      } else {
        errors.push('`export *` cannot be used in a contract (names must be listed)');
      }
    } else if (ts.isExportAssignment(st)) {
      names.push('default');
    } else if (ts.isImportDeclaration(st)) {
      // imports of dependency types are not part of the exported surface
    } else {
      errors.push(`unsupported statement in contract: ${st.getText(sf).split('\n')[0] ?? ''}`);
    }
  }
  return { names: [...new Set(names)].sort(cmp), errors };
}

/** The ts target's reading of a `## Contract` section: the names its ```ts blocks declare. */
export function tsContract(section: { text: string; line: number }): { names: string[]; errors: string[] } {
  const lines = splitLines(section.text);
  const blocks = tsBlocks(lines, 0, lines.length);
  const errors: string[] = [];
  if (blocks.length === 0) errors.push('Contract has no ```ts block');
  const r = contractNamesOf(blocks.map((b) => b.code).join('\n'));
  for (const e of r.errors) errors.push(`Contract: ${e}`);
  return { names: r.names, errors };
}

/** The ts target's node key: `randomness: true | false` (read on every node; never refused on another target's). */
export function tsReadNodeKeys(fm: ReadonlyMap<string, string | string[]>, report: (message: string) => void): Map<string, unknown> {
  const rnd = fm.get('randomness');
  if (rnd !== undefined && rnd !== 'true' && rnd !== 'false') report("'randomness' must be true or false");
  return new Map([['randomness', rnd === 'true']]);
}

// ---------------------------------------------------------------------------
// Source analysis

function dottedName(n: ts.Expression): string | null {
  if (ts.isIdentifier(n)) return n.text;
  if (ts.isPropertyAccessExpression(n)) {
    const l = dottedName(n.expression);
    return l === null ? null : `${l}.${n.name.text}`;
  }
  if (ts.isElementAccessExpression(n) && ts.isStringLiteralLike(n.argumentExpression)) {
    const l = dottedName(n.expression);
    return l === null ? null : `${l}.${n.argumentExpression.text}`;
  }
  if (ts.isParenthesizedExpression(n)) return dottedName(n.expression);
  return null;
}

function leftmostIdentifier(n: ts.Expression): string | null {
  let cur: ts.Expression = n;
  while (ts.isPropertyAccessExpression(cur) || ts.isElementAccessExpression(cur) || ts.isParenthesizedExpression(cur)) {
    cur = cur.expression;
  }
  return ts.isIdentifier(cur) ? cur.text : null;
}

/** Identifier used as a property/member name rather than a reference. */
function isNamePosition(id: ts.Identifier): boolean {
  const p = id.parent;
  if (ts.isPropertyAccessExpression(p)) return p.name === id;
  if (ts.isQualifiedName(p)) return p.right === id;
  if (
    ts.isPropertyAssignment(p) ||
    ts.isPropertyDeclaration(p) ||
    ts.isPropertySignature(p) ||
    ts.isMethodDeclaration(p) ||
    ts.isMethodSignature(p) ||
    ts.isGetAccessorDeclaration(p) ||
    ts.isSetAccessorDeclaration(p) ||
    ts.isEnumMember(p)
  ) {
    return p.name === id;
  }
  return false;
}

/** Identifier is only in a type position (cannot produce a runtime effect). */
function isTypeOnly(id: ts.Node): boolean {
  let cur: ts.Node = id;
  while (cur.parent && !ts.isStatement(cur.parent)) {
    const p: ts.Node = cur.parent;
    if (ts.isExpressionWithTypeArguments(p) && ts.isHeritageClause(p.parent) && p.parent.token === ts.SyntaxKind.ExtendsKeyword) {
      const owner = p.parent.parent;
      if (ts.isClassDeclaration(owner) || ts.isClassExpression(owner)) return false;
    }
    if (ts.isTypeNode(p)) return true;
    cur = p;
  }
  return ts.isTypeAliasDeclaration(cur.parent ?? cur) || ts.isInterfaceDeclaration(cur.parent ?? cur);
}

function testCallKind(call: ts.CallExpression): Citation['kind'] | null {
  const c = call.expression;
  if (ts.isIdentifier(c)) {
    if (c.text === 'test' || c.text === 'it') return 'test';
    if (c.text === 'describe' || c.text === 'suite') return 'suite';
    return null;
  }
  if (ts.isPropertyAccessExpression(c)) {
    const name = c.name.text;
    const obj = c.expression;
    if (ts.isIdentifier(obj) && ['test', 'it', 'describe', 'suite'].includes(obj.text)) {
      const isSuite = obj.text === 'describe' || obj.text === 'suite';
      if (name === 'skip' || name === 'todo') return isSuite ? 'suite' : 'skipped-test';
      if (name === 'only') return isSuite ? 'suite' : 'test';
      return null;
    }
    if ((name === 'test' || name === 'it') && call.arguments.length >= 2) return 'test';
    if ((name === 'describe' || name === 'suite') && call.arguments.length >= 2) return 'suite';
  }
  return null;
}

function hasSkipOption(call: ts.CallExpression): boolean {
  for (const a of call.arguments) {
    if (!ts.isObjectLiteralExpression(a)) continue;
    for (const p of a.properties) {
      if (!ts.isPropertyAssignment(p) && !ts.isShorthandPropertyAssignment(p)) continue;
      const n = p.name && ts.isIdentifier(p.name) ? p.name.text : '';
      if (n !== 'skip' && n !== 'todo') continue;
      if (ts.isPropertyAssignment(p) && p.initializer.kind === ts.SyntaxKind.FalseKeyword) continue;
      return true;
    }
  }
  return false;
}

/** Source files an in-place unit's code and checks are read from: TypeScript and JavaScript. */
export const SOURCE_RE = /\.(?:[mc]?[jt]s|[jt]sx)$/;
/** Test files node --test runs (TypeScript through type stripping, JavaScript as it is). */
export const RUNNABLE_TEST_RE = /\.test\.[mc]?[jt]s$/;

/** How the compiler parses a file, by its extension. */
function scriptKindOf(abs: string): ts.ScriptKind {
  if (/\.tsx$/.test(abs)) return ts.ScriptKind.TSX;
  if (/\.jsx$/.test(abs)) return ts.ScriptKind.JSX;
  if (/\.[mc]?js$/.test(abs)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

export function analyzeFile(abs: string, rel: string, inCheck: boolean, opts: { detScan: boolean; randomness: boolean }): FileAnalysis {
  const text = fs.readFileSync(abs, 'utf8');
  const lines = splitLines(text);
  const sf = ts.createSourceFile(abs, text, ts.ScriptTarget.Latest, true, scriptKindOf(abs));
  const isTest = inCheck && (abs.endsWith('.test.ts') || /\.test\.(?:[mc]?[jt]s|[jt]sx)$/.test(abs));
  const fa: FileAnalysis = { abs, rel, inCheck, isTest, imports: [], findings: [], citations: [], warnings: [] };
  const lineOf = (n: ts.Node): number => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const seen = new Set<string>();
  const find = (req: string, line: number, message: string): void => {
    const k = `${req}\0${line}\0${message}`;
    if (seen.has(k)) return;
    seen.add(k);
    fa.findings.push({ req, line, message });
  };
  const hasNarrow = (line: number): boolean => NARROW_RE.test(lines[line - 1] ?? '');
  const cryptoLocals = new Set<string>(['crypto']);
  const checkRandom = opts.detScan && !opts.randomness;
  const isCryptoModule = (s: string): boolean => s === 'node:crypto' || s === 'crypto';

  // Pre-pass: crypto imports.
  for (const st of sf.statements) {
    if (ts.isImportDeclaration(st) && ts.isStringLiteral(st.moduleSpecifier) && isCryptoModule(st.moduleSpecifier.text)) {
      const cl = st.importClause;
      if (cl?.name) cryptoLocals.add(cl.name.text);
      const nb = cl?.namedBindings;
      if (nb && ts.isNamespaceImport(nb)) cryptoLocals.add(nb.name.text);
      if (nb && ts.isNamedImports(nb) && checkRandom) {
        for (const el of nb.elements) {
          const imported = (el.propertyName ?? el.name).text;
          if (RANDOM_RE.test(imported)) {
            find('DET-2', lineOf(el), `imports ${imported} from node:crypto, but the node does not declare randomness: true`);
          }
        }
      }
    }
    if (ts.isExportDeclaration(st) && st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier) && isCryptoModule(st.moduleSpecifier.text) && checkRandom) {
      const ec = st.exportClause;
      if (!ec) find('DET-2', lineOf(st), 're-exports all of node:crypto (includes random functions)');
      else if (ts.isNamedExports(ec)) {
        for (const el of ec.elements) {
          const n = (el.propertyName ?? el.name).text;
          if (RANDOM_RE.test(n)) find('DET-2', lineOf(el), `re-exports ${n} from node:crypto`);
        }
      }
    }
  }

  const moduleText = (e: ts.Node | undefined): string | null =>
    e !== undefined && ts.isStringLiteralLike(e) ? e.text : null;

  const visit = (n: ts.Node): void => {
    // Imports
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier) {
      fa.imports.push({ spec: moduleText(n.moduleSpecifier), line: lineOf(n) });
    } else if (ts.isImportEqualsDeclaration(n) && ts.isExternalModuleReference(n.moduleReference)) {
      fa.imports.push({ spec: moduleText(n.moduleReference.expression), line: lineOf(n) });
    } else if (ts.isImportTypeNode(n)) {
      const a = n.argument;
      fa.imports.push({ spec: ts.isLiteralTypeNode(a) ? moduleText(a.literal) : null, line: lineOf(n) });
    } else if (ts.isCallExpression(n)) {
      const isImport = n.expression.kind === ts.SyntaxKind.ImportKeyword;
      const isRequire = ts.isIdentifier(n.expression) && n.expression.text === 'require' && n.arguments.length === 1;
      if (isImport || isRequire) {
        const spec = moduleText(n.arguments[0]);
        fa.imports.push({ spec, line: lineOf(n) });
        if (checkRandom && spec !== null && isCryptoModule(spec)) {
          find('DET-2', lineOf(n), 'dynamic import of node:crypto (random use cannot be ruled out)');
        }
      }
      // Test names
      if (isTest) {
        let kind = testCallKind(n);
        if (kind !== null) {
          if (kind === 'test' && hasSkipOption(n)) kind = 'skipped-test';
          const a0 = n.arguments[0];
          let name: string | null = null;
          const template = a0 !== undefined && ts.isTemplateExpression(a0);
          if (a0 && ts.isStringLiteralLike(a0)) name = a0.text;
          else if (a0 && ts.isTemplateExpression(a0)) name = a0.head.text;
          const line = lineOf(n);
          if (name === null) {
            if (kind === 'test') fa.warnings.push({ line, message: 'test name is not a string literal; it cannot be traced' });
          } else {
            const m = TEST_NAME_IDS_RE.exec(name);
            const ids = m ? (m[1] ?? '').split(', ') : [];
            fa.citations.push({ kind, ids, line, name, note: '', ...(template ? { template: true } : {}) });
            if (ids.length === 0 && kind === 'test') {
              fa.warnings.push({ line, message: `test name does not start with a requirement ID: '${name}'` });
            }
          }
        }
      }
    }
    // TS-3
    if (n.kind === ts.SyntaxKind.AnyKeyword) find('TS-3', lineOf(n), '`any` type');
    if (ts.isAsExpression(n) || ts.isTypeAssertionExpression(n)) {
      const t = n.type;
      const isConst = ts.isTypeReferenceNode(t) && ts.isIdentifier(t.typeName) && t.typeName.text === 'const';
      if (!isConst) {
        const tl = lineOf(t);
        const el = lineOf(n);
        if (!(hasNarrow(tl) || hasNarrow(tl - 1) || hasNarrow(el) || hasNarrow(el - 1))) {
          find('TS-3', tl, `cast \`${ts.isAsExpression(n) ? 'as ' : '<'}${t.getText(sf)}${ts.isAsExpression(n) ? '' : '>'}\` without a // narrow: comment`);
        }
      }
    }
    // DET-1
    if (opts.detScan) {
      if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) {
        const d = dottedName(n);
        if (d !== null) {
          const norm = d.replace(GLOBAL_OBJECTS, '');
          if (norm === 'Math.random' || norm === 'process.hrtime') find('DET-1', lineOf(n), `references ${norm}`);
          else if (norm !== d && (norm === 'Date' || norm === 'performance')) find('DET-1', lineOf(n), `references ${norm}`);
        }
      }
      if (ts.isIdentifier(n) && (n.text === 'Date' || n.text === 'performance') && !isNamePosition(n) && !isTypeOnly(n)) {
        find('DET-1', lineOf(n), `references ${n.text}`);
      }
    }
    // DET-2
    if (checkRandom && ts.isPropertyAccessExpression(n) && RANDOM_RE.test(n.name.text)) {
      const left = leftmostIdentifier(n.expression);
      if (left !== null && cryptoLocals.has(left)) {
        find('DET-2', lineOf(n), `calls crypto ${n.name.text}, but the node does not declare randomness: true`);
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);

  // Comments: req, req-none, ts directives.
  lines.forEach((l, i) => {
    const line = i + 1;
    if (TS_DIRECTIVE_RE.test(l)) find('TS-1', line, 'type-check suppression directive (@ts-ignore/@ts-expect-error/@ts-nocheck)');
    const none = /\/\/\s*req-none:\s*(.*)$/.exec(l);
    if (none) {
      const { ids, rest } = parseIdList(none[1] ?? '');
      const reason = rest.replace(/^[\s—–:-]+/, '').trim();
      if (ids.length === 0) find('TRACE-3', line, `malformed // req-none: comment: ${l.trim()}`);
      else if (reason === '') find('TRACE-2', line, `// req-none: ${ids.join(', ')} has no reason (expected '— <why>')`);
      if (ids.length > 0) fa.citations.push({ kind: 'req-none', ids, line, name: '', note: reason });
      return;
    }
    const req = /\/\/\s*req:\s*(.*)$/.exec(l);
    if (req) {
      const { ids } = parseIdList(req[1] ?? '');
      if (ids.length === 0) find('TRACE-3', line, `malformed // req: comment: ${l.trim()}`);
      else fa.citations.push({ kind: 'req', ids, line, name: '', note: '' });
    }
  });
  fa.citations.sort((a, b) => a.line - b.line);
  return fa;
}

/**
 * The source files of an in-place unit (spec-root-relative paths of its code and its checks, made
 * absolute), with whether each is a check: TypeScript and JavaScript (.ts .mts .cts .tsx .js .mjs
 * .cjs .jsx), since existing code is often JavaScript.
 */
export function inPlaceTsFiles(spec: Spec, id: string): { abs: string; inCheck: boolean }[] {
  const ip = spec.nodes.get(id)?.inPlace ?? null;
  if (ip === null) return [];
  const ts = (rel: string): boolean => SOURCE_RE.test(rel);
  return [...ip.code.filter(ts).map((rel) => ({ abs: path.resolve(spec.root, rel), inCheck: false })), ...ip.checks.filter(ts).map((rel) => ({ abs: path.resolve(spec.root, rel), inCheck: true }))];
}

/** analyzeUnit for a ts unit: every .ts file of gen/<id>/; for an in-place unit, the TypeScript and JavaScript files of its code and its checks. */
export function analyzeTsUnit(spec: Spec, id: string, detScan: boolean): FileAnalysis[] {
  const node = spec.nodes.get(id);
  if (node?.inPlace != null) {
    // A none-citation counts in any code file of an in-place unit (it has no index.ts).
    return inPlaceTsFiles(spec, id).map(({ abs, inCheck }) => analyzeFile(abs, relTo(spec.root, abs), inCheck, { detScan: detScan && !inCheck, randomness: node.keys.get('randomness') === true }));
  }
  const dir = unitDirOf(spec.root, id);
  const checkDir = path.join(dir, 'check');
  const out: FileAnalysis[] = [];
  for (const abs of unitFiles(spec.root, id).values()) {
    if (!abs.endsWith('.ts')) continue;
    const inCheck = isInside(abs, checkDir);
    const fa = analyzeFile(abs, relTo(spec.root, abs), inCheck, { detScan: detScan && !inCheck, randomness: node?.keys.get('randomness') === true });
    // A none-citation counts only in index.ts (elsewhere it is a TRACE-2 finding).
    for (const c of fa.citations) if (c.kind === 'req-none' && abs !== path.join(dir, 'index.ts')) c.counts = false;
    out.push(fa);
  }
  return out;
}

