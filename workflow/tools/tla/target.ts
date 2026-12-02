// The tla target: units that are TLA+ models, checked with TLC (tla.ts). Its module's default
// export is the TargetFactory of tools/target-api.ts; the core knows nothing else of it.

import * as path from 'node:path';
import { TARGET_API, type Target, type TargetFactory, type TargetFindings } from '../target-api.ts';
import {
  MECHANISED_TLA,
  TLA_NODE_KEYS,
  analyzeTlaUnit,
  diagramCommand,
  fetchToolsCommand,
  tlaChecksRun,
  tlaDependencyError,
  tlaFindings,
  tlaLoadConfig,
  tlaReadNodeKeys,
  tlaStatusNotes,
  tlaValidateNode,
} from './tla.ts';

const factory: TargetFactory = (_host, name): Target => ({
  api: TARGET_API,
  name,
  description: 'TLA+ models, checked with TLC',
  runner: 'tlc',
  runnerInRecords: true,
  evidenceDirs: ['traces'],
  // The target's constraint library, relative to this module.
  constraintLibrary: '../../../targets/tla/constraints',
  mechanised: MECHANISED_TLA,
  nodeKeys: TLA_NODE_KEYS,
  readNodeKeys: (fm, report) => tlaReadNodeKeys(fm, report),
  validateNode: (node, spec, report) => tlaValidateNode(node, spec, report),
  dependencyError: (dependant, dependency) => tlaDependencyError(dependant, dependency),
  statusNotes: (node, spec) => tlaStatusNotes(node, spec),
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
});

export default factory;
