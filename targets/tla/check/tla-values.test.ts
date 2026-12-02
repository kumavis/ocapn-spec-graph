// The tla target's readers, without TLC: values and states as TLC prints them, its -tool
// messages, SANY's errors, cfg files and comment stripping.
import './host.ts';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { compareTlaJson, interpretTlc, parseTlcState, parseTlcValue, readTlaCfg, readTlaModule, sanyError, stripTla, tlcTrace, tlcMessages } from '../tla.ts';

test('tla values: every kind TLC prints converts to JSON', () => {
  assert.equal(parseTlcValue('42'), 42);
  assert.equal(parseTlcValue('-3'), -3);
  assert.equal(parseTlcValue('123456789012345678901234567890'), '123456789012345678901234567890', 'beyond a safe integer: the digits as a string');
  assert.equal(parseTlcValue('TRUE'), true);
  assert.equal(parseTlcValue('FALSE'), false);
  assert.equal(parseTlcValue('"x\\"y\\\\z\\n"'), 'x"y\\z\n', 'string escapes');
  assert.equal(parseTlcValue('a1'), 'a1', 'a model value is a string');
  assert.deepEqual(parseTlcValue('<<>>'), []);
  assert.deepEqual(parseTlcValue('<<1, "a", <<2>>>>'), [1, 'a', [2]], 'sequences and tuples are arrays');
  assert.deepEqual(parseTlcValue('{}'), { $set: [] });
  assert.deepEqual(parseTlcValue('{3, 1, 2}'), { $set: [1, 2, 3] }, 'sets are tagged, sorted');
  assert.deepEqual(parseTlcValue('{"b", 2, "a", 1, <<1>>, TRUE}'), { $set: [1, 2, 'a', 'b', true, [1]] }, 'numbers, then strings, then the rest by JSON');
  assert.deepEqual(parseTlcValue('1..3'), { $set: [1, 2, 3] }, 'an interval is a set');
  assert.deepEqual(parseTlcValue('[a |-> 1, b |-> {}]'), { a: 1, b: { $set: [] } }, 'records are objects');
  assert.deepEqual(parseTlcValue('(a :> 1 @@ b :> 2)'), { a: 1, b: 2 }, 'functions are objects');
  assert.deepEqual(parseTlcValue('(1 :> "x" @@ 3 :> "y")'), { 1: 'x', 3: 'y' }, 'integer keys as decimal strings');
  assert.deepEqual(parseTlcValue('(<<1, 2>> :> TRUE @@ <<3, 4>> :> FALSE)'), { '[1,2]': true, '[3,4]': false }, 'other keys as their JSON');
  assert.deepEqual(parseTlcValue('[f |-> (p :> <<1>>), s |-> {[x |-> 1]}]'), { f: { p: [1] }, s: { $set: [{ x: 1 }] } }, 'nested');
  assert.deepEqual(parseTlcValue('<< [type |-> "send"],\n   [type |-> "deliver"] >>'), [{ type: 'send' }, { type: 'deliver' }], 'values spanning lines');
  assert.throws(() => parseTlcValue('<<1, 2'), /cannot read TLC value/);
  assert.throws(() => parseTlcValue('1 2'), /trailing text/);
  assert.ok(compareTlaJson(2, 10) < 0 && compareTlaJson('a', 1) > 0);
});

test('tla values: states read /\\ lines, a single variable, multi-line values; keys sorted; unreadable values kept as text', () => {
  assert.deepEqual(parseTlcState(['/\\ z = <<1,', '   2>>', '/\\ a = {}']), { a: { $set: [] }, z: [1, 2] });
  assert.deepEqual(Object.keys(parseTlcState(['/\\ z = 1', '/\\ a = 2'])), ['a', 'z']);
  assert.deepEqual(parseTlcState(['x = 0']), { x: 0 });
  assert.deepEqual(parseTlcState(['/\\ f = [x \\in S |-> 1]']), { f: { $text: '[x \\in S |-> 1]' } });
});

const msg = (code: number, cls: number, body: string): string => `@!@!@STARTMSG ${code}:${cls} @!@!@\n${body}\n@!@!@ENDMSG ${code} @!@!@`;
const STATS = [msg(2199, 0, '7 states generated, 5 distinct states found, 0 states left on queue.'), msg(2194, 0, 'The depth of the complete state graph search is 4.')].join('\n');
const VERSION = msg(2262, 0, 'TLC2 Version 2.19 of 08 August 2024 (rev: 5a47802)');

test('tla output: messages, an invariant violation and its trace', () => {
  const out = [
    'Picked up JAVA_TOOL_OPTIONS: -Dx=y',
    VERSION,
    'Parsing file /x/Chan.tla',
    msg(2110, 1, 'Invariant Fifo is violated.'),
    msg(2121, 1, 'The behavior up to this point is:'),
    msg(2217, 4, '1: <Initial predicate>\n/\\ got = <<>>\n/\\ q = <<>>'),
    msg(2217, 4, '2: <Send line 13, col 12 to line 17, col 44 of module Chan>\n/\\ got = <<>>\n/\\ q = <<1>>'),
    msg(2217, 4, '3: <Deliver(2) line 19, col 12 to line 23, col 67 of module Chan>\n/\\ got = <<2>>\n/\\ q = <<>>'),
    STATS,
  ].join('\n');
  const { messages, stray } = tlcMessages(out);
  assert.equal(messages.length, 8);
  assert.deepEqual(stray, ['Parsing file /x/Chan.tla']);
  const t = interpretTlc(out, 12, false, '', 1000);
  assert.equal(t.kind, 'violation');
  assert.equal(t.name, 'Fifo');
  assert.equal(t.version, '2.19');
  assert.deepEqual([t.generated, t.distinct, t.depth], [7, 5, 4]);
  assert.deepEqual(t.trace, [
    { action: null, vars: { got: [], q: [] } },
    { action: 'Send', vars: { got: [], q: [1] } },
    { action: 'Deliver', vars: { got: [2], q: [] } },
  ]);
});

test('tla output: initial-state violation, action property, deadlock, temporal lasso and stuttering', () => {
  const init = interpretTlc([msg(2107, 1, 'Invariant Inv is violated by the initial state:\nv = 3'), STATS].join('\n'), 12, false, '', 1000);
  assert.deepEqual([init.kind, init.name, init.trace], ['violation', 'Inv', [{ action: null, vars: { v: 3 } }]]);
  const act = interpretTlc([msg(2112, 1, 'Action property Act2 is violated.'), msg(2121, 1, 'The behavior up to this point is:'), msg(2217, 4, '1: <Initial predicate>\nx = 0')].join('\n'), 13, false, '', 1000);
  assert.deepEqual([act.kind, act.name], ['violation', 'Act2']);
  const dl = interpretTlc([msg(2114, 1, 'Deadlock reached.'), msg(2121, 1, 'The behavior up to this point is:'), msg(2217, 4, '1: <Initial predicate>\nx = 0')].join('\n'), 11, false, '', 1000);
  assert.deepEqual([dl.kind, dl.trace.length], ['deadlock', 1]);
  const lasso = interpretTlc([
    msg(2116, 1, 'Temporal properties were violated.'),
    msg(2264, 1, 'The following behavior constitutes a counter-example:'),
    msg(2217, 4, '1: <Initial predicate>\nx = 0'),
    msg(2217, 4, '2: <Inc line 5, col 8 to line 5, col 23 of module Loop>\nx = 1'),
    msg(2122, 4, '1: Back to state: <Inc line 5, col 8 to line 5, col 23 of module Loop>'),
  ].join('\n'), 13, false, '', 1000);
  assert.equal(lasso.kind, 'temporal');
  assert.deepEqual(lasso.trace, [{ action: null, vars: { x: 0 } }, { action: 'Inc', vars: { x: 1 } }, { action: 'Inc', vars: { x: 0 }, backTo: 0 }]);
  const stutter = tlcTrace(tlcMessages([msg(2217, 4, '1: <Initial predicate>\nx = 0'), msg(2218, 4, '2: Stuttering')].join('\n')).messages);
  assert.deepEqual(stutter, [{ action: null, vars: { x: 0 } }, { action: 'Stuttering', vars: { x: 0 }, backTo: 0 }]);
});

test('tla output: errors, timeouts, a start failure and a run that did not complete are errored', () => {
  const div = interpretTlc([msg(1000, 1, ''), msg(2179, 0, 'The second argument of \\div is 0.'), msg(2103, 1, 'The error occurred when TLC was evaluating')].join('\n'), 75, false, '', 1000);
  assert.deepEqual([div.kind, div.error], ['error', 'TLC: The second argument of \\div is 0.']);
  const undef = interpretTlc(msg(2229, 1, 'The invariant Nope specified in the configuration file\nis not defined in the specification.'), 151, false, '', 1000);
  assert.match(undef.error, /^TLC: The invariant Nope specified in the configuration file$/);
  const parse = interpretTlc(['Semantic errors:', '*** Errors: 1', 'Unknown operator: `y\'.', msg(3002, 1, 'Parsing or semantic analysis failed.')].join('\n'), 150, false, '', 1000);
  assert.match(parse.error, /^TLC: Parsing or semantic analysis failed\. .*Unknown operator/);
  assert.deepEqual(interpretTlc('', null, true, '', 3000), { kind: 'error', name: null, trace: [], error: "timed out after 3 s (TLC's process group was killed)", generated: null, distinct: null, depth: null, version: '' });
  assert.match(interpretTlc('', null, false, 'spawn java ENOENT', 1000).error, /^could not start java: spawn java ENOENT/);
  assert.match(interpretTlc('Exception in thread "main"', 1, false, '', 1000).error, /^TLC exited with status 1: Exception in thread "main"/);
  assert.equal(interpretTlc(VERSION, 0, false, '', 1000).error, 'TLC did not report that model checking completed');
  assert.equal(interpretTlc([msg(2193, 0, 'Model checking completed. No error has been found.'), STATS].join('\n'), 0, false, '', 1000).kind, 'ok');
});

test('tla output: SANY parse and semantic errors', () => {
  const parseErr = '****** SANY2 Version 2.1\nParsing file /x/Bad.tla\n***Parse Error***\nEncountered "====" at line 5, column 1 and token "="\n\nResidual stack trace follows:\nExpression starting at line 4, column 9.\n\nFatal errors while parsing TLA+ spec in file Bad.tla\n';
  assert.equal(sanyError(parseErr, 255, false, ''), 'Encountered "====" at line 5, column 1 and token "="');
  const sem = 'Semantic processing of module Bad2\nSemantic errors:\n\n*** Errors: 1\n\nline 4, col 13 to line 4, col 13 of module Bad2\n\nUnknown operator: `y\'.\n';
  assert.equal(sanyError(sem, 0, false, ''), "Unknown operator: `y'. (line 4, col 13 to line 4, col 13 of module Bad2)", 'SANY exits 0 on a semantic error; the output decides');
  assert.equal(sanyError('Parsing file /x/A.tla\nSemantic processing of module A\n', 0, false, ''), null);
  assert.equal(sanyError('', null, true, ''), 'SANY timed out');
});

test('tla sources: comments and strings are stripped with positions kept', () => {
  const src = 'A == 1 \\* Print\n(* Assert (* nested *) TLCSet *) B == "Print"\nC == 2';
  const s = stripTla(src);
  assert.equal(s.split('\n').length, 3);
  assert.equal(s.length, src.length);
  assert.doesNotMatch(s, /Print|Assert|TLCSet/);
  assert.match(s, /B == "\s+"/);
});

function tmpFile(name: string, content: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specgraph-tla-'));
  const p = path.join(dir, name);
  fs.writeFileSync(p, content);
  return p;
}

test('tla sources: a module\'s name, definitions, imports, citations and side effects', () => {
  const p = tmpFile('M.tla', `---- MODULE M ----
EXTENDS Naturals,
        Sequences, TLC
LOCAL Helper == INSTANCE Other WITH x <- 1
\\* req: X-A-1, X-B-2
\\* req-none: X-C-3 — needs no definition
\\* req: not an id
Next(i) == Print(i, TRUE)
\\* a comment
\\* check: X-A-1
Prop == TRUE
\\* req-none: X-D-4
====
`);
  const m = readTlaModule(p, 'M.tla', false);
  assert.equal(m.name, 'M');
  assert.deepEqual(m.defs.map((d) => [d.name, d.line, d.check?.ids ?? null]), [['Helper', 4, null], ['Next', 8, null], ['Prop', 11, ['X-A-1']]]);
  assert.deepEqual(m.imports.map((i) => [i.how, i.name, i.line]), [['EXTENDS', 'Naturals', 2], ['EXTENDS', 'Sequences', 3], ['EXTENDS', 'TLC', 3], ['INSTANCE', 'Other', 4]]);
  assert.deepEqual(m.citations.map((c) => [c.kind, c.ids, c.line]), [['req', ['X-A-1', 'X-B-2'], 5], ['req-none', ['X-C-3'], 6], ['req-none', ['X-D-4'], 12]]);
  assert.deepEqual(m.problems.map((x) => [x.req, x.line]), [['TLA-7', 7], ['TLA-7', 12]]);
  assert.deepEqual(m.sideEffects, [{ op: 'Print', line: 8 }]);
  assert.deepEqual(m.checkLines, [10]);
  fs.rmSync(path.dirname(p), { recursive: true, force: true });
});

test('tla cfg: sections, header lines, and the base every run starts from', () => {
  const p = tmpFile('Props.x.cfg', `\\* bound: N = 2
\\* expect: violation Fifo
\\* expect: deadlock
\\* check: X-A-1, X-B-2
\\* expect: something else
CONSTANTS N = 2 (* a comment *)
  Procs = {a, b}
SPECIFICATION Spec
INVARIANTS Fifo
  TypeOK
PROPERTY Live
CHECK_DEADLOCK TRUE
`);
  const c = readTlaCfg(p, 'check/Props.x.cfg');
  assert.equal(c.stem, 'Props.x');
  assert.equal(c.module, 'Props');
  assert.equal(c.bound, 'N = 2');
  assert.deepEqual(c.specification, { name: 'Spec', line: 8 });
  assert.deepEqual(c.invariants.map((x) => x.name), ['Fifo', 'TypeOK']);
  assert.deepEqual(c.properties.map((x) => x.name), ['Live']);
  assert.equal(c.checkDeadlock, true);
  assert.deepEqual(c.expects, [{ kind: 'violation', name: 'Fifo', line: 2 }, { kind: 'deadlock', line: 3 }]);
  assert.deepEqual(c.ids, ['X-A-1', 'X-B-2']);
  assert.deepEqual(c.problems.map((x) => [x.req, x.line]), [['TLA-3', 5]]);
  assert.equal(c.base, 'CONSTANTS N = 2\n  Procs = {a, b}\nSPECIFICATION Spec\n');
  fs.rmSync(path.dirname(p), { recursive: true, force: true });
});

test('tla sources: comment conventions count only in real \\* comments, not in block comments or strings', () => {
  const cfg = tmpFile('Props.cfg', `\\* bound: N = 2
(* An older run, kept for reference:
\\* expect: violation Fifo
\\* bound: N = 9
*)
CONSTANT Note = "\\* check: X-A-1" \\* check: X-B-2
SPECIFICATION Spec
INVARIANT Fifo
`);
  const c = readTlaCfg(cfg, 'check/Props.cfg');
  assert.equal(c.bound, 'N = 2');
  assert.deepEqual(c.expects, []);
  assert.deepEqual(c.ids, [], 'a header is a whole-line comment');
  const mod = tmpFile('M.tla', `---- MODULE M ----
(* \\* req: X-A-1 *)
Msg == "\\* req: X-B-2"
\\* req: X-C-3
A == 1 \\* req: X-D-4
(*
\\* check: X-E-5
*)
B == 2
====
`);
  const m = readTlaModule(mod, 'M.tla', false);
  assert.deepEqual(m.citations.map((x) => [x.ids, x.line]), [[['X-C-3'], 4], [['X-D-4'], 5]]);
  assert.deepEqual(m.checkLines, []);
  assert.deepEqual(m.defs.map((d) => [d.name, d.check]), [['Msg', null], ['A', null], ['B', null]]);
  fs.rmSync(path.dirname(cfg), { recursive: true, force: true });
  fs.rmSync(path.dirname(mod), { recursive: true, force: true });
});

test('tla cfg: string constants keep their text in the base, whatever they contain; comments do not', () => {
  const p = tmpFile('Props.cfg', `\\* bound: one mode
CONSTANT Mode = "INVARIANT (* not a comment *)" \\* a "quoted" comment
  Esc = "say \\"hi\\"" (* "gone" *)
SPECIFICATION Spec
INVARIANT Fifo
`);
  const c = readTlaCfg(p, 'check/Props.cfg');
  assert.deepEqual(c.invariants.map((x) => x.name), ['Fifo'], 'a keyword inside a string is not a section');
  assert.equal(c.base, 'CONSTANT Mode = "INVARIANT (* not a comment *)"\n  Esc = "say \\"hi\\""\nSPECIFICATION Spec\n');
  fs.rmSync(path.dirname(p), { recursive: true, force: true });
});
