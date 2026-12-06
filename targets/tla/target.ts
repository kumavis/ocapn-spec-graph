// The tla target: units that are TLA+ models, checked with TLC (tla.ts). Its module's default
// export is the TargetFactory of tools/target-api.ts; the core knows nothing else of it.

import * as path from 'node:path';
import type { Target, TargetFactory, TargetFindings } from '../../workflow/tools/target-api.ts';
import { setHost } from './host.ts';
import {
  MECHANISED_TLA,
  TLA_NODE_KEYS,
  analyzeTlaUnit,
  checkedOnlyOf,
  diagramCommand,
  fetchToolsCommand,
  modelledBy,
  modelsOf,
  tlaChecksRun,
  tlaDependencyError,
  tlaFindings,
  tlaLoadConfig,
  tlaReadNodeKeys,
  tlaStatusNotes,
  tlaValidateNode,
} from './tla.ts';
import { tlaDoctor, tlaInit } from './setup.ts';

const factory: TargetFactory = (host, name): Target => {
  setHost(host, name);
  return {
  api: 1,
  name,
  description: 'TLA+ models, checked with TLC',
  runner: 'tlc',
  runnerInRecords: true,
  evidenceDirs: ['traces'],
  // The target's constraint library, relative to this module.
  constraintLibrary: 'constraints',
  mechanised: MECHANISED_TLA,
  nodeKeys: TLA_NODE_KEYS,
  readNodeKeys: (fm, report) => tlaReadNodeKeys(fm, report),
  validateNode: (node, spec, report) => tlaValidateNode(node, spec, report),
  dependencyError: (dependant, dependency) => tlaDependencyError(dependant, dependency),
  statusNotes: (node, spec) => tlaStatusNotes(node, spec),
  // status --json: on every node, what models it abstracts, which models abstract it, its checked-only IDs.
  statusFields: (node, spec) => ({ models: modelsOf(node), modelledBy: modelledBy(spec, node.id), checkedOnly: checkedOnlyOf(node) }),
  traceNotes: (node, id) => (checkedOnlyOf(node).includes(id) ? ["checked-only: a guarantee the model's checks verify; the model does not cite it"] : []),
  analyze: (unit) => analyzeTlaUnit(unit.spec, unit.id),
  // TLA-7 is the tla target's traceability; it does not mechanise TRACE-1..3, so the core uses these words nowhere yet.
  citationForms: {
    cites: { req: '\\* req:', 'req-none': '\\* req-none:', test: 'check', 'skipped-test': 'check', suite: 'check' },
    missingCheck: 'no check of gen/{unit}/check/ cites {id}',
    missingImpl: 'no \\* req: {id} in the model (gen/{unit}/*.tla) and no \\* req-none:',
  },
  findings: (units) => {
    const out = new Map<string, TargetFindings>();
    for (const u of units) {
      const { findings, warnings } = tlaFindings(u.spec, u.id);
      out.set(u.id, { byRequirement: findings, warnings });
    }
    return out;
  },
  runChecks: (unit) => tlaChecksRun(unit.spec, unit.id),
  loadConfig: (raw, root) => tlaLoadConfig(raw, root),
  // init: the ignore line of .tools/ and a note to fetch the tools; doctor: Java and the fetched tools.
  init: (ctx) => tlaInit(ctx),
  doctor: (ctx) => tlaDoctor(ctx),
  commands: {
    'fetch-tools': {
      usage: `  fetch-tools                 download the pinned TLA+ tools (tla2tools.jar, checked by sha256) into .tools/,
                              for units with target: tla`,
      async: true,
      run: (ctx, extra) => fetchToolsCommand(ctx, extra),
    },
    diagram: {
      usage: `  diagram <id> [<trace.json>...] [--out <dir>]
                              render counterexample traces of a tla unit (default: all of gen/<id>/traces/)
                              as SVG space-time diagrams, next to each trace or into <dir>`,
      async: false,
      flags: ['--out'],
      run: (ctx, _extra, spec, options) => {
        const [id, ...files] = ctx.args;
        if (id === undefined) return { code: 2, stdout: '', stderr: 'usage: specgraph diagram <id> [<trace.json>...] [--out <dir>]\n' };
        const outDir = options.get('--out');
        const r = diagramCommand(spec(), id, files, outDir === undefined ? null : path.resolve(ctx.cwd, outDir), ctx.cwd);
        if (ctx.json) return { code: r.code, stdout: JSON.stringify(r.json, null, 2) + '\n', stderr: '' };
        return { code: r.code, stdout: r.out.length > 0 ? r.out.join('\n') + '\n' : '', stderr: r.err.length > 0 ? r.err.join('\n') + '\n' : '' };
      },
    },
  },
  };
};

export default factory;
