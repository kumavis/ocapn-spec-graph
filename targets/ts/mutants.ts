// The ts target's mutation operators: single source-level edits of a unit's implementation
// .ts files, generated from the TypeScript AST, each with a stable id; and whether a mutated file
// parses and loads.

import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import type { MutantEdit as Mutant } from '../../workflow/tools/target-api.ts';
import { cmp, firstLine, isImplFile, runSupervisedAsync, sha256, unitFiles } from './host.ts';

/** The mechanical operators, in the order reports list them. */
export const OPERATORS = ['cmp', 'num', 'arith', 'cond', 'guard', 'str', 'call', 'swap'] as const;
export type Operator = (typeof OPERATORS)[number];
// ---------------------------------------------------------------------------
// Generation

const REQ_COMMENT_RE = /\/\/\s*req(?:-none)?:[^\n]*/g;
/** A string literal that looks like an error code: no spaces, short. */
const CODE_RE = /^[A-Za-z][\w.:-]{0,63}$/;
/** Names that usually hold numbers (lengths, offsets, counters, limits, UPPER_CASE constants). */
const NUMERIC_NAME_RE =
  /^(?:[ijkmn]|len|pos|off|idx|count|total|start|end|size|width|depth|limit|max|min|offset|index|length)$|(?:Len|Length|Pos|Off|Offset|Idx|Index|Count|Total|Start|End|Size|Width|Depth|Limit|Max|Min)$|^[A-Z][A-Z0-9_]*$/;
const COMPARATOR_NAME_RE = /compar|^cmp/i;

const K = ts.SyntaxKind;
const CMP_SWAPS = new Map<ts.SyntaxKind, string[]>([
  [K.LessThanToken, ['<=', '>']],
  [K.LessThanEqualsToken, ['<', '>=']],
  [K.GreaterThanToken, ['>=', '<']],
  [K.GreaterThanEqualsToken, ['>', '<=']],
  [K.EqualsEqualsEqualsToken, ['!==']],
  [K.ExclamationEqualsEqualsToken, ['===']],
  [K.EqualsEqualsToken, ['!=']],
  [K.ExclamationEqualsToken, ['==']],
]);
const NUMERIC_BINARY = new Set<ts.SyntaxKind>([
  K.AsteriskToken, K.SlashToken, K.PercentToken, K.AsteriskAsteriskToken, K.MinusToken, K.LessThanLessThanToken,
  K.GreaterThanGreaterThanToken, K.GreaterThanGreaterThanGreaterThanToken, K.AmpersandToken, K.BarToken, K.CaretToken,
]);

/** Type-only syntax, import/export declarations and overload signatures: never mutated. */
function isOffLimits(n: ts.Node): boolean {
  if (ts.isTypeNode(n)) return true;
  if (ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n) || ts.isModuleDeclaration(n) || ts.isEnumDeclaration(n)) return true;
  if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isImportEqualsDeclaration(n)) return true;
  if (ts.isHeritageClause(n) && n.token === K.ImplementsKeyword) return true;
  if ((ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n) || ts.isConstructorDeclaration(n)) && n.body === undefined) return true;
  if (ts.canHaveModifiers(n) && (ts.getModifiers(n) ?? []).some((m) => m.kind === K.DeclareKeyword)) return true;
  if (ts.isCallExpression(n) && (n.expression.kind === K.ImportKeyword || (ts.isIdentifier(n.expression) && n.expression.text === 'require'))) return true;
  return false;
}

function numericLooking(e: ts.Expression): boolean {
  if (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e) || ts.isAsExpression(e) || ts.isSatisfiesExpression(e)) return numericLooking(e.expression);
  if (ts.isNumericLiteral(e) || ts.isBigIntLiteral(e) || ts.isPostfixUnaryExpression(e)) return true;
  if (ts.isPrefixUnaryExpression(e)) return e.operator !== K.ExclamationToken;
  if (ts.isBinaryExpression(e)) {
    const k = e.operatorToken.kind;
    if (NUMERIC_BINARY.has(k)) return true;
    return k === K.PlusToken && numericLooking(e.left) && numericLooking(e.right);
  }
  if (ts.isIdentifier(e)) return NUMERIC_NAME_RE.test(e.text);
  if (ts.isPropertyAccessExpression(e)) return NUMERIC_NAME_RE.test(e.name.text);
  if (ts.isCallExpression(e)) {
    const c = e.expression;
    if (ts.isPropertyAccessExpression(c) && ts.isIdentifier(c.expression) && c.expression.text === 'Math') return true;
    return ts.isIdentifier(c) && ['Number', 'parseInt', 'parseFloat'].includes(c.text);
  }
  return false;
}

const isOne = (e: ts.Expression): boolean => ts.isNumericLiteral(e) && e.text === '1';

const propName = (n: ts.PropertyName): string => (ts.isIdentifier(n) || ts.isStringLiteral(n) ? n.text : '');

/**
 * Functions of the unit that never return (declared `: never`, or whose body is one `throw`):
 * a call to one is treated like a `throw` by `guard` and `str`.
 */
export function throwingFunctions(files: Iterable<ts.SourceFile>): Set<string> {
  const out = new Set<string>();
  const throws = (body: ts.ConciseBody | undefined, type: ts.TypeNode | undefined): boolean =>
    type?.kind === K.NeverKeyword || (body !== undefined && ts.isBlock(body) && body.statements.length === 1 && body.statements[0] !== undefined && ts.isThrowStatement(body.statements[0]));
  for (const sf of files) {
    for (const st of sf.statements) {
      if (ts.isFunctionDeclaration(st) && st.name && throws(st.body, st.type)) out.add(st.name.text);
      if (ts.isVariableStatement(st)) {
        for (const d of st.declarationList.declarations) {
          const f = d.initializer;
          if (ts.isIdentifier(d.name) && f && (ts.isArrowFunction(f) || ts.isFunctionExpression(f)) && throws(f.body, f.type)) out.add(d.name.text);
        }
      }
    }
  }
  return out;
}

interface Edit {
  op: Operator;
  start: number;
  end: number;
  replacement: string;
}

function quoteLike(original: string, value: string): string {
  const q = original.startsWith("'") ? "'" : '"';
  return q === '"' ? JSON.stringify(value) : `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

function integerText(text: string, delta: number): string | null {
  const t = text.replace(/_/g, '');
  if (!/^(?:0[xX][0-9a-fA-F]+|0[oO][0-7]+|0[bB][01]+|\d+)$/.test(t)) return null;
  const v = Number(t);
  if (!Number.isSafeInteger(v) || !Number.isSafeInteger(v + delta)) return null;
  const w = v + delta;
  const abs = Math.abs(w);
  const body = /^0[xX]/.test(t) ? `0x${abs.toString(16)}` : String(abs);
  return w < 0 ? `(-${body})` : body;
}

/** The edits of one source file, in source order. */
function editsOf(sf: ts.SourceFile, throwers: ReadonlySet<string>): Edit[] {
  const text = sf.text;
  const edits: Edit[] = [];
  const add = (op: Operator, start: number, end: number, replacement: string): void => {
    if (text.slice(start, end) !== replacement) edits.push({ op, start, end, replacement });
  };
  const start = (n: ts.Node): number => n.getStart(sf);
  const src = (n: ts.Node): string => text.slice(start(n), n.end);
  const comparators = new Set<ts.Node>();
  const codeSites: ts.StringLiteral[] = [];

  const isExit = (s: ts.Statement): boolean =>
    ts.isThrowStatement(s) || ts.isReturnStatement(s) || (ts.isExpressionStatement(s) && ts.isCallExpression(s.expression) && ts.isIdentifier(s.expression.expression) && throwers.has(s.expression.expression.text));
  const guardBody = (s: ts.Statement): boolean => isExit(s) || (ts.isBlock(s) && s.statements.length === 1 && s.statements[0] !== undefined && isExit(s.statements[0]));
  const namedComparator = (n: ts.Node): boolean => {
    if (ts.isFunctionDeclaration(n)) return n.name !== undefined && COMPARATOR_NAME_RE.test(n.name.text) && n.parameters.length === 2;
    if ((ts.isArrowFunction(n) || ts.isFunctionExpression(n)) && ts.isVariableDeclaration(n.parent) && ts.isIdentifier(n.parent.name)) {
      return COMPARATOR_NAME_RE.test(n.parent.name.text) && n.parameters.length === 2;
    }
    return false;
  };
  const inThrow = (n: ts.Node): boolean => {
    for (let a: ts.Node | undefined = n.parent; a !== undefined; a = a.parent) {
      if (ts.isThrowStatement(a)) return true;
      if (ts.isStatement(a) || ts.isFunctionLike(a)) return false;
    }
    return false;
  };
  const isCodeSite = (lit: ts.StringLiteral): boolean => {
    if (!CODE_RE.test(lit.text)) return false;
    const p = lit.parent;
    if (ts.isPropertyAssignment(p) && p.initializer === lit) return propName(p.name) === 'code';
    if ((ts.isCallExpression(p) || ts.isNewExpression(p)) && (p.arguments ?? []).some((a) => a === lit)) {
      if (ts.isCallExpression(p) && ts.isIdentifier(p.expression) && throwers.has(p.expression.text)) return true;
      return inThrow(p);
    }
    return false;
  };

  const statementList = (stmts: ts.NodeArray<ts.Statement>, container: ts.Node): void => {
    for (const st of stmts) {
      if (isExit(st)) {
        // The single statement of an `if` without `else` goes with its `if`.
        const p = container.parent;
        const ownIf = ts.isBlock(container) && p !== undefined && ts.isIfStatement(p) && p.thenStatement === container && p.elseStatement === undefined && stmts.length === 1;
        if (!ownIf) add('guard', start(st), st.end, '');
      } else if (ts.isIfStatement(st) && st.elseStatement === undefined && guardBody(st.thenStatement)) {
        add('guard', start(st), st.end, '');
      }
    }
  };

  const visit = (n: ts.Node, inCmp: boolean): void => {
    if (isOffLimits(n)) return;
    const cmpHere = inCmp || comparators.has(n) || namedComparator(n);
    if (ts.isBinaryExpression(n)) {
      const tok = n.operatorToken;
      const k = tok.kind;
      for (const r of CMP_SWAPS.get(k) ?? []) add('cmp', start(tok), tok.end, r);
      if ((k === K.PlusToken || k === K.MinusToken) && (isOne(n.right) || (numericLooking(n.left) && numericLooking(n.right)))) {
        add('arith', start(tok), tok.end, k === K.PlusToken ? '-' : '+');
      }
      if ((k === K.PlusEqualsToken || k === K.MinusEqualsToken) && numericLooking(n.right)) add('arith', start(tok), tok.end, k === K.PlusEqualsToken ? '-=' : '+=');
      if (cmpHere && k === K.MinusToken) add('swap', start(n.left), n.right.end, `${src(n.right)}${text.slice(n.left.end, start(n.right))}${src(n.left)}`);
    } else if (ts.isNumericLiteral(n)) {
      const p = n.parent;
      const isName = (ts.isPropertyAssignment(p) || ts.isPropertyDeclaration(p) || ts.isMethodDeclaration(p) || ts.isEnumMember(p) || ts.isGetAccessorDeclaration(p) || ts.isSetAccessorDeclaration(p)) && p.name === n;
      if (!isName) {
        for (const d of [1, -1]) {
          const r = integerText(src(n), d);
          if (r !== null) add('num', start(n), n.end, r);
        }
      }
    } else if (ts.isBigIntLiteral(n)) {
      const v = BigInt(n.text.slice(0, -1).replace(/_/g, ''));
      for (const w of [v + 1n, v - 1n]) add('num', start(n), n.end, w < 0n ? `(${w}n)` : `${w}n`);
    } else if (ts.isStringLiteral(n)) {
      if (isCodeSite(n)) codeSites.push(n);
    } else if (ts.isCallExpression(n)) {
      const c = n.expression;
      const a0 = n.arguments[0];
      const a1 = n.arguments[1];
      if (ts.isPropertyAccessExpression(c) && ts.isIdentifier(c.expression) && c.expression.text === 'Object' && c.name.text === 'freeze' && n.arguments.length === 1 && a0 !== undefined && !ts.isSpreadElement(a0)) {
        add('call', start(n), n.end, `(${src(a0)})`);
      }
      if (ts.isPropertyAccessExpression(c) && (c.name.text === 'slice' || c.name.text === 'subarray')) {
        add('call', start(c.name), c.name.end, c.name.text === 'slice' ? 'subarray' : 'slice');
      }
      if (ts.isPropertyAccessExpression(c) && (c.name.text === 'sort' || c.name.text === 'toSorted') && a0 !== undefined && (ts.isArrowFunction(a0) || ts.isFunctionExpression(a0))) {
        comparators.add(a0);
      }
      if (cmpHere && n.arguments.length === 2 && a0 !== undefined && a1 !== undefined && !ts.isSpreadElement(a0) && !ts.isSpreadElement(a1)) {
        add('swap', start(a0), a1.end, `${src(a1)}${text.slice(a0.end, start(a1))}${src(a0)}`);
      }
    } else if (ts.isNewExpression(n)) {
      const args: readonly ts.Expression[] = n.arguments ?? [];
      const a0 = args[0];
      if (ts.isIdentifier(n.expression) && n.expression.text === 'Uint8Array' && args.length === 1 && a0 !== undefined && !ts.isSpreadElement(a0) && !ts.isArrayLiteralExpression(a0) && !numericLooking(a0)) {
        add('call', start(n), n.end, `(${src(a0)})`);
      }
    } else if (ts.isIfStatement(n) || ts.isWhileStatement(n) || ts.isDoStatement(n)) {
      for (const r of ['true', 'false']) add('cond', start(n.expression), n.expression.end, r);
    } else if (ts.isConditionalExpression(n)) {
      for (const r of ['true', 'false']) add('cond', start(n.condition), n.condition.end, r);
    }
    if (ts.isBlock(n) || ts.isSourceFile(n) || ts.isCaseClause(n) || ts.isDefaultClause(n) || ts.isModuleBlock(n)) statementList(n.statements, n);
    ts.forEachChild(n, (c) => visit(c, cmpHere));
  };
  visit(sf, false);

  // str: each error-code site takes the next different code of the file (in source order, wrapping).
  for (let i = 0; i < codeSites.length; i++) {
    const site = codeSites[i];
    if (site === undefined) continue;
    for (let j = 1; j < codeSites.length; j++) {
      const other = codeSites[(i + j) % codeSites.length];
      if (other !== undefined && other.text !== site.text) {
        add('str', start(site), site.end, quoteLike(src(site), other.text));
        break;
      }
    }
  }
  const order = (op: Operator): number => OPERATORS.indexOf(op);
  const seen = new Set<string>();
  return edits
    .sort((a, b) => a.start - b.start || a.end - b.end || order(a.op) - order(b.op) || cmp(a.replacement, b.replacement))
    .filter((e) => {
      const key = `${e.start}\0${e.end}\0${e.replacement}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

const mutantId = (op: string, file: string, start: number, end: number, replacement: string): string =>
  `${op}-${sha256(`${file}\0${start}\0${end}\0${op}\0${replacement}`).slice(0, 8)}`;

function toMutant(sf: ts.SourceFile, file: string, e: Edit): Mutant {
  const original = sf.text.slice(e.start, e.end);
  // `// req:` comments inside the replaced text are kept, each on a line of its own.
  const keep = original.match(REQ_COMMENT_RE) ?? [];
  const replacement = keep.length > 0 ? `${e.replacement}\n${keep.join('\n')}\n` : e.replacement;
  return {
    id: mutantId(e.op, file, e.start, e.end, replacement),
    file,
    line: sf.getLineAndCharacterOfPosition(e.start).line + 1,
    op: e.op,
    start: e.start,
    end: e.end,
    original,
    replacement,
    note: '',
    problem: '',
  };
}

const parse = (file: string, text: string): ts.SourceFile => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

/** The mechanical mutants of one file (`file` is its unit-relative path). */
export function generateMutants(file: string, text: string, throwers: ReadonlySet<string> = new Set()): Mutant[] {
  const sf = parse(file, text);
  return editsOf(sf, throwers).map((e) => toMutant(sf, file, e));
}

/** The unit's implementation .ts files: unit-relative path → content. */
export function implSources(root: string, unit: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const [rel, abs] of [...unitFiles(root, unit)].sort((a, b) => cmp(a[0], b[0]))) {
    if (isImplFile(rel) && rel.endsWith('.ts')) out.set(rel, fs.readFileSync(abs, 'utf8'));
  }
  return out;
}

/** Every mechanical mutant of the unit, in file and source order, with unique ids. */
export function unitMutants(sources: Map<string, string>): Mutant[] {
  const sfs = new Map<string, ts.SourceFile>();
  for (const [rel, text] of sources) sfs.set(rel, parse(rel, text));
  const throwers = throwingFunctions(sfs.values());
  const out: Mutant[] = [];
  const ids = new Set<string>();
  for (const [rel, sf] of sfs) {
    for (const e of editsOf(sf, throwers)) {
      const m = toMutant(sf, rel, e);
      // A hash collision (never seen in practice) is resolved by suffix, deterministically.
      for (let k = 2; ids.has(m.id); k++) m.id = `${m.id.replace(/~\d+$/, '')}~${k}`;
      ids.add(m.id);
      out.push(m);
    }
  }
  return out;
}

/** A syntax error in the mutated text (what type stripping would reject), or ''. */
export function syntaxProblem(file: string, text: string): string {
  const r = ts.transpileModule(text, { fileName: file, reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } });
  const d = (r.diagnostics ?? []).find((x) => x.category === ts.DiagnosticCategory.Error);
  if (d === undefined) return '';
  const line = d.file && d.start !== undefined ? d.file.getLineAndCharacterOfPosition(d.start).line + 1 : 0;
  return `does not parse: ${file}${line > 0 ? `:${line}` : ''}: ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`;
}


/** Whether the unit's index.ts and the mutated file load; '' when they do. */
export async function loadProblem(slot: string, unit: string, file: string): Promise<string> {
  const urls = [path.join(slot, 'gen', unit, 'index.ts'), path.join(slot, 'gen', unit, file)].map((p) => JSON.stringify(pathToFileURL(p).href));
  const r = await runSupervisedAsync(slot, ['--input-type=module', '-e', urls.map((u) => `await import(${u});`).join(' ')], 30 * 1000);
  if (r.status === 0) return '';
  const msg = r.output.split('\n').map((l) => l.trim()).find((l) => /^\w*(Error|Exception)\b/.test(l)) ?? r.output.trim().split('\n').pop() ?? '';
  return `does not load: ${firstLine(msg, 160)}`;
}

