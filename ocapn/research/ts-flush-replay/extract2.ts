// Extracts the notation, harness and vector tables from a node file and runs every row
// against a transcription. Usage: node extract2.ts <node.md> [<lib.ts>]
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { symbol, record } from '/home/user/ocapn-spec-graph/ocapn/gen/syrup/index.ts';
import { peerLocator, samePeer } from '/home/user/ocapn-spec-graph/ocapn/gen/locators/index.ts';
import { keyPairFromSeed, publicId, sessionId } from '/home/user/ocapn-spec-graph/ocapn/gen/crypto/index.ts';
import { buildStartSession, descFromSyrup, descToSyrup } from '/home/user/ocapn-spec-graph/ocapn/gen/messages/index.ts';
const md = readFileSync(process.argv[2], 'utf8');
const lib = await import(process.argv[3] ?? './ref2.ts');
const vec = md.slice(md.indexOf('## Vectors'), md.indexOf('## Decisions'));
const blocks = [...vec.matchAll(/```js\n([\s\S]*?)```/g)].map((m) => m[1]);
if (blocks.length !== 2) throw new Error('blocks ' + blocks.length);
const [notation, harness] = blocks;
const scripts = [];
let cur;
for (const line of vec.split('\n')) {
  const h = line.match(/^### (\w+): (.*)$/);
  if (h) { cur = { id: h[1], title: h[2], rows: [] }; scripts.push(cur); continue; }
  if (cur && /^\| [A-Z]+\d+ \|/.test(line)) {
    const cells = line.split(' | ').map((c) => c.replace(/^\| ?/, '').replace(/ ?\|$/, ''));
    if (cells.length !== 5) throw new Error('cells ' + line);
    const un = (c) => (c === '-' ? '' : c.replace(/^`/, '').replace(/`$/, ''));
    cur.rows.push([cells[0], un(cells[1]), un(cells[2]), un(cells[3]), cells[4]]);
  }
}
const FRESH = new Set(['X', 'ZA']);
let fail = 0, rows = 0;
const ids = new Set();
const rowIds = new Set();
for (const sc of scripts) {
  let body = notation + harness + '\nconst v = {};\n';
  for (const [id, step, out, then, cites] of sc.rows) {
    rows++; for (const c of cites.split(', ')) ids.add(c);
    if (rowIds.has(id)) throw new Error('duplicate row ' + id); rowIds.add(id);
    const pre = FRESH.has(sc.id) ? 'setup(); rx(START_P); for (const k of Object.keys(v)) delete v[k];\n' : '';
    body += `${pre}OUT = [];\ntry { ${step}; } catch (e) { __r(${JSON.stringify(id)}, 'threw ' + e.stack); }\n`
      + `{ let __ok; try { __ok = ${then === '' ? 'true' : `(() => ${then})()`}; } catch (e) { __ok = 'then threw ' + e; }\n`
      + `__chk(${JSON.stringify(id)}, OUT, ${out}, __ok); }\n`;
  }
  const f = new Function('createVat', 'Ref', 'SessionError', 'symbol', 'record', 'peerLocator', 'samePeer', 'keyPairFromSeed', 'publicId', 'sessionId', 'buildStartSession', 'descFromSyrup', 'descToSyrup', 'isDeepStrictEqual', '__chk', '__r', body);
  const __r = (id, msg) => { fail++; console.log(id, msg); };
  const __chk = (id, got, want, ok) => {
    if (!isDeepStrictEqual(got, want)) { fail++; console.log(id, 'OUTPUT MISMATCH\n got ', JSON.stringify(got, (k, x) => (typeof x === 'bigint' ? x + 'n' : typeof x === 'symbol' ? 'sym:' + Symbol.keyFor(x) : x instanceof Uint8Array ? 'bytes:' + Buffer.from(x).toString('hex') : x)), '\n want', JSON.stringify(want, (k, x) => (typeof x === 'bigint' ? x + 'n' : typeof x === 'symbol' ? 'sym:' + Symbol.keyFor(x) : x instanceof Uint8Array ? 'bytes:' + Buffer.from(x).toString('hex') : x))); }
    if (ok !== true) { fail++; console.log(id, 'THEN failed', ok); }
  };
  try {
    f(lib.createVat, lib.Ref, lib.SessionError, symbol, record, peerLocator, samePeer, keyPairFromSeed, publicId, sessionId, buildStartSession, descFromSyrup, descToSyrup, isDeepStrictEqual, __chk, __r);
  } catch (e) { fail++; console.log(sc.id, 'script threw', e); }
}
const reqs = new Set([...md.matchAll(/\*\*(SES-[A-Z]+-\d+)\*\*/g)].map((m) => m[1]));
const unknown = [...ids].filter((i) => !reqs.has(i));
const uncited = [...reqs].filter((r) => !ids.has(r));
console.log(`scripts ${scripts.length} (${scripts.map((s) => s.id + ':' + s.rows.length).join(' ')}), rows ${rows}, failures ${fail}`);
console.log('cited IDs not in node:', unknown.join(' ') || 'none');
console.log('requirements no vector cites:', uncited.join(' '));
