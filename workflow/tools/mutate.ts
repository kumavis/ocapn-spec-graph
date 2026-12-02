// mutate — mutation testing of a unit's checks: the `mutate` command of specgraph.
//
// Mutants are single source-level edits of the unit's implementation files, generated from
// the TypeScript AST by named operators, each with a stable id. Each mutant runs in a copy of
// the unit and the units it depends on, outside the project, under the test supervisor of
// specgraph.ts. Outcomes accumulate in gen/<unit>/mutation.json, keyed by hashes of the
// implementation and of the checks. `--changed` runs every mutant on the lines that differ
// from a git ref and records that changed set, which `lock --selective` requires complete.
// Agents keep the judgment: they classify the survivors and write the tests that kill the
// ones that are gaps.

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import {
  type CommandContext,
  type RunResult,
  TEST_TIMEOUT_MS,
  cmp,
  copyUnitTree,
  failingTests,
  filesHash,
  firstLine,
  fmtIssue,
  git,
  implAtCommit,
  implDriftAt,
  isImplFile,
  isInside,
  isPlainObject,
  loadSpec,
  plural,
  readLock,
  runSupervisedAsync,
  sha256,
  testFilesOf,
  unitDirOf,
  unitFiles,
} from './specgraph.ts';

// ---------------------------------------------------------------------------
// Types

/** The mechanical operators, in the order reports list them. */
export const OPERATORS = ['cmp', 'num', 'arith', 'cond', 'guard', 'str', 'call', 'swap'] as const;
export type Operator = (typeof OPERATORS)[number];
/** How an agent or the coordinator classes a survivor. */
export const CLASSES = ['equivalent', 'unpromised', 'gap'] as const;
export type SurvivorClass = (typeof CLASSES)[number];
export type Outcome = 'killed' | 'timeout' | 'survived' | 'invalid';

/** One single edit of one implementation file. */
export interface Mutant {
  id: string;
  /** Unit-relative path (gen/<unit>/<file>). */
  file: string;
  line: number;
  op: Operator | 'extra';
  /** Character offsets of the replaced text. */
  start: number;
  end: number;
  original: string;
  replacement: string;
  /** Extra mutants: what bug the mutant resembles. */
  note: string;
  /** Non-empty when the mutant cannot be applied (an extra whose `find` does not occur exactly once): recorded invalid, never run. */
  problem: string;
}

/** One mutant in mutation.json. */
export interface MutantRecord {
  id: string;
  file: string;
  line: number;
  op: string;
  original: string;
  replacement: string;
  outcome: Outcome;
  /** The failing tests (at most 5) of a killed mutant; the reason of an invalid one. */
  killedBy: string[];
  class: SurvivorClass | null;
  note: string;
}

/** gen/<unit>/mutation.json. */
export interface MutationRecord {
  implHash: string;
  checkHash: string;
  baselineMs: number;
  /** Mechanical mutants generated, per operator. */
  operators: Record<Operator, number>;
  /** Mechanical mutants generated in all. */
  generated: number;
  mutants: MutantRecord[];
  /** Classifications of survivors whose outcomes were discarded as stale, kept until each mutant runs again. */
  retained: { id: string; class: SurvivorClass; note: string }[];
  /** The changed set of the last `--changed` run for these hashes; null when there was none. */
  changed: ChangedRecord | null;
}

/** Line ranges, 1-based and inclusive, per unit-relative implementation file. */
export type ChangedLines = Record<string, [number, number][]>;

/** mutation.json `changed`: what `mutate --changed` took as the changed lines, and the mutants on them. */
export interface ChangedRecord {
  /** The ref as given (default HEAD), and the commit it named. */
  ref: string;
  commit: string;
  /** Every mechanical mutant whose span touches a changed line, sorted. */
  ids: string[];
  /** The added or modified lines of each implementation file that differs from the commit (a new file: all of it). */
  lines: ChangedLines;
}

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

export const applyMutant = (text: string, m: Mutant): string => text.slice(0, m.start) + m.replacement + text.slice(m.end);

/** A syntax error in the mutated text (what type stripping would reject), or ''. */
export function syntaxProblem(file: string, text: string): string {
  const r = ts.transpileModule(text, { fileName: file, reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } });
  const d = (r.diagnostics ?? []).find((x) => x.category === ts.DiagnosticCategory.Error);
  if (d === undefined) return '';
  const line = d.file && d.start !== undefined ? d.file.getLineAndCharacterOfPosition(d.start).line + 1 : 0;
  return `does not parse: ${file}${line > 0 ? `:${line}` : ''}: ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`;
}

// ---------------------------------------------------------------------------
// Extra (hand-written) mutants

export interface ExtraSpec {
  id: string;
  file: string;
  find: string;
  replace: string;
  note: string;
}

const EXTRA_ID_RE = /^[A-Za-z0-9][\w.-]*$/;

/** Parse an --extra file: the entries, or the error that makes the file unusable. */
export function parseExtras(text: string): { extras: ExtraSpec[] } | { error: string } {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch (e) {
    return { error: `not valid JSON: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (!Array.isArray(v)) return { error: 'must be an array of { "id", "file", "find", "replace", "note" }' };
  const extras: ExtraSpec[] = [];
  const ids = new Set<string>();
  for (const [i, e] of v.entries()) {
    const where = `entry ${i + 1}`;
    if (!isPlainObject(e)) return { error: `${where} is not an object` };
    for (const k of Object.keys(e)) if (!['id', 'file', 'find', 'replace', 'note'].includes(k)) return { error: `${where}: unknown key '${k}'` };
    const str = (k: string): string | null => {
      const x = e[k];
      return typeof x === 'string' ? x : null;
    };
    const id = str('id');
    const file = str('file');
    const find = str('find');
    const replace = str('replace');
    const note = e['note'] === undefined ? '' : str('note');
    if (id === null || !EXTRA_ID_RE.test(id)) return { error: `${where}: 'id' must be a string of letters, digits, '.', '_' or '-'` };
    if (ids.has(id)) return { error: `${where}: id '${id}' appears twice` };
    ids.add(id);
    if (file === null || file === '') return { error: `${where} (${id}): 'file' must be a path relative to gen/<unit>/` };
    if (find === null || find === '') return { error: `${where} (${id}): 'find' must be a non-empty string` };
    if (replace === null) return { error: `${where} (${id}): 'replace' must be a string` };
    if (note === null) return { error: `${where} (${id}): 'note' must be a string` };
    extras.push({ id, file, find, replace, note });
  }
  return { extras };
}

/** An extra mutant against the current sources; `problem` says why it cannot be applied. */
export function resolveExtra(sources: Map<string, string>, unit: string, x: ExtraSpec): Mutant {
  const m: Mutant = { id: x.id, file: x.file, line: 0, op: 'extra', start: 0, end: 0, original: x.find, replacement: x.replace, note: x.note, problem: '' };
  const text = sources.get(x.file);
  if (text === undefined) return { ...m, problem: `'${x.file}' is not an implementation .ts file of gen/${unit}/` };
  let count = 0;
  let at = -1;
  for (let i = text.indexOf(x.find); i >= 0; i = text.indexOf(x.find, i + 1)) {
    count++;
    if (at < 0) at = i;
  }
  if (count !== 1) return { ...m, problem: `'find' occurs ${plural(count, 'time')} in ${x.file} (it must occur exactly once)` };
  const line = text.slice(0, at).split('\n').length;
  return { ...m, line, start: at, end: at + x.find.length };
}

// ---------------------------------------------------------------------------
// Sampling

/** A small deterministic PRNG (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(xs: T[], next: () => number): T[] {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    const a = xs[i];
    const b = xs[j];
    if (a !== undefined && b !== undefined) {
      xs[i] = b;
      xs[j] = a;
    }
  }
  return xs;
}

/**
 * `n` mutants by a seeded sample stratified over file × operator: the strata and the mutants
 * within each are shuffled by the seed, then taken round-robin, so every stratum is
 * represented once n reaches the number of strata, and the sample for n is a prefix of the
 * sample for n + 1. Returned in file and source order.
 */
export function sampleMutants(mutants: readonly Mutant[], n: number, seed: number): Mutant[] {
  const next = rng(seed);
  const strata = new Map<string, Mutant[]>();
  for (const m of mutants) {
    const key = `${m.file}\0${m.op}`;
    const s = strata.get(key) ?? [];
    s.push(m);
    strata.set(key, s);
  }
  const keys = [...strata.keys()].sort(cmp);
  const lists = keys.map((k) => shuffle([...(strata.get(k) ?? [])], next));
  shuffle(lists, next);
  const picked: Mutant[] = [];
  for (let round = 0; picked.length < n; round++) {
    let any = false;
    for (const l of lists) {
      const m = l[round];
      if (m === undefined) continue;
      any = true;
      if (picked.length < n) picked.push(m);
    }
    if (!any) break;
  }
  const pos = new Map(mutants.map((m, i) => [m.id, i]));
  return picked.sort((a, b) => (pos.get(a.id) ?? 0) - (pos.get(b.id) ?? 0));
}

// ---------------------------------------------------------------------------
// mutation.json

function operatorCounts(count: (op: Operator) => number): Record<Operator, number> {
  return { cmp: count('cmp'), num: count('num'), arith: count('arith'), cond: count('cond'), guard: count('guard'), str: count('str'), call: count('call'), swap: count('swap') };
}

const mutationPath = (root: string, unit: string): string => path.join(unitDirOf(root, unit), 'mutation.json');

const isClass = (x: unknown): x is SurvivorClass => typeof x === 'string' && (CLASSES as readonly string[]).includes(x);
const OUTCOMES: readonly string[] = ['killed', 'timeout', 'survived', 'invalid'];
const isOutcome = (x: unknown): x is Outcome => typeof x === 'string' && OUTCOMES.includes(x);

export function readMutation(root: string, unit: string): MutationRecord | null | 'invalid' {
  const p = mutationPath(root, unit);
  if (!fs.existsSync(p)) return null;
  let v: unknown;
  try {
    v = JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return 'invalid';
  }
  if (!isPlainObject(v)) return 'invalid';
  const { implHash, checkHash, baselineMs, generated, mutants, retained } = v;
  if (typeof implHash !== 'string' || typeof checkHash !== 'string' || typeof baselineMs !== 'number' || typeof generated !== 'number' || !Array.isArray(mutants)) return 'invalid';
  const recs: MutantRecord[] = [];
  for (const m of mutants) {
    if (!isPlainObject(m)) return 'invalid';
    const { id, file, line, op, original, replacement, outcome, killedBy, note } = m;
    const cls = m['class'];
    if (typeof id !== 'string' || typeof file !== 'string' || typeof line !== 'number' || typeof op !== 'string' || typeof original !== 'string' || typeof replacement !== 'string') return 'invalid';
    if (!isOutcome(outcome) || !Array.isArray(killedBy) || !killedBy.every((x) => typeof x === 'string') || (cls !== null && !isClass(cls)) || typeof note !== 'string') return 'invalid';
    recs.push({ id, file, line, op, original, replacement, outcome, killedBy: killedBy.map(String), class: cls, note });
  }
  const kept: MutationRecord['retained'] = [];
  for (const r of Array.isArray(retained) ? retained : []) {
    if (isPlainObject(r) && typeof r['id'] === 'string' && isClass(r['class'])) kept.push({ id: r['id'], class: r['class'], note: typeof r['note'] === 'string' ? r['note'] : '' });
  }
  const ops = isPlainObject(v['operators']) ? v['operators'] : {};
  const operators = operatorCounts((o) => {
    const x = ops[o];
    return typeof x === 'number' ? x : 0;
  });
  const ch = v['changed'];
  let changed: ChangedRecord | null = null;
  if (ch !== undefined && ch !== null) {
    if (!isPlainObject(ch) || typeof ch['ref'] !== 'string' || typeof ch['commit'] !== 'string' || !Array.isArray(ch['ids']) || !ch['ids'].every((x) => typeof x === 'string') || !isPlainObject(ch['lines'])) return 'invalid';
    const lines: ChangedLines = {};
    for (const [f, rs] of Object.entries(ch['lines'])) {
      if (!Array.isArray(rs)) return 'invalid';
      const ranges: [number, number][] = [];
      for (const r of rs) {
        if (!Array.isArray(r) || r.length !== 2 || typeof r[0] !== 'number' || typeof r[1] !== 'number') return 'invalid';
        ranges.push([r[0], r[1]]);
      }
      lines[f] = ranges;
    }
    changed = { ref: ch['ref'], commit: ch['commit'], ids: ch['ids'].map(String), lines };
  }
  return { implHash, checkHash, baselineMs, operators, generated, mutants: recs, retained: kept, changed };
}

function writeMutation(root: string, unit: string, rec: MutationRecord): void {
  const sorted: MutationRecord = {
    ...rec,
    mutants: [...rec.mutants].sort((a, b) => cmp(a.file, b.file) || a.line - b.line || cmp(a.id, b.id)),
    retained: [...rec.retained].sort((a, b) => cmp(a.id, b.id)),
  };
  fs.writeFileSync(mutationPath(root, unit), JSON.stringify(sorted, null, 2) + '\n');
}

// ---------------------------------------------------------------------------
// Changed lines (--changed)

const lineCount = (text: string): number => (text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0));

/** The added and modified lines (new side) of `git diff -U0` output, as merged ranges. */
export function parseDiffLines(diff: string): [number, number][] {
  const out: [number, number][] = [];
  for (const m of diff.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)) {
    const start = Number(m[1]);
    const count = m[2] === undefined ? 1 : Number(m[2]);
    if (count === 0) continue; // a pure deletion: no line of the working tree is added or modified
    const end = start + count - 1;
    const last = out[out.length - 1];
    if (last !== undefined && start <= last[1] + 1) last[1] = Math.max(last[1], end);
    else out.push([start, end]);
  }
  return out;
}

/**
 * The lines of the unit's implementation .ts files (`sources`) that differ from the same files
 * at `ref`: per file, the ranges of added or modified lines (`git diff -U0`); a file the commit
 * does not have counts wholly. Files without a changed line are left out.
 */
export function changedLines(root: string, unit: string, ref: string, sources: Map<string, string>): { commit: string; lines: ChangedLines } | { error: string } {
  const top = git(['rev-parse', '--show-toplevel'], root);
  if (!top.ok) return { error: top.out.includes('not on the PATH') ? 'git is not on the PATH (mutate --changed needs git)' : `the project (${root}) is not inside a git repository: --changed compares the implementation with a git ref, where the previous locked generation is` };
  const c = git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], root);
  if (!c.ok || c.out === '') return { error: `'${ref}' is not a commit in the repository (--changed compares with the commit that holds the previous locked generation; --ref names it)` };
  const commit = c.out;
  const old = implAtCommit(root, unit, commit);
  if (typeof old === 'string') return { error: old };
  const lines: ChangedLines = {};
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'specgraph-changed-'));
  try {
    for (const [rel, text] of sources) {
      const before = old.get(rel);
      if (before === undefined) {
        const n = lineCount(text);
        if (n > 0) lines[rel] = [[1, n]];
        continue;
      }
      const abs = path.join(unitDirOf(root, unit), rel);
      if (before.equals(fs.readFileSync(abs))) continue;
      const was = path.join(tmp, 'old');
      fs.writeFileSync(was, before);
      const d = git(['diff', '--no-index', '--no-color', '--no-ext-diff', '--no-textconv', '-U0', '--', was, abs], root, [0, 1]);
      if (!d.ok) return { error: `git diff failed for gen/${unit}/${rel}: ${d.out}` };
      const ranges = parseDiffLines(d.out);
      if (ranges.length > 0) lines[rel] = ranges;
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return { commit, lines };
}

/** The lines a mutant's replaced text spans (first, last), 1-based. */
export function mutantSpan(m: Pick<Mutant, 'line' | 'original'>): [number, number] {
  const body = m.original.endsWith('\n') ? m.original.slice(0, -1) : m.original;
  return [m.line, m.line + (body.match(/\n/g) ?? []).length];
}

/** The mechanical mutants whose replaced text touches a changed line. */
export function changedMutants(mutants: readonly Mutant[], lines: ChangedLines): Mutant[] {
  return mutants.filter((m) => {
    const [a, b] = mutantSpan(m);
    return (lines[m.file] ?? []).some(([s, e]) => s <= b && e >= a);
  });
}

const fmtLines = (lines: ChangedLines): string =>
  Object.entries(lines)
    .map(([f, rs]) => `${f} ${rs.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ')}`)
    .join('; ');

// ---------------------------------------------------------------------------
// Report

export interface MutationSummary {
  generated: number;
  extra: number;
  run: number;
  invalid: number;
  killed: number;
  timeout: number;
  survived: number;
  notRun: number;
  /** killed + timeout ÷ (run − invalid − equivalent − unpromised); null when that is 0. */
  score: number | null;
  scoreOf: { killed: number; of: number };
  unclassified: MutantRecord[];
  byClass: Record<SurvivorClass, MutantRecord[]>;
}

export function summarize(rec: MutationRecord, generatedIds: ReadonlySet<string>, extraCount: number): MutationSummary {
  const ms = rec.mutants;
  const count = (o: Outcome): number => ms.filter((m) => m.outcome === o).length;
  const surv = ms.filter((m) => m.outcome === 'survived');
  const byClass = { equivalent: surv.filter((m) => m.class === 'equivalent'), unpromised: surv.filter((m) => m.class === 'unpromised'), gap: surv.filter((m) => m.class === 'gap') };
  const recorded = new Set(ms.map((m) => m.id));
  const killed = count('killed') + count('timeout');
  const of = ms.length - count('invalid') - byClass.equivalent.length - byClass.unpromised.length;
  return {
    generated: rec.generated,
    extra: extraCount,
    run: ms.length,
    invalid: count('invalid'),
    killed: count('killed'),
    timeout: count('timeout'),
    survived: surv.length,
    notRun: [...generatedIds].filter((id) => !recorded.has(id)).length,
    score: of > 0 ? killed / of : null,
    scoreOf: { killed, of },
    unclassified: surv.filter((m) => m.class === null),
    byClass,
  };
}

const oneLine = (s: string): string => firstLine(s.replace(/\s+/g, ' ').trim(), 60);

function fmtSurvivor(m: MutantRecord): string {
  const change = `${oneLine(m.original) || '(nothing)'} → ${oneLine(m.replacement) || '(deleted)'}`;
  return `    ${m.id}  ${m.file}:${m.line}  ${m.op}  ${change}${m.note !== '' ? `  — ${m.note}` : ''}`;
}

/** The changed set of a `--changed` run, for the report: its record and the extras run with it. */
interface ChangedScope {
  changed: ChangedRecord;
  extraIds: string[];
}

/** What the changed set (and the extras run with it) came to; also the --json `changedSet`. */
export interface ChangedSummary {
  ref: string;
  commit: string;
  lines: ChangedLines;
  mutants: number;
  extra: number;
  killed: number;
  timeout: number;
  survived: number;
  invalid: number;
  notRun: number;
  unclassified: string[];
  gap: string[];
}

function summarizeChanged(rec: MutationRecord, scope: ChangedScope): { summary: ChangedSummary; survivors: MutantRecord[]; outside: number } {
  const byId = new Map(rec.mutants.map((m) => [m.id, m]));
  const ids = [...scope.changed.ids, ...scope.extraIds];
  const inScope = new Set(ids);
  const recs = ids.flatMap((id) => {
    const r = byId.get(id);
    return r ? [r] : [];
  });
  const n = (o: Outcome): number => recs.filter((r) => r.outcome === o).length;
  const survivors = recs.filter((r) => r.outcome === 'survived');
  return {
    summary: {
      ref: scope.changed.ref,
      commit: scope.changed.commit,
      lines: scope.changed.lines,
      mutants: scope.changed.ids.length,
      extra: scope.extraIds.length,
      killed: n('killed'),
      timeout: n('timeout'),
      survived: survivors.length,
      invalid: n('invalid'),
      notRun: ids.length - recs.length,
      unclassified: survivors.filter((r) => r.class === null).map((r) => r.id),
      gap: survivors.filter((r) => r.class === 'gap').map((r) => r.id),
    },
    survivors,
    outside: rec.mutants.filter((m) => m.outcome === 'survived' && !inScope.has(m.id)).length,
  };
}

function fmtSurvivorGroups(survivors: MutantRecord[], out: string[]): void {
  for (const label of ['unclassified', 'gap', 'unpromised', 'equivalent'] as const) {
    const ms = survivors.filter((m) => (label === 'unclassified' ? m.class === null : m.class === label));
    if (ms.length === 0) continue;
    out.push(`  ${label} (${ms.length}):`);
    for (const m of ms) out.push(fmtSurvivor(m));
  }
}

function fmtReport(unit: string, rec: MutationRecord, s: MutationSummary, out: string[], scope: ChangedScope | null = null): number {
  const ops = OPERATORS.map((o) => `${o} ${rec.operators[o]}`).join(', ');
  if (scope !== null) {
    const { summary: c } = summarizeChanged(rec, scope);
    const at = `${c.ref} (${c.commit.slice(0, 12)})`;
    out.push(Object.keys(c.lines).length > 0 ? `  changed lines against ${at}: ${fmtLines(c.lines)}` : `  changed lines against ${at}: none (no implementation line differs)`);
    out.push(`  changed set: ${plural(c.mutants, 'mutant')} on those lines${c.extra > 0 ? `, and ${plural(c.extra, 'extra')}` : ''} (invalid ${c.invalid}, killed ${c.killed}, timeout ${c.timeout}, survived ${c.survived}); not run: ${c.notRun}`);
  }
  out.push(`  generated: ${s.generated} (${ops})${s.extra > 0 ? `, ${plural(s.extra, 'extra')}` : ''}`);
  out.push(`  run: ${s.run} (invalid ${s.invalid}, killed ${s.killed}, timeout ${s.timeout}, survived ${s.survived}); not run: ${s.notRun}`);
  const score = s.score === null ? 'n/a' : `${(s.score * 100).toFixed(1)}%`;
  out.push(`  mutation score: ${s.scoreOf.killed} of ${s.scoreOf.of} = ${score} (killed and timed out, of run minus invalid, equivalent and unpromised)`);
  const how = `classify every survivor (mutate ${unit} --classify <mutant>=equivalent|unpromised|gap [--note "..."]); for each gap write a killing test (mutate ${unit} --materialize <mutant> <dir>) and record a check-gap hole`;
  if (scope !== null) {
    const { summary: c, survivors, outside } = summarizeChanged(rec, scope);
    if (survivors.length > 0) {
      out.push(`survivors in the changed set (${survivors.length}):`);
      fmtSurvivorGroups(survivors, out);
    }
    if (outside > 0) out.push(`  (${plural(outside, 'survivor')} outside the changed set: mutate ${unit} --list)`);
    if (c.unclassified.length === 0 && c.gap.length === 0) {
      out.push(`verdict: changed set: no unclassified survivor and no gap${c.notRun > 0 ? ` (${plural(c.notRun, 'mutant')} not run)` : ''}`);
      return 0;
    }
    const parts = [c.unclassified.length > 0 ? `${c.unclassified.length} unclassified` : '', c.gap.length > 0 ? `${c.gap.length} gap` : ''].filter((x) => x !== '');
    out.push(`verdict: changed set: ${parts.join(', ')} — ${how}; lock --selective ${unit} refuses until then`);
    return 1;
  }
  if (s.survived > 0) {
    out.push(`survivors (${s.survived}):`);
    fmtSurvivorGroups(rec.mutants.filter((m) => m.outcome === 'survived'), out);
  }
  const bad = s.unclassified.length > 0 || s.byClass.gap.length > 0;
  if (!bad) {
    out.push(`verdict: no unclassified survivor and no gap${s.notRun > 0 ? ` (${plural(s.notRun, 'generated mutant')} not run)` : ''}`);
    return 0;
  }
  const parts = [s.unclassified.length > 0 ? `${s.unclassified.length} unclassified` : '', s.byClass.gap.length > 0 ? `${s.byClass.gap.length} gap` : ''].filter((x) => x !== '');
  out.push(`verdict: ${parts.join(', ')} — ${how}`);
  return 1;
}

/** A unified diff of a single-edit change of one file. */
export function unifiedDiff(label: string, before: string, after: string, context = 3): string {
  const a = before.split('\n');
  const b = after.split('\n');
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let s = 0;
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  const from = Math.max(0, p - context);
  const aEnd = Math.min(a.length, a.length - s + context);
  const bEnd = Math.min(b.length, b.length - s + context);
  const lines = [`--- a/${label}`, `+++ b/${label}`, `@@ -${from + 1},${aEnd - from} +${from + 1},${bEnd - from} @@`];
  for (let i = from; i < p; i++) lines.push(` ${a[i] ?? ''}`);
  for (let i = p; i < a.length - s; i++) lines.push(`-${a[i] ?? ''}`);
  for (let i = p; i < b.length - s; i++) lines.push(`+${b[i] ?? ''}`);
  for (let i = a.length - s; i < aEnd; i++) lines.push(` ${a[i] ?? ''}`);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Running

interface RunOutcome {
  outcome: Outcome;
  killedBy: string[];
  /** Killed only by tests whose names cite constraint requirement IDs (timing or memory checks). */
  constraintOnly: boolean;
}

const testArgs = (files: string[]): string[] => ['--test', '--test-reporter=tap', ...files];

/** Whether the unit's index.ts and the mutated file load; '' when they do. */
async function loadProblem(slot: string, unit: string, file: string): Promise<string> {
  const urls = [path.join(slot, 'gen', unit, 'index.ts'), path.join(slot, 'gen', unit, file)].map((p) => JSON.stringify(pathToFileURL(p).href));
  const r = await runSupervisedAsync(slot, ['--input-type=module', '-e', urls.map((u) => `await import(${u});`).join(' ')], 30 * 1000);
  if (r.status === 0) return '';
  const msg = r.output.split('\n').map((l) => l.trim()).find((l) => /^\w*(Error|Exception)\b/.test(l)) ?? r.output.trim().split('\n').pop() ?? '';
  return `does not load: ${firstLine(msg, 160)}`;
}

async function runOne(slot: string, unit: string, m: Mutant, sources: Map<string, string>, tests: string[], timeoutMs: number, constraintIds: ReadonlySet<string>): Promise<RunOutcome> {
  const before = sources.get(m.file) ?? '';
  const after = applyMutant(before, m);
  const syn = syntaxProblem(m.file, after);
  if (syn !== '') return { outcome: 'invalid', killedBy: [syn], constraintOnly: false };
  const abs = path.join(slot, 'gen', unit, m.file);
  fs.writeFileSync(abs, after);
  try {
    const r = await runSupervisedAsync(slot, testArgs(tests), timeoutMs);
    if (r.status === 0) return { outcome: 'survived', killedBy: [], constraintOnly: false };
    if (r.status === 124) return { outcome: 'timeout', killedBy: [], constraintOnly: false };
    const failing = failingTests(slot, r.output);
    // A test file that failed as a whole (no test of it ran): the mutant may not even load.
    if (failing.length === 0 || failing.some((f) => f.ids.length === 0 && f.name.endsWith('.ts'))) {
      const p = await loadProblem(slot, unit, m.file);
      if (p !== '') return { outcome: 'invalid', killedBy: [p], constraintOnly: false };
    }
    const constraintOnly = failing.length > 0 && failing.every((f) => f.ids.length > 0 && f.ids.every((x) => constraintIds.has(x)));
    const names = failing.length > 0 ? failing.map((f) => f.name) : [`(the test run failed without a failing test, exit ${r.status ?? 'none'})`];
    return { outcome: 'killed', killedBy: names.slice(0, 5), constraintOnly };
  } finally {
    fs.writeFileSync(abs, before);
  }
}

async function pool<T, R>(items: readonly T[], n: number, fn: (item: T, slot: number) => Promise<R>): Promise<R[]> {
  const results = new Map<number, R>();
  let next = 0;
  await Promise.all(Array.from({ length: n }, async (_, slot) => {
    for (;;) {
      const i = next++;
      const item = items[i];
      if (item === undefined) return;
      results.set(i, await fn(item, slot));
    }
  }));
  return items.map((_, i) => {
    const r = results.get(i);
    if (r === undefined) throw new Error('mutate: a mutant was not run');
    return r;
  });
}

// ---------------------------------------------------------------------------
// The command

interface MutateArgs {
  unit: string;
  sample: number | null;
  seed: number;
  only: string[] | null;
  rerun: boolean;
  jobs: number;
  extra: string | null;
  classify: { id: string; cls: SurvivorClass; note: string | null }[];
  show: string | null;
  materialize: { id: string; dir: string } | null;
  list: boolean;
  /** --changed: every mechanical mutant on a line that differs from `ref` (default HEAD). */
  changed: boolean;
  ref: string | null;
}

const USAGE = `usage: specgraph mutate <unit> [--sample <n>] [--seed <s>] [--only <mutant,...>] [--rerun] [--jobs <n>] [--extra <file.json>]
       specgraph mutate <unit> --changed [--ref <git ref>] [--rerun] [--jobs <n>] [--extra <file.json>]
       specgraph mutate <unit> --classify <mutant>=equivalent|unpromised|gap [--note <text>] ...
       specgraph mutate <unit> --show <mutant>
       specgraph mutate <unit> --list
       specgraph mutate <unit> --materialize <mutant> <dir>`;

function parseArgs(argv: string[]): MutateArgs | string {
  const a: MutateArgs = { unit: '', sample: null, seed: 1, only: null, rerun: false, jobs: 2, extra: null, classify: [], show: null, materialize: null, list: false, changed: false, ref: null };
  const pos: string[] = [];
  const int = (name: string, v: string | undefined, min: number): number | string => {
    if (v === undefined || !/^-?\d+$/.test(v) || Number(v) < min) return `${name} needs an integer >= ${min}`;
    return Number(v);
  };
  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i] ?? '';
    if (!raw.startsWith('--')) {
      pos.push(raw);
      continue;
    }
    const eq = raw.indexOf('=');
    const name = eq > 0 ? raw.slice(0, eq) : raw;
    const value = (): string | undefined => (eq > 0 ? raw.slice(eq + 1) : argv[++i]);
    if (name === '--rerun') a.rerun = true;
    else if (name === '--list') a.list = true;
    else if (name === '--changed') a.changed = true;
    else if (name === '--ref') {
      const v = value();
      if (v === undefined || v === '' || v.startsWith('--')) return '--ref needs a git ref';
      a.ref = v;
    }
    else if (name === '--sample' || name === '--seed' || name === '--jobs') {
      const n = int(name, value(), name === '--seed' ? Number.MIN_SAFE_INTEGER : 1);
      if (typeof n === 'string') return n;
      if (name === '--sample') a.sample = n;
      else if (name === '--seed') a.seed = n;
      else a.jobs = n;
    } else if (name === '--only') {
      const v = value();
      if (v === undefined || v.trim() === '') return '--only needs a comma-separated list of mutant ids';
      a.only = v.split(',').map((x) => x.trim()).filter((x) => x !== '');
    } else if (name === '--extra' || name === '--show') {
      const v = value();
      if (v === undefined || v === '') return `${name} needs a value`;
      if (name === '--extra') a.extra = v;
      else a.show = v;
    } else if (name === '--classify') {
      const v = value() ?? '';
      const m = /^([^=]+)=(.*)$/.exec(v);
      const cls = m?.[2] ?? '';
      if (!m || !isClass(cls)) return `--classify needs <mutant>=equivalent|unpromised|gap (got '${v}')`;
      a.classify.push({ id: m[1] ?? '', cls, note: null });
    } else if (name === '--note') {
      const v = value();
      const last = a.classify[a.classify.length - 1];
      if (v === undefined) return '--note needs a text';
      if (last === undefined || last.note !== null) return '--note follows the --classify it belongs to';
      last.note = v;
    } else if (name === '--materialize') {
      const id = eq > 0 ? raw.slice(eq + 1) : argv[++i];
      const dir = argv[++i];
      if (id === undefined || dir === undefined || id === '' || dir.startsWith('--')) return '--materialize needs <mutant> <dir>';
      a.materialize = { id, dir };
    } else return `unknown option ${name} for 'mutate'`;
  }
  if (pos.length !== 1 || pos[0] === undefined) return 'mutate takes exactly one unit';
  a.unit = pos[0];
  const modes = [a.classify.length > 0, a.show !== null, a.materialize !== null, a.list].filter((x) => x).length;
  if (modes > 1) return '--classify, --show, --materialize and --list are separate uses of mutate';
  if (modes === 1 && (a.sample !== null || a.only !== null || a.rerun || a.changed)) return '--sample, --only, --changed and --rerun select mutants to run; they do not go with --classify, --show, --materialize or --list';
  if (a.sample !== null && a.only !== null) return '--sample and --only are alternatives';
  if (a.changed && a.sample !== null) return '--changed runs every mutant on the changed lines; it does not take --sample';
  if (a.changed && a.only !== null) return '--changed and --only are alternatives';
  if (a.ref !== null && !a.changed) return '--ref goes with --changed (the ref the changed lines are taken against)';
  return a;
}

/** Options for tests: a short timeout floor and where the per-run working directories go. */
export interface MutateOptions {
  /** The floor of the per-mutant timeout (default 30 s): the timeout is max(4 × baseline, this). */
  minTimeoutMs?: number;
  /** Where the temporary copies are made (default: the OS temporary directory). */
  workDir?: string;
}

export async function mutateCommand(ctx: CommandContext, extra: Record<string, unknown> = {}): Promise<RunResult> {
  const opts: MutateOptions = {};
  if (typeof extra['minTimeoutMs'] === 'number') opts.minTimeoutMs = extra['minTimeoutMs'];
  if (typeof extra['workDir'] === 'string') opts.workDir = extra['workDir'];
  const out: string[] = [];
  const err: string[] = [];
  const done = (code: number): RunResult => ({ code, stdout: out.length ? out.join('\n') + '\n' : '', stderr: err.length ? err.join('\n') + '\n' : '' });
  const parsed = parseArgs(ctx.args);
  if (typeof parsed === 'string') return { code: 2, stdout: '', stderr: `${parsed}\n${USAGE}\n` };
  const a = parsed;
  const { root } = ctx;
  const unit = a.unit;
  const fail = (why: string): RunResult => {
    err.push(`mutate ${unit}: ${why}`);
    return done(1);
  };
  const spec = loadSpec(root);
  if (!spec.nodes.has(unit)) return fail(`no behaviour node '${unit}'`);
  if (!fs.existsSync(unitDirOf(root, unit))) return fail(`gen/${unit}/ does not exist`);
  if (spec.errors.length > 0) {
    err.push(...spec.errors.map((e) => fmtIssue('error', e)));
    return fail('the spec graph is invalid');
  }

  const sources = implSources(root, unit);
  const mechanical = unitMutants(sources);
  const implHash = filesHash(root, unit, 'impl');
  const checkHash = filesHash(root, unit, 'check');
  const prevRaw = readMutation(root, unit);
  const prev = prevRaw === 'invalid' ? null : prevRaw;
  const stale = prev !== null && (prev.implHash !== implHash || prev.checkHash !== checkHash);

  let extras: Mutant[] = [];
  if (a.extra !== null) {
    const p = path.resolve(ctx.cwd, a.extra);
    if (!fs.existsSync(p)) return { code: 2, stdout: '', stderr: `mutate: --extra ${a.extra}: no such file\n` };
    const r = parseExtras(fs.readFileSync(p, 'utf8'));
    if ('error' in r) return { code: 2, stdout: '', stderr: `mutate: --extra ${a.extra}: ${r.error}\n` };
    extras = r.extras.map((x) => resolveExtra(sources, unit, x));
    const clash = extras.filter((x) => mechanical.some((m) => m.id === x.id));
    if (clash.length > 0) return { code: 2, stdout: '', stderr: `mutate: --extra ${a.extra}: id ${clash.map((x) => x.id).join(', ')} is the id of a mechanical mutant\n` };
  }
  /** Extras recorded earlier (for the same hashes), rebuilt from their record when not given again. */
  const recordedExtras = new Map<string, Mutant>();
  if (prev !== null && !stale) {
    for (const r of prev.mutants) {
      if (r.op === 'extra' && !extras.some((x) => x.id === r.id)) recordedExtras.set(r.id, resolveExtra(sources, unit, { id: r.id, file: r.file, find: r.original, replace: r.replacement, note: r.note }));
    }
  }
  const byId = new Map<string, Mutant>();
  for (const m of [...mechanical, ...recordedExtras.values(), ...extras]) byId.set(m.id, m);
  const generatedIds = new Set(byId.keys());
  const extraCount = generatedIds.size - mechanical.length;
  const operators = operatorCounts((o) => mechanical.filter((m) => m.op === o).length);

  // --list: every generated mutant, with its outcome when it has one for this implementation and these checks
  if (a.list) {
    const recs = new Map(prev !== null && !stale ? prev.mutants.map((r) => [r.id, r]) : []);
    const rows = [...byId.values()].map((m) => ({ id: m.id, file: m.file, line: m.line, op: m.op, original: m.original, replacement: m.replacement, outcome: recs.get(m.id)?.outcome ?? null, class: recs.get(m.id)?.class ?? null }));
    if (ctx.json) {
      out.push(JSON.stringify({ unit, mutants: rows }, null, 2));
      return done(0);
    }
    out.push(`mutate ${unit}: ${plural(rows.length, 'mutant')} for the implementation as it stands`);
    for (const r of rows) out.push(`  ${r.id}  ${r.file}:${r.line}  ${r.op}  ${oneLine(r.original) || '(nothing)'} → ${oneLine(r.replacement) || '(deleted)'}${r.outcome !== null ? `  [${r.outcome}${r.class !== null ? `, ${r.class}` : ''}]` : ''}`);
    return done(0);
  }

  // --show, --materialize
  const target = a.show ?? a.materialize?.id ?? null;
  if (target !== null) {
    const m = byId.get(target);
    if (m === undefined) return fail(`no mutant '${target}' for the implementation as it stands${a.extra === null ? ' (an extra mutant needs its --extra file unless mutation.json records it)' : ''}`);
    if (m.problem !== '') return fail(`mutant ${m.id} cannot be applied: ${m.problem}`);
    const before = sources.get(m.file) ?? '';
    const after = applyMutant(before, m);
    if (a.show !== null) {
      const diff = unifiedDiff(`gen/${unit}/${m.file}`, before, after);
      const rec = prev !== null && !stale ? prev.mutants.find((r) => r.id === m.id) : undefined;
      if (ctx.json) {
        out.push(JSON.stringify({ id: m.id, file: m.file, line: m.line, op: m.op, original: m.original, replacement: m.replacement, note: m.note, record: rec ?? null, diff }, null, 2));
        return done(0);
      }
      out.push(`mutant ${m.id}: ${m.op} at gen/${unit}/${m.file}:${m.line}${rec ? `; ${rec.outcome}${rec.class !== null ? `, classed ${rec.class}` : ''}` : '; not run for this implementation and these checks'}${m.note !== '' ? `; ${m.note}` : ''}`);
      out.push(diff);
      return done(0);
    }
    const dir = path.resolve(ctx.cwd, a.materialize?.dir ?? '');
    if (isInside(dir, path.resolve(root)) || isInside(path.resolve(root), dir)) return fail(`${dir} overlaps the project; materialize a mutant outside it`);
    if (fs.existsSync(dir) && fs.readdirSync(dir).length > 0) return fail(`${dir} exists and is not empty`);
    copyUnitTree(spec, unit, dir);
    fs.writeFileSync(path.join(dir, 'gen', unit, m.file), after);
    if (ctx.json) {
      out.push(JSON.stringify({ id: m.id, file: m.file, line: m.line, op: m.op, dir }, null, 2));
      return done(0);
    }
    out.push(`wrote mutant ${m.id} (${m.op} at gen/${unit}/${m.file}:${m.line}) into ${dir}`);
    out.push(`run the unit's tests against it: cd ${dir} && node --test "gen/${unit}/check/**/*.test.ts"`);
    return done(0);
  }

  // --classify
  if (a.classify.length > 0) {
    if (prev === null) return fail(prevRaw === 'invalid' ? `gen/${unit}/mutation.json is unreadable; run mutate ${unit} --rerun` : `no gen/${unit}/mutation.json: run mutate ${unit} first`);
    if (stale) return fail(`gen/${unit}/mutation.json is stale (the implementation or the checks changed since it was recorded): run mutate ${unit} first`);
    for (const c of a.classify) {
      const r = prev.mutants.find((x) => x.id === c.id);
      if (r === undefined) return fail(`mutant '${c.id}' has no outcome in gen/${unit}/mutation.json`);
      if (r.outcome !== 'survived') return fail(`mutant ${c.id} ${r.outcome === 'invalid' ? 'is invalid' : `was ${r.outcome}`}; only survivors are classified`);
    }
    for (const c of a.classify) {
      const r = prev.mutants.find((x) => x.id === c.id);
      if (r === undefined) continue;
      r.class = c.cls;
      if (c.note !== null) r.note = c.note;
    }
    writeMutation(root, unit, prev);
    const s = summarize(prev, generatedIds, extraCount);
    if (ctx.json) {
      out.push(JSON.stringify({ unit, classified: a.classify.map((c) => ({ id: c.id, class: c.cls })), summary: s }, null, 2));
      return done(s.unclassified.length > 0 || s.byClass.gap.length > 0 ? 1 : 0);
    }
    out.push(`mutate ${unit}: classified ${a.classify.map((c) => `${c.id} as ${c.cls}`).join(', ')}; wrote gen/${unit}/mutation.json`);
    return done(fmtReport(unit, prev, s, out));
  }

  // Selection
  let selection: Mutant[];
  /** --changed: the changed set, recorded in mutation.json once the run is done. */
  let changed: ChangedRecord | null = null;
  const notes: string[] = [];
  if (a.changed) {
    const ref = a.ref ?? 'HEAD';
    const c = changedLines(root, unit, ref, sources);
    if ('error' in c) return fail(`--changed: ${c.error}`);
    const set = changedMutants(mechanical, c.lines);
    changed = { ref, commit: c.commit, ids: set.map((m) => m.id).sort(cmp), lines: c.lines };
    selection = [...set, ...extras];
    // The changed set is only the patch's when the ref holds the generation lock.json records.
    const lock = readLock(root, unit);
    if (lock !== null && lock !== 'invalid') {
      const drift = implDriftAt(root, unit, c.commit, lock);
      if (!('error' in drift) && drift.length > 0) {
        notes.push(`  note: ${ref} (${c.commit.slice(0, 12)}) does not hold the generation gen/${unit}/lock.json records (${drift.join(', ')} differ${drift.length === 1 ? 's' : ''}): lock --selective ${unit} will refuse this changed set; name the commit that holds the locked generation with --ref`);
      }
    }
  } else if (a.only !== null) {
    const unknown = a.only.filter((id) => !byId.has(id));
    if (unknown.length > 0) return { code: 2, stdout: '', stderr: `mutate: unknown mutant ${unknown.join(', ')} (ids are listed by mutate --json, or given in the --extra file)\n` };
    selection = a.only.flatMap((id) => {
      const m = byId.get(id);
      return m ? [m] : [];
    });
  } else if (a.sample !== null) selection = [...sampleMutants(mechanical, a.sample, a.seed), ...extras];
  else selection = [...mechanical, ...extras];

  const records = new Map<string, MutantRecord>(prev !== null && !stale ? prev.mutants.map((r) => [r.id, r]) : []);
  const retained = new Map<string, { class: SurvivorClass; note: string }>();
  for (const r of prev?.retained ?? []) retained.set(r.id, { class: r.class, note: r.note });
  if (prev !== null && stale) for (const r of prev.mutants) if (r.outcome === 'survived' && r.class !== null) retained.set(r.id, { class: r.class, note: r.note });
  const sameAs = (r: MutantRecord, m: Mutant): boolean => r.file === m.file && r.original === m.original && r.replacement === m.replacement && r.line === m.line;
  const todo = selection.filter((m) => {
    const r = records.get(m.id);
    return a.rerun || r === undefined || !sameAs(r, m);
  });
  const unrunnable = todo.filter((m) => m.problem !== '');
  const runnable = todo.filter((m) => m.problem === '');

  const recordOf = (m: Mutant, r: RunOutcome): MutantRecord => ({ id: m.id, file: m.file, line: m.line, op: m.op, original: m.original, replacement: m.replacement, outcome: r.outcome, killedBy: r.killedBy, class: null, note: m.note });
  const results: MutantRecord[] = unrunnable.map((m) => recordOf(m, { outcome: 'invalid', killedBy: [m.problem], constraintOnly: false }));
  let baselineMs = prev?.baselineMs ?? 0;
  let timeoutMs = 0;
  let jobs = 0;
  let confirmed = 0;
  if (runnable.length > 0) {
    jobs = Math.min(a.jobs, runnable.length);
    const base = fs.mkdtempSync(path.join(opts.workDir ?? os.tmpdir(), 'specgraph-mutate-'));
    try {
      const slots = Array.from({ length: jobs }, (_, k) => path.join(base, `slot-${k}`));
      for (const s of slots) copyUnitTree(spec, unit, s);
      const slot0 = slots[0] ?? base;
      const tests = testFilesOf(slot0, unit);
      if (tests.length === 0) return fail(`gen/${unit}/check/ has no *.test.ts files`);
      ctx.progress(`mutate ${unit}: baseline run of the unmodified suite`);
      const b = await runSupervisedAsync(slot0, testArgs(tests), TEST_TIMEOUT_MS);
      if (b.status !== 0) {
        const f = failingTests(slot0, b.output).map((x) => x.name);
        return fail(`the unmodified suite fails (${b.status === 124 ? 'timed out' : f.length > 0 ? f.slice(0, 5).join('; ') : `exit ${b.status ?? 'none'}`}): mutation testing needs a green suite`);
      }
      baselineMs = b.ms;
      if (jobs > 1) {
        ctx.progress(`mutate ${unit}: baseline with ${jobs} copies at once`);
        const rs = await Promise.all(slots.map((s) => runSupervisedAsync(s, testArgs(tests), TEST_TIMEOUT_MS)));
        const bad = rs.flatMap((r, k) => (r.status === 0 ? [] : [failingTests(slots[k] ?? base, r.output).map((x) => x.name).slice(0, 3).join('; ') || `exit ${r.status ?? 'none'}`]));
        if (bad.length > 0) return fail(`the unmodified suite fails when ${jobs} copies run at once (${bad.join(' | ')}): lower --jobs`);
      }
      timeoutMs = Math.max(4 * baselineMs, opts.minTimeoutMs ?? 30 * 1000);
      const constraintIds = new Set<string>();
      for (const c of spec.constraints.values()) for (const r of c.requirements) constraintIds.add(r.id);
      let finished = 0;
      const outcomes = await pool(runnable, jobs, async (m, k) => {
        const r = await runOne(slots[k] ?? base, unit, m, sources, tests, timeoutMs, constraintIds);
        finished++;
        ctx.progress(`  [${finished}/${runnable.length}] ${m.id}  ${m.file}:${m.line}  ${m.op}: ${r.outcome}`);
        return r;
      });
      // The confirmation pass: a mutant killed only by timing or memory checks runs again, alone.
      for (const [i, m] of runnable.entries()) {
        const r = outcomes[i];
        if (r === undefined || r.outcome !== 'killed' || !r.constraintOnly) continue;
        confirmed++;
        const again = await runOne(slot0, unit, m, sources, tests, timeoutMs, constraintIds);
        ctx.progress(`  confirm ${m.id} alone: ${again.outcome}`);
        outcomes[i] = again.outcome === 'survived' ? again : { ...again, constraintOnly: false };
      }
      for (const [i, m] of runnable.entries()) {
        const r = outcomes[i];
        if (r !== undefined) results.push(recordOf(m, r));
      }
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  }
  for (const r of results) {
    const old = records.get(r.id);
    if (r.outcome === 'survived') {
      const kept = old?.outcome === 'survived' && old.class !== null ? { class: old.class, note: old.note } : retained.get(r.id);
      if (kept !== undefined) {
        r.class = kept.class;
        r.note = kept.note;
      }
    }
    retained.delete(r.id);
    records.set(r.id, r);
  }
  const rec: MutationRecord = {
    implHash,
    checkHash,
    baselineMs,
    operators,
    generated: mechanical.length,
    mutants: [...records.values()],
    retained: [...retained].map(([id, x]) => ({ id, class: x.class, note: x.note })),
    // A run that is not --changed keeps the changed set recorded for these hashes.
    changed: changed ?? (prev !== null && !stale ? prev.changed : null),
  };
  writeMutation(root, unit, rec);
  const s = summarize(rec, generatedIds, extraCount);
  const discarded = stale ? (prev?.mutants.length ?? 0) : 0;
  const scope: ChangedScope | null = changed !== null ? { changed, extraIds: extras.map((x) => x.id) } : null;
  if (ctx.json) {
    const changedSet = scope !== null ? summarizeChanged(rec, scope).summary : null;
    const bad = changedSet !== null ? changedSet.unclassified.length > 0 || changedSet.gap.length > 0 : s.unclassified.length > 0 || s.byClass.gap.length > 0;
    out.push(JSON.stringify({ unit, ran: results.length, jobs, baselineMs, timeoutMs, confirmed, discarded, summary: s, changedSet, mutation: rec }, null, 2));
    return done(bad ? 1 : 0);
  }
  if (changed !== null && changed.ids.length === 0 && Object.keys(changed.lines).length === 0) {
    out.push(`mutate ${unit} --changed: no implementation line differs from ${changed.ref} (${changed.commit.slice(0, 12)}): the changed set is empty${extras.length > 0 ? `; ${plural(extras.length, 'extra')} selected` : ''}`);
  } else if (changed !== null && changed.ids.length === 0) {
    out.push(`mutate ${unit} --changed: no mechanical mutant touches the lines that differ from ${changed.ref} (${changed.commit.slice(0, 12)}): the changed set is empty${extras.length > 0 ? `; ${plural(extras.length, 'extra')} selected` : ''}`);
    out.push(`warning: implementation lines changed (${Object.keys(changed.lines).sort(cmp).join(', ')}) but no mutation operator touches them: nothing will test that the checks reject near-misses of the new code; write semantic mutants for them (--extra <file.json>)`);
  }
  if (runnable.length > 0) {
    out.push(`mutate ${unit}: ran ${plural(runnable.length, 'mutant')} with ${plural(jobs, 'job')} (baseline ${(baselineMs / 1000).toFixed(1)} s; timeout ${(timeoutMs / 1000).toFixed(0)} s)${confirmed > 0 ? `; ${confirmed} killed only by timing or memory checks re-run alone` : ''}${unrunnable.length > 0 ? `; ${unrunnable.length} invalid without running` : ''}`);
  } else if (unrunnable.length > 0) out.push(`mutate ${unit}: ${unrunnable.length} invalid without running; nothing else to run`);
  else if (changed === null || selection.length > 0) out.push(`mutate ${unit}: nothing to run: every selected mutant has an outcome for this implementation and these checks (--rerun runs them again)`);
  if (discarded > 0) out.push(`  discarded ${plural(discarded, 'stale outcome')} (the implementation or the checks changed since they were recorded); classifications are kept for survivors that still survive`);
  for (const m of unrunnable) out.push(`  invalid extra ${m.id}: ${m.problem}`);
  out.push(...notes);
  const code = fmtReport(unit, rec, s, out, scope);
  out.splice(out.length - 1, 0, `wrote gen/${unit}/mutation.json`);
  return done(code);
}
