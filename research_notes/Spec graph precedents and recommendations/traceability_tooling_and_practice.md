# Requirements-traceability tooling and practice (docs-as-code tools, safety standards, spec-to-test tracing)

Scope note. Research date 2026-12-02. Primary sources were read by cloning the repositories at these heads (all public GitHub):
Doorstop `doorstop-dev/doorstop` b91a931 (2026-11-04, pyproject version 3.2);
Requiem `danieleades/requiem` 681a2d1 (2026-08-03; crates at 0.1.1, released 2025-11-14);
OpenFastTrace `itsallcode/openfasttrace` 9bf0d34 (2026-11-30; 4.12.2 "unreleased" in changelog);
StrictDoc `strictdoc-project/strictdoc` 0337bb7 (2026-12-01; `__version__ = "0.32.4"`, release 2026-11-30);
FLS `rust-lang/fls` bca860e (2026-11-17);
Ferrocene `ferrocene/ferrocene` (sparse: `ferrocene/doc`, `ferrocene/tools/traceability-matrix`, 2026-11-25).
Web pages were read with a fetch tool that summarises; those are marked [web]. Items marked [recalled] come from memory and were not checked this session. Items marked [secondary] come from vendor or encyclopedia summaries, not the standard.

Correction to the first-pass survey (`00_first_pass_survey.md`): Requiem's fingerprint is **xxHash3-128 over Borsh-serialised body+tags**, not SHA-256; and `req suspect` exits **2** (not 1) when suspect links remain. OpenFastTrace's revision semantics are now verified from the repository user guide (they were "recalled" in the first pass).

## Doorstop (and Requiem as successor): item model, links, fingerprints, suspect links, review/clear

### Takeaway
Doorstop stores each requirement as one YAML (or Markdown+frontmatter) file inside a "document" folder; a child item lists parent UIDs, each with the parent's fingerprint at last review. Two independent staleness checks exist: (1) an item's own `reviewed` stamp (SHA-256 over UID, text, ref, references, link UIDs, plus opt-in extended attributes) vs. its current stamp → "unreviewed changes"; (2) each link's stored parent stamp vs. the parent's current stamp (computed *without* the parent's links) → "suspect link". Both are warnings; `doorstop review` re-stamps the item, `doorstop clear` re-stamps links. Requiem reimplements the parent-fingerprint half with UUIDs, multiple parents, CI exit codes and an MCP server, and drops the item-level `reviewed` stamp.

### Cited Findings
**Doorstop data model**
- A document is a folder with `.doorstop.yml` (`settings: digits, prefix, sep, itemformat, parent`); `parent` names the single parent document prefix, so documents form a tree (REQ → TUT → HLT, REQ → LLT). `prefix`, `digits`, `parent` are "read-only" after creation; `sep` "should be considered as read-only" once items exist. — [docs/reference/document.md](https://github.com/doorstop-dev/doorstop/blob/develop/docs/reference/document.md)
- Item formats: `yaml` (default) or `markdown` (YAML frontmatter, first heading = header, body = text); "formats can also be freely mixed within a document tree", configured per document. — [docs/reference/item.md](https://github.com/doorstop-dev/doorstop/blob/develop/docs/reference/item.md)
- Standard item attributes: `active`, `derived`, `normative`, `level`, `header`, `text`, `ref`/`references`, `links`, `reviewed`. Inactive items are excluded from publishing and validation. `derived: true` items are not expected to have parent links. `normative: false` + level ending `.0` = heading. — [item.md](https://github.com/doorstop-dev/doorstop/blob/develop/docs/reference/item.md)
- Link direction: child → parent. "A list of links to parent item(s)… `links: - REQ001: avwblqPimDJ2OgTrRCXxRPN8FQhUBWqPIXm7kSR95C4=`… the parent item UID and the fingerprint of the parent when it last reviewed. If the link has not yet been reviewed, the fingerprint is set to 'null' or omitted." There are no link types/roles. — [item.md](https://github.com/doorstop-dev/doorstop/blob/develop/docs/reference/item.md)
- `references` (array of `{path, type: file}`) contribute to the fingerprint; with `.doorstop.yml` `extensions: item_sha_required: true`, `doorstop review` writes a `sha:` (SHA-256 of the referenced file) into each reference entry. The code updates the sha only at review time (`Item.review()`), so a changed test file changes nothing until someone reviews. — [item.md](https://github.com/doorstop-dev/doorstop/blob/develop/docs/reference/item.md); [doorstop/core/item.py](https://github.com/doorstop-dev/doorstop/blob/develop/doorstop/core/item.py)
- Extended attributes: arbitrary extra keys; a document's `attributes: reviewed: [...]` list names which extended attributes enter the fingerprint; `attributes: defaults:` gives defaults. — [document.md](https://github.com/doorstop-dev/doorstop/blob/develop/docs/reference/document.md)

**Fingerprint computation (from code)**
- `Item.stamp(links=False)` hashes `[uid, text, ref]` + `references` (if any) + (if `links=True`) the link UIDs + each configured extended-reviewed attribute; `Stamp.digest` = SHA-256 over `str(value)` of each, URL-safe base64. — [item.py](https://github.com/doorstop-dev/doorstop/blob/develop/doorstop/core/item.py); [types.py](https://github.com/doorstop-dev/doorstop/blob/develop/doorstop/core/types.py)
- `reviewed` = `stamp(links=True)` when last reviewed; "Only the UID part of the link contributes to the fingerprint of the item… The fingerprint of the link does **not** contribute." Attributes `active`, `derived`, `normative`, `level`, `header` do **not** contribute. — [item.md](https://github.com/doorstop-dev/doorstop/blob/develop/docs/reference/item.md)
- A link's stored stamp is compared with the parent's `stamp()` with `links=False` (validation code `if uid.stamp != item.stamp()`), so re-parenting a parent does not make its children suspect; only parent uid/text/ref/references/extended-reviewed changes do. — [item.py](https://github.com/doorstop-dev/doorstop/blob/develop/doorstop/core/item.py)
- `reviewed: true` in a file is a "manually-confirmed matching hash, to be replaced later" (the `Stamp(True)` sentinel; replaced by the real stamp on next save). — [types.py](https://github.com/doorstop-dev/doorstop/blob/develop/doorstop/core/types.py)

**When suspect, how cleared, what it gates**
- Validation levels: INFO "No initial review done for an item"; WARNING "An item has unreviewed changes", "An item has a suspect linked to an item those fingerprint is not equal to the one recorded in the link", "A normative, non-derived item in a child document has no links", cycles, links to inactive/non-normative items; ERROR only for parent link to inactive item, unknown UID, missing external reference. `--strict-child-check` warns on parents with no child from each child document. — [docs/cli/validation.md](https://github.com/doorstop-dev/doorstop/blob/develop/docs/cli/validation.md)
- So suspect links and unreviewed changes are **warnings, not errors** by default (a CI gate needs `doorstop --error-all` or equivalent [recalled flag name; not re-checked]).
- `doorstop clear LLT005` re-stamps all of LLT005's parent links; `doorstop clear LLT005 REQ002 REQ003` only those parents; `doorstop clear LLR REQ`, `doorstop clear all`. `Item.clear()` just sets `uid.stamp = parent.stamp()` — no record of who cleared or why. — [validation.md](https://github.com/doorstop-dev/doorstop/blob/develop/docs/cli/validation.md); [quickstart.md](https://github.com/doorstop-dev/doorstop/blob/develop/docs/getting-started/quickstart.md); [item.py](https://github.com/doorstop-dev/doorstop/blob/develop/doorstop/core/item.py)
- `doorstop review REQ-001 | REQ | all` writes `reviewed = stamp(links=True)` (and reference shas). — [quickstart.md](https://github.com/doorstop-dev/doorstop/blob/develop/docs/getting-started/quickstart.md)
- Docs state the purpose modestly: the link fingerprint "is used by Doorstop to detect when a parent item is changed, as a convenience to the writer since such change may also affect its children." — [item.md](https://github.com/doorstop-dev/doorstop/blob/develop/docs/reference/item.md)

**Publishing, import/export**
- `doorstop publish TST` (text), `doorstop publish all ./dist/` (HTML), `--full-traceability` HTML traceability, `--latex`, Markdown (`.md` path); custom HTML/LaTeX templates. `doorstop export TST [path.csv]`, `doorstop import path.csv TST` (CSV/TSV/XLSX). — [publishing.md](https://github.com/doorstop-dev/doorstop/blob/develop/docs/cli/publishing.md); [interchange.md](https://github.com/doorstop-dev/doorstop/blob/develop/docs/cli/interchange.md)

**Requiem (`req`)**
- "Spiritual successor to Doorstop", aims to be faster, "support multiple parents per requirement", integrate with Sphinx/mdBook; "early stages and not ready for production use". — [README](https://github.com/danieleades/requiem/blob/main/README.md)
- File: Markdown + YAML frontmatter `_version, uuid, created, tags, parents: [{uuid, fingerprint, hrid}]`; HRID is the first token of the first heading (`# SYS-001 Title`). Links use UUIDs; the stored `hrid` is a convenience label corrected by `req sync`/`req clean`. — [README](https://github.com/danieleades/requiem/blob/main/README.md); [requiem-approach.md](https://github.com/danieleades/requiem/blob/main/docs/src/core-concepts/requiem-approach.md)
- Fingerprint = xxHash3-128 of Borsh-serialised `{body, tags}`; excludes title and HRID "so that renaming requirements or updating titles doesn't invalidate child requirement links", excludes parents. "Intentionally non-cryptographic: fingerprints are used for change detection, not adversarial integrity checks." — [req-core/src/domain/requirement.rs](https://github.com/danieleades/requiem/blob/main/req-core/src/domain/requirement.rs); [fingerprints.md](https://github.com/danieleades/requiem/blob/main/docs/src/maintaining/fingerprints.md)
- Workflow: edit parent → `req suspect` lists `SYS-001 → USR-001` mismatches → review child → `req accept SYS-001 USR-001` or `req accept --all`. — [fingerprints.md](https://github.com/danieleades/requiem/blob/main/docs/src/maintaining/fingerprints.md)
- Exit codes (spec CLI-SPC-001): no suspect links → print "✅ No suspect links detected." exit 0; suspect links → exit **2** "so table output is script-friendly"; unknown relationship → 64; IO → 70; cancel → 130. — [docs/src/requirements/CLI/SPC/001.md](https://github.com/danieleades/requiem/blob/main/docs/src/requirements/CLI/SPC/001.md)
- Requiem keeps its own requirements in the repo including "DFT" (defect) items such as "CORE-DFT-017: Suspect links silently skip orphaned graph nodes" — a finding-record kind analogous to spec-graph findings. — [SUMMARY.md](https://github.com/danieleades/requiem/blob/main/docs/src/SUMMARY.md)
- Not done: coverage reports, import/export (ReqIF/JSON/CSV) are "planned"; review status values "(current, suspect, under review, approved)" are "planned". The concept page still says automatic detection is "planned but not yet implemented", contradicting the maintaining page and CLI spec — doc drift inside the tool. — [advanced.md](https://github.com/danieleades/requiem/blob/main/docs/src/advanced.md); [requiem-approach.md](https://github.com/danieleades/requiem/blob/main/docs/src/core-concepts/requiem-approach.md)
- `req export summary` writes mdBook `SUMMARY.md` between `<!-- requiem:summary:start/end -->` markers; `--check` "fails CI when navigation has drifted". — [CHANGELOG](https://github.com/danieleades/requiem/blob/main/CHANGELOG.md)
- MCP server `req-mcp` (stdio JSON-RPC; `REQ_ROOT` env): tools `list_requirement_kinds, list_requirements, get_requirement, get_children, get_parents/get_ancestors/get_descendants, review` ("List suspect parent-child links with fingerprint drift"), `create_requirement(_kind), update_requirement, link_/unlink_requirement, delete_requirement` (refuse/orphan/cascade, dry-run), `review_requirement` ("Mark a suspect parent-child link as reviewed"). README: the project "serves as an experiment in using structured specifications to drive AI agent based development workflows"; gives `.mcp.json` for Claude Code and Codex config. — [req-mcp/README.md](https://github.com/danieleades/requiem/blob/main/req-mcp/README.md)

### Inferences
- Doorstop has exactly the two hashes spec-graph lacks for records: a per-item "reviewed" stamp (detects that an item changed since someone last signed it off) and a per-link stamp of the target (detects that a target changed since the link holder last looked). Spec-graph's requirement hashes in the lock are closest to the per-link stamp but are held by generated code, not by linking records (decision/upstream/finding). Borrowing the per-link stamp for `depends/affects/about/sources` would close the "nothing marks a record as needing review" gap.
- Design choices worth copying deliberately: hash only normative content (Requiem excludes title/HRID; Doorstop excludes level/header/active) so cosmetic edits do not create review noise; compute the target's hash *without its own links* so graph rewiring does not cascade.
- Weak spots to avoid: clearing records no reviewer, reason or date (both tools); suspect status is a warning by default (Doorstop); a re-stamp can be done in bulk (`clear all`, `accept --all`), which is the rubber-stamp risk.

### Gaps
- Exact Doorstop CLI flag that turns warnings into a failing exit (`--error-all`/`-W`?) not re-checked in this session.
- Doorstop GitHub issues on suspect-link usability were not surveyed.

## StrictDoc: grammar, relations/roles, source traceability, diff/impact, staleness, exports, roadmap

### Takeaway
StrictDoc (0.32.4, 2026-11-30, very active) has the richest docs-as-code data model: per-document grammars, typed relations with roles, two-way source-code links down to function/class/range/line with language-aware parsing, test-report and coverage ingestion, ReqIF/Excel/JSON export, and a Git diff/changelog view keyed on machine IDs (MIDs). It has **no suspect-link mechanism** in the user guide; the only hashes found are a SHA-256 "HASH" drift field for source-embedded nodes added for the Linux-kernel requirements template proposal and a `Hash` key on Markdown `File` relations.

### Cited Findings
- Document grammar: `[DOCUMENT]` with `[GRAMMAR] ELEMENTS: - TAG: REQUIREMENT FIELDS: - TITLE: UID TYPE: String REQUIRED: True ... RELATIONS: - TYPE: Parent ROLE: Refines`. Reserved fields include MID, UID, LEVEL, STATUS, TAGS, TITLE, STATEMENT, RATIONALE, COMMENT, RELATIONS. Grammars can be imported from file (`IMPORT_FROM_FILE`); documents composed (`DOCUMENT_FROM_FILE`). Strict syntax rules (one blank line between nodes, nothing outside the grammar). — [docs/strictdoc_01_user_guide.sdoc](https://github.com/strictdoc-project/strictdoc/blob/main/docs/strictdoc_01_user_guide.sdoc)
- Relation types: `Parent`, `Child`, `File`; "In most requirements projects, only the Parent relations should be used, possibly with roles. The Child relation should be used only in specific cases." Roles must be registered in the grammar; reverse name via `REVERSE_ROLE`. Circular references are validation errors. Links shown only if both ends have a UID. — [user guide](https://github.com/strictdoc-project/strictdoc/blob/main/docs/strictdoc_01_user_guide.sdoc)
- MID (machine identifier): per-document `OPTIONS: ENABLE_MID: True`, a random 32-hex ID on every node (e.g. `MID: 7fe2832d60014259a8d67a09f1db102a`), separate from the human UID; the diff feature "strongly recommended" MIDs because without them "If a node UID changes… StrictDoc cannot reliably determine whether the node has been modified or relocated." — [user guide](https://github.com/strictdoc-project/strictdoc/blob/main/docs/strictdoc_01_user_guide.sdoc)
- Source traceability is enabled with project feature `REQUIREMENT_TO_SOURCE_TRACEABILITY` in `strictdoc_config.py` (Python config replaced TOML in 2025 Q4). Two directions: (1) markers in code `@relation(REQ-1, scope=file|class|function|range_start|range_end|line[, role=Implementation])`; (2) in the requirement `RELATIONS: - TYPE: File VALUE: file.py [LINE_RANGE: 2, 4 | FUNCTION: Foo.hello_world | CLASS: ...] [ROLE: Test]`. Language-aware parsers for Python, C/C++, Rust (canonical paths, e.g. `<file::FooTuple as file::FooTrait>::bar`), Ada, Modelica, Robot Framework; a C prototype marker also links the function definition. — [user guide](https://github.com/strictdoc-project/strictdoc/blob/main/docs/strictdoc_01_user_guide.sdoc)
- Experimental: parsing whole SDoc nodes from source comments (C/C++/Rust); release notes describe "Node MID and HASH generation… for source nodes when they have corresponding SDoc nodes in the 'sidecar' .sdoc files used by the Linux requirements proposal". Code: `generate_code_hash` = `sha256("${PROJECT}${FILE_PATH}${INSTANCE}${CODE}")`, "Generate hash for drift detection as suggested by Linux kernel requirements template", run by `strictdoc manage auto-uid`. — [release notes](https://github.com/strictdoc-project/strictdoc/blob/main/docs/strictdoc_04_release_notes.sdoc); [manage_autouid_command.py](https://github.com/strictdoc-project/strictdoc/blob/main/strictdoc/cli/commands/manage_autouid_command.py)
- Markdown `File` relation dictionaries accept keys `Type, Path, Element, ID, Hash, Lines`. — [strictdoc/formats/markdown/reader.py](https://github.com/strictdoc-project/strictdoc/blob/main/strictdoc/formats/markdown/reader.py)
- Test-report integration: JUnit XML (incl. LLVM lit, cargo-nextest specifics), Robot Framework XML; gcovr code-coverage report; a "source coverage" page and traceability matrix are generated. — [user guide](https://github.com/strictdoc-project/strictdoc/blob/main/docs/strictdoc_01_user_guide.sdoc); [release notes 0.32.3](https://github.com/strictdoc-project/strictdoc/blob/main/docs/strictdoc_04_release_notes.sdoc)
- Change/impact: experimental `DIFF` feature: web "Diff/Changelog" screen and `strictdoc export . --generate-diff-git="HEAD^..HEAD"`, showing added/removed/modified nodes "using a style similar to Git diffs". This is a version diff, not a downstream-impact or suspect report. — [user guide](https://github.com/strictdoc-project/strictdoc/blob/main/docs/strictdoc_01_user_guide.sdoc)
- Exports: static HTML (with inbound links), HTML via Sphinx/RST, PDF via Sphinx/LaTeX and HTML2PDF, JSON, ReqIF import/export, Excel import/export, SPDX generator (with SHA-256 of files/snippets). Custom validations via Python plugins. Query engine for filtering. — [user guide](https://github.com/strictdoc-project/strictdoc/blob/main/docs/strictdoc_01_user_guide.sdoc); [spdx_generator.py](https://github.com/strictdoc-project/strictdoc/blob/main/strictdoc/formats/spdx/spdx_generator.py)
- Markdown support (experimental) can keep StrictDoc fields in an H1 metadata block while YAML front matter holds other tools' fields: "the front matter holds the `name` and `description` of an agent skill, and the H1 metadata block holds the StrictDoc fields." — [user guide](https://github.com/strictdoc-project/strictdoc/blob/main/docs/strictdoc_01_user_guide.sdoc)
- AI: the backlog item SDOC-RMC-30 "AI Assistant: The Requirements Tool shall provide integration with AI tools (e.g., ChatGPT)" has `STATUS: Backlog`. No MCP server was found in the repo docs. The repo ships DO-178 and Zephyr requirement documents (`strictdoc_40_DO178_requirements.sdoc`, `strictdoc_41_Zephyr_requirements.sdoc`). — [Backlog.sdoc](https://github.com/strictdoc-project/strictdoc/blob/main/docs/strictdoc_28_Backlog.sdoc)
- Release cadence late 2026: 0.30.1 (09-15), 0.30.2–0.30.4 (Oct), 0.31.0 (11-18), 0.31.1, 0.32.0–0.32.4 (11-22 to 11-30); recent work is performance (full HTML export 37 s → 13 s on its own docs; no-change export 3.2 s → 0.6 s). — [release notes](https://github.com/strictdoc-project/strictdoc/blob/main/docs/strictdoc_04_release_notes.sdoc)

### Inferences
- StrictDoc's function-scope links are the precedent for spec-graph's `// req: ID` comments but are richer (scope, role, both directions). Its MID/UID split matches Requiem's UUID/HRID split: stable machine ID for tracking, human ID for reading.
- The Linux-kernel template's hash of `project+path+instance+code` is the closest external precedent to "lock generated code against the node": a hash over the *code* that an SDoc node describes, to detect code drift. It is new (2026) and experimental.

### Gaps
- Whether StrictDoc validates the `HASH`/`Hash` values and reports a mismatch (vs. only generating them) was not established; no validation code was found by grep.
- StrictDoc 2026 roadmap beyond the backlog file (e.g. public statements on AI/agents) not found.

## OpenFastTrace (OFT): revisioned IDs, Needs/Covers, outdated coverage, tracing report

### Takeaway
OFT encodes the review trigger in the ID itself: `type~name~revision`. A semantic change is signalled by the author bumping the revision; every `Covers`/coverage tag still naming the old revision becomes "outdated", and `oft trace` exits 1 on any defect, so a CI build fails until each covering item, code tag and test tag is updated. Coverage is demanded explicitly per item (`Needs: impl, utest`) and checked by artifact type.

### Cited Findings
- ID = artifact type (ASCII letters; conventional `feat, req, arch, dsn, impl, utest, itest, stest, uman, oman`) + name (letters/digits, `_ - .`, dot for hierarchy) + revision (positive integer, "by convention usually is started at one"); `req~example~1` ≡ `req~example#1`. — [concepts_and_terms.md](https://github.com/itsallcode/openfasttrace/blob/main/doc/user_guide/introduction/concepts_and_terms.md)
- "The revision is intended to obsolete existing coverage links in case the content of a specification item changed semantically. Incrementing the revision voids all existing links to this item so that authors linking to the item know they have to check for changes and adapt the covering items." Example: changing the list of supported browsers → bump; adding a missing period → no bump. — [concepts_and_terms.md](https://github.com/itsallcode/openfasttrace/blob/main/doc/user_guide/introduction/concepts_and_terms.md)
- Markdown item: `` `req~this-is-the-id~1` `` then description; keywords `Status:` (`draft, proposed, approved, rejected`), `Covers:` (one-line or list), `Needs:` (artifact types), `Depends:` ("no effect on the coverage"), `Rationale:`, `Comment:`, `Tags:`. — [writing_a_specification.md](https://github.com/itsallcode/openfasttrace/blob/main/doc/user_guide/use_cases/writing_a_specification.md)
- Code/test tags: `// [impl->dsn~validate-authentication-request~1]`; optional own ID `[impl~validate-password~2->dsn~...~1]`; forwarding `[dsn->req~1password-login~1>>impl,test]` (pass a need down without writing an item); Markdown `<!-- [doc->req~user-guide~1] -->`; RST `.. [doc->...]`; Gherkin scenarios with `# Covers:` / `# Needs:` comments. — [input_format_support.md](https://github.com/itsallcode/openfasttrace/blob/main/doc/user_guide/reference/input_format_support.md)
- Link statuses. Outgoing: Covers (ok), **Predated** (covers newer revision than exists), **Outdated** (covers older revision), Ambiguous (duplicate IDs), Unwanted (target did not `Need` this type), Orphaned (target missing). Incoming: Covered Shallow (ok), Covered Unwanted, Covered Predated, Covered Outdated. Bidirectional: Duplicate. "'Outdated' coverage typically happens when an existing specification item was updated, but the coverage wasn't. This is one of the most useful safeguards in OFT." — [understanding_and_fixing_broken_requirement_branches.md](https://github.com/itsallcode/openfasttrace/blob/main/doc/user_guide/use_cases/understanding_and_fixing_broken_requirement_branches.md)
- Direct vs transitive defects: direct = this item's own coverage missing/outdated; transitive = a provider further down the chain has a defect ("leaf perfectly attached to a twig, but the twig itself is broken off"). — [same](https://github.com/itsallcode/openfasttrace/blob/main/doc/user_guide/use_cases/understanding_and_fixing_broken_requirement_branches.md)
- Report verbosity levels include `failures`, `direct_failures`, `failure_summaries`, `failure_details` (default); HTML, plain text, XML (aspec) reports. — [oft_command_line.md](https://github.com/itsallcode/openfasttrace/blob/main/doc/user_guide/reference/oft_command_line.md)
- Gate: `CliStarter` returns `TraceCommand.run() ? OK : FAILURE`, and `TraceCommand.run()` returns `trace.hasNoDefects()`; exit codes 0 ok / 1 failure / 2 CLI error. — [TraceCommand.java](https://github.com/itsallcode/openfasttrace/blob/main/core/src/main/java/org/itsallcode/openfasttrace/core/cli/commands/TraceCommand.java); [exit_codes.md](https://github.com/itsallcode/openfasttrace/blob/main/doc/user_guide/oft_api/exit_codes.md)
- Status filtering `oft trace -w approved,proposed doc/`; 4.12.2 (unreleased) fixes that unknown `Status:` values were "silently treating the affected items as approved". — [filtering_by_status.md](https://github.com/itsallcode/openfasttrace/blob/main/doc/user_guide/use_cases/filtering_by_status.md); [changes_4.12.2.md](https://github.com/itsallcode/openfasttrace/blob/main/doc/changes/changes_4.12.2.md)

### Inferences
- OFT's revision is a human-decided "semantic hash": it avoids noise from editorial edits (the problem Doorstop/Requiem handle by excluding fields) at the cost of trusting the author to bump. Spec-graph hashes text automatically; an OFT-style explicit "semantic version" alongside the hash would let editorial edits skip review, but the hash catches forgotten bumps. A combined rule (hash change without revision bump → "editorial; confirm" warning) is a cheap hybrid.
- "Needs" is the inverse of what spec-graph has: the requirement declares which artifact kinds must cover it, so missing coverage is detectable per item rather than only per test-name convention.

### Gaps
- No OFT feature for LLM agents was found in the repository docs.

## sphinx-needs and Eclipse S-CORE

### Takeaway
sphinx-needs (9.3.0) makes "needs" (typed items) Sphinx directives with configurable types, typed link fields with incoming/outgoing names, schema validation and warnings that fail a `-W` build, and a `needs.json` export. No suspect-link or per-link hash was found in the configuration reference. S-CORE builds a cross-repo automotive docs-as-code stack on it with code tags `# req-Id:` and test properties `fully_verifies`/`partially_verifies`, and says requirement versioning across releases is not yet addressed.

### Cited Findings
- `needs_types` keys: `directive, title, prefix, color, style` (+ optional `inherits, fields, links, id_regex, directive_name`); dict form since 9.1.0. Link names in examples: `links`, `parent_needs`, `blocks`, `verifies`, `tests`; each link type has `incoming`/`outgoing` labels. `status` is a nullable core field (example enum "open, in progress, done, closed"); `constraints` core field with a `needs.constraint` warning; `needs_warnings` functions; schema violations logged as errors; Sphinx `-W` turns them into build failure. Link option `copy = true` deprecated in 9.1.0, removed in 10.0. Config can live in `ubproject.toml` (TOML 1.1). No `needs_hash`/modification tracking found in the portion read. — [sphinx-needs configuration (9.3.0)](https://sphinx-needs.readthedocs.io/en/latest/configuration.html) [web, first 100k of 257k chars]
- `needs_variants` (conditional field values by tag/filter, e.g. `status: "<<[tag_a]:open, closed>>"`), `needextend`, `needimport` of another project's `needs.json`, `needtable`/`needflow`/`needpie` reports [recalled; the fetched excerpt showed only `needs_variant_data` and `parse_variants`].
- S-CORE: the `docs-as-code` Bazel module bundles Sphinx, MyST, sphinx-needs "and adds checks on top of sphinx-needs to enforce traceability and its metamodel"; cross-repo bidirectional links via intersphinx + external needs (DR-004-Infra); docs-as-code 2.0.0 removed module prefixes for a "mega-build"; requirements carry `reqtype` Functional/Interface/Process. — [technology overview](https://eclipse-score.github.io/score/main/handbook/project_basics/technology_overview.html); [DR-004-Infra](https://eclipse-score.github.io/score/main/design_decisions/DR-004-infra.html); [docs-as-code PR 293](https://github.com/eclipse-score/docs-as-code/pull/293); [tool requirements](https://eclipse-score.github.io/docs-as-code/main/internals/requirements/requirements.html) [web via search snippets]
- S-CORE code links: comment `# req-Id: <requirement>` or `# req-traceability: <requirement>` (repeat per requirement; `// # req-Id:` in C++, `/// # req-Id:` in Rust); tests produce XML with properties; tables show `fully_verifies`, `partially_verifies`, `test_type`, `derivation_technique`, `result` (passed/failed/skipped). No versioning/hash/staleness described; CI gating not described on that page. — [S-CORE traceability tooling](https://eclipse-score.github.io/score/main/contribute/development/traceability_tooling.html) [web]
- S-CORE infrastructure page: authoring conventions "not yet standardized" across repositories and requirement versioning across releases "not yet addressed". — [09 Documentation & Traceability](https://eclipse-score.github.io/infrastructure/main/explanation/09-documentation-infrastructure.html) [web via search snippet]
- useblocks "Pharaoh": MIT AI-assistant framework for sphinx-needs projects, logic in skill/agent markdown, with a `ubc` CLI + ubCode extension offering "MCP integration, live validation, full schema checks". — [Pharaoh README mirror](https://vat.pages.dev/useblocks/pharaoh) [web, third-party mirror; not verified on useblocks' GitHub]

### Inferences
- S-CORE's `fully_verifies` vs `partially_verifies` is a useful distinction spec-graph's test-name convention cannot express.
- Even a large, safety-oriented sphinx-needs deployment has no automatic staleness: change detection is left to Git review. That confirms suspect-link mechanics are the differentiator of the Doorstop family.

### Gaps
- sphinx-needs' remaining 157k chars of configuration reference not read; a hash/"modified" feature may exist there (I recall none).
- S-CORE's source_code_linker internals and any CI gating not read.

## Link types, item statuses, superseded/withdrawn items, stable IDs (cross-tool)

### Takeaway
Docs-as-code tools mostly have one structural link (child→parent "covers/traces to") and add meaning through roles or artifact types; statuses are a small enum used for filtering rather than for workflow enforcement. Withdrawal is handled by an inactive flag (Doorstop), a `rejected` status (OFT), or deletion that leaves dangling links reported as errors/orphans. Stable identity is increasingly split into a random machine ID and a human ID.

### Cited Findings
- Doorstop: one link kind (to parent); flags `active` (withdrawn → excluded from validation; a child linking to an inactive parent is an ERROR), `derived`, `normative`; item `reviewed` stamp is the only status. — [validation.md](https://github.com/doorstop-dev/doorstop/blob/develop/docs/cli/validation.md); [item.md](https://github.com/doorstop-dev/doorstop/blob/develop/docs/reference/item.md)
- StrictDoc: Parent/Child/File with user-defined roles (e.g. `Refines`, `Implementation`, `Test`) and `REVERSE_ROLE`; `STATUS` free field (its own backlog uses `STATUS: Backlog`). — [user guide](https://github.com/strictdoc-project/strictdoc/blob/main/docs/strictdoc_01_user_guide.sdoc)
- OFT: `Covers` (coverage), `Depends` (no coverage effect), `Needs` (required artifact types); statuses `draft, proposed, approved, rejected`; deleted target → "Orphaned" coverage; obsolete coverage advice: "check the history… maybe coverage left for something that has been obsoleted higher up". — [writing_a_specification.md](https://github.com/itsallcode/openfasttrace/blob/main/doc/user_guide/use_cases/writing_a_specification.md); [broken branches](https://github.com/itsallcode/openfasttrace/blob/main/doc/user_guide/use_cases/understanding_and_fixing_broken_requirement_branches.md)
- Requiem: `req delete` with `refuse/orphan/cascade` for children and dry-run (MCP `delete_requirement`); UUID immutable, HRID renumberable. — [req-mcp/README.md](https://github.com/danieleades/requiem/blob/main/req-mcp/README.md)
- FLS: removed paragraph IDs are recorded in the changelog ("Removed paragraphs: :p:`fls_91b7nd6qslsb`…", "Changed paragraph: :p:`fls_sA4Lqc5o6cX3`"), i.e. IDs are retired, never reused. — [src/changelog.rst](https://github.com/rust-lang/fls/blob/main/src/changelog.rst)
- SysML v2 / ReqIF-style typed relations (satisfy, verify, refine, derive, trace) and commercial tools' suspect links (DOORS, Polarion, Jama, codebeamer) [recalled; not checked].

### Inferences
- A useful minimum set for spec-graph: `satisfies` (code→req), `verifies` (test→req, with full/partial), `refines/derives` (req→req), `depends` (no coverage effect, as OFT), plus record links (`about`, `sources`) — and record `status: active|superseded-by:<ID>|withdrawn` so tooling can turn links to withdrawn items into errors, as Doorstop does for inactive parents.

### Gaps
- No tool surveyed has a first-class `conflicts` link; none has a `superseded_by` field (it is done by status text or deletion).

## Impact reporting and build/merge gates

### Takeaway
Gates exist but are opt-in: OFT fails `oft trace` on any outdated/missing coverage; Requiem `req suspect` exits 2; Bikeshed fails a spec build on unknown or unlisted WPT tests; Ferrocene's qualification report "must show full coverage"; sphinx-needs fails under `-W`. Doorstop's suspect links are warnings. Impact presentation is a list of (child, parent) pairs or per-item defect trees, not a ranked "review these files" view.

### Cited Findings
- OFT exits 1 when `trace.hasNoDefects()` is false; defects include outdated coverage, direct or transitive. — [TraceCommand.java](https://github.com/itsallcode/openfasttrace/blob/main/core/src/main/java/org/itsallcode/openfasttrace/core/cli/commands/TraceCommand.java)
- Requiem `req suspect`: exit 2 while suspect links remain; output rows `SYS-001 → USR-001`. — [CLI-SPC-001](https://github.com/danieleades/requiem/blob/main/docs/src/requirements/CLI/SPC/001.md); [fingerprints.md](https://github.com/danieleades/requiem/blob/main/docs/src/maintaining/fingerprints.md)
- Doorstop: suspect/unreviewed are WARNING. — [validation.md](https://github.com/doorstop-dev/doorstop/blob/develop/docs/cli/validation.md)
- Bikeshed `<wpt>`: with `WPT Path Prefix` set, tests under the prefix that aren't listed "will trigger a fatal error"; a listed path that "doesn't exist, or no longer exists, will trigger a fatal error"; `<wpt-rest>` lists unlisted tests and warns. — [Bikeshed docs §13](https://speced.github.io/bikeshed/) [web]
- Ferrocene: the traceability report "must show full coverage: when it is not possible to test a requirement on a target, an exception will be listed"; only executed tests count ("Ignored tests are not considered"); self-test `diff-upstream` checks every annotation names an existing FLS section and is followed by that section's name. — [requirements-traceability.rst](https://github.com/ferrocene/ferrocene/blob/main/ferrocene/doc/qualification-report/src/requirements-traceability.rst)
- StrictDoc's diff is a Git-range document diff (`--generate-diff-git="HEAD^..HEAD"`), not an impact list. — [user guide](https://github.com/strictdoc-project/strictdoc/blob/main/docs/strictdoc_01_user_guide.sdoc)

### Inferences
- The strongest precedent pattern is: hash/revision mismatch → nonzero exit in CI → human or agent must touch each linking item, with a recorded acceptance. Spec-graph already gates generated code this way; extending the same gate to records (with a separate exit code, as Requiem does) is consistent with practice.
- Ferrocene's "only executed tests count" rule is worth borrowing: a requirement covered only by a skipped/ignored test is uncovered.

### Gaps
- No tool found presents impact as "these code ranges/tests need re-review" with ranking; OFT's transitive-defect view is the closest.

## Cost and decay of traceability; what makes it sustainable

### Takeaway
The literature agrees that trace links decay as artifacts evolve and that maintaining them is costly, while maintained links measurably help maintainers. Industrial reports show traceability fails where links live in separate tools and optional fields; it survives where links are next to code, mechanically checked, and their absence is treated as debt. Hard cost numbers are scarce.

### Cited Findings
- Mäder & Egyed, "Do developers benefit from requirements traceability when evolving and maintaining a software system?", EMSE 20(2):413–441, 2015: (as summarised by a later paper) developers with maintained trace links performed maintenance tasks significantly faster and more correctly. — [dblp](https://dblp.uni-trier.de/rec/journals/ese/MaderE15.html); [GI dl](https://dl.gi.de/items/690677a5-bbad-45af-8843-2380ea5ee92f/full) [secondary summary; paper not read]
- Mäder & Gotel, "Towards automated traceability maintenance", JSS 2012: defines traceability decay as links degrading step by step as artifacts evolve; costs "can be high, so the return on investment remains debatable"; proposes rule-based semi-automatic link update. — [via search summary](https://pmc.ncbi.nlm.nih.gov/articles/PMC3587459) [secondary]
- Fucci, Alégroth, Axelsson, "When Traceability Goes Awry: an Industrial Experience Report" (JSS; arXiv 2206.04462, 2022): large telecom; no enforced BR→test links; the issue→commit field populated in ~10% of issue reports; commit templates filled with tool noise; fragmented tools (homebrew + end-of-life commercial + OSS) without integration; traceability "naturally degrades" across teams; only 1 of 4 GQM questions answerable. Lessons: "The explicit lack of traceability needs to be treated as a technical debt item"; be selective (requirement→test links most important); "should not start by considering full-fledged automation". — [arXiv 2206.04462](https://ar5iv.labs.arxiv.org/html/2206.04462)
- Ruiz et al., "Why don't we trace?" (Requirements Engineering, 2023) — on practitioner reasons for not tracing. — [ZHAW PDF](https://digitalcollection.zhaw.ch/bitstream/11475/30590/1/2023_Ruiz-etal_Why-dont-we-trace_RequirementsEngineering.pdf) [found, not read]
- Ji, Berger et al., "Maintaining Feature Traceability with Embedded Annotations" (SPLC 2015): search snippet reports the cost of adding and maintaining in-code annotations "is small compared to the actual development cost". — [PDF](https://gsd.uwaterloo.ca/sites/default/files/ji-2015-annotations.pdf) [snippet only; PDF text not extractable]
- Gotel & Finkelstein (1994) "An analysis of the requirements traceability problem" (pre- vs post-requirements-specification traceability) [recalled].
- Schlathölter, "ReqToCode" (arXiv 2603.13999, March 2026, preprint): requirements become generated, language-native code elements ("Traceables") referenced from implementation and tests, giving "hard, bidirectional links that are validated automatically during the build"; changed requirements move through "a graduated lifecycle… from deprecation warnings to build failures"; illustrated, not evaluated. — [arXiv](https://arxiv.org/abs/2603.13999)
- LLM trace-link recovery (2025–2026 preprints): whole-codebase LLM approach 80.9% average recall but 17.8% precision vs 43.6% for retrieval-based SOTA; multi-agent validation best F2 ≈ 50% (arXiv 2611.09162); best LLM doc-to-code F1 79.4–80.4% on two systems (arXiv 2506.16440); requirements quality and "smells" strongly affect results (arXiv 2606.11834, 2501.04810). — [2611.09162](https://arxiv.org/pdf/2611.09162); [2506.16440](https://arxiv.org/html/2506.16440v1); [2606.11834](https://arxiv.org/pdf/2606.11834); [2501.04810](https://arxiv.org/pdf/2501.04810) [search-result summaries]
- Ferrocene README on its matrix: annotation is manual; "While it says 'written' it is (fortunately) generated semi-automatically"; upstream pulls that delete annotated tests require moving annotations or checking the ID is "still present in 83 tests" — a recurring maintenance chore in the merge procedure. — [traceability-matrix README](https://github.com/ferrocene/ferrocene/blob/main/ferrocene/tools/traceability-matrix/README.md); [upstream-pulls.rst](https://github.com/ferrocene/ferrocene/blob/main/ferrocene/doc/internal-procedures/src/upstream-pulls.rst)

### Inferences
- Recovered links (LLM) are too imprecise to serve as evidence; authored links checked mechanically remain the practice. Agents are better used to *maintain* authored links (move annotations, propose re-review) than to infer them.
- Sustainability factors repeatedly visible: links in the same repo/file as the artifact; IDs that tooling validates on every build; generated matrices; selective scope (requirement→test first).

### Gaps
- No measured person-hour cost of keeping suspect links clear in Doorstop/OFT projects was found.

## DO-178C / ISO 26262 / IEC 61508 practice: traceability, coverage, independence, qualified code generators

### Takeaway
DO-178C requires documented bidirectional traces between system requirements, high-level and low-level requirements, source code and tests, requirements-based testing plus structural coverage that rises with level (MC/DC at A), and verification "with independence" for 30 of 71 Level A objectives. A code generator qualified at DO-330 TQL-1 (e.g. SCADE KCG) lets the model be the verified artefact and reduces (vendor: "saves") code reviews and low-level testing of generated code — the regulated precedent for "generated code is never edited by hand".

### Cited Findings
- Objectives / with independence: Level A 71/30, B 69/18, C 62/5, D 26/2, E 0/0. Independence: "the person verifying the item… may not be the person who authored the item". "DO-178 requires documented bidirectional connections (called traces) between the certification artifacts"; some traces required only for Level A; Level E requires none; "A traceability analysis is then used to ensure that each requirement is fulfilled by the source code". DO-330 holds tool qualification; DO-331 is the model-based supplement. — [Wikipedia: DO-178C](https://en.wikipedia.org/wiki/DO-178C) [secondary]
- Level A requires MC/DC and source-to-object-code traceability (compilers may add code/alter control flow); an Airbus SAE paper reports tool-supported source-to-object analysis accepted for DAL A. — [LDRA blog](https://ldra.com/ldra-blog/do-178c-structural-coverage-analysis/); [SAE 2015-01-2558](https://saemobilus.sae.org/content/2015-01-2558) [secondary/search summaries]. Coverage per level (A: MC/DC, B: decision, C: statement) [recalled].
- SCADE Suite KCG: Certification Kit "provides all the evidence that is needed to qualify SCADE Suite KCG at DO-330/TQL-1, IEC 61508 T3, EN 50716 T3 and ISO 26262 TCL 3"; qualification "ensures that generated code conforms to the model"; a separate compiler verification kit checks compilation; vendor material says the qualified generator saves "code reviews and low-level testing" effort; model coverage via SCADE Test Model Coverage. A 2016 SIGAda paper notes TQL-1 qualification of a code generator is analogous to Level A certification of an embedded component. Vendor material does not state that verification of the application is waived. — [Ansys SCADE DO-178C handbook](https://www.Ansys.com/content/dam/content-creators/creative/source-files/assets-for-mvp/products/embedded/aeronautics-handbook-do-178c-scade-suite.pdf); [Ansys forum post](https://innovationspace.ansys.com/knowledge/forums/topic/efficient-development-of-safe-avionics-software-with-do-178c-objectives-using-scade-suite/); [Taft, HILT 2016](https://sigada.hosting.acm.org/conf/hilt2016/paper-Taft.pdf) [vendor/secondary]
- ISO 26262-6 back-to-back testing of model vs generated code, TCL/TD/TI tool classification, ASIL-dependent independence of confirmation measures; IEC 61508-3 T1/T2/T3 tool classes and traceability tables [recalled; not checked].

### Inferences
- The regulated analogue of spec-graph's lock is "the model is the source; a qualified tool guarantees code conforms; verification moves to the model". Spec-graph's generator (an LLM) cannot be qualified, so its tests + mutation + adversarial review play the role the certification kit plays; the documented independence analogue would be recording who/which context generated vs verified.
- DO-178C independence is documented per objective; spec-graph's "blindness by convention" would need a recorded verifier identity per lock entry to be comparable.

### Gaps
- Primary standard text (paywalled) and FAA/EASA guidance (e.g. CAST papers) not read; Rapita/AdaCore primary pages not reached.

## Ferrocene Language Specification and web-platform-tests: spec paragraph IDs linked to tests

### Takeaway
FLS gives every section, paragraph, list item and first table cell a random ID (`fls_` + 12 alphanumerics) enforced by a Sphinx lint, emits `paragraph-ids.json` with a per-paragraph content checksum, and records new/changed/removed paragraph IDs in a changelog; Ferrocene tests carry `// ferrocene-annotations: fls_…` comments (per file or per directory) and a generated matrix must show full section coverage. WHATWG requires tests for normative changes; Bikeshed `<wpt>` blocks in spec source list test paths per section and fail the build on missing or unlisted tests.

### Cited Findings
- `generate-random-ids.py`: 12 chars from `[A-Za-z0-9]`, printed as `:dp:`fls_{id}``. — [generate-random-ids.py](https://github.com/rust-lang/fls/blob/main/generate-random-ids.py)
- Lint `require_paragraph_ids`: paragraphs in sections and list items "should have id"; first cell of a table row should, later cells should not; sections must have an `fls_` name. — [require_paragraph_ids.py](https://github.com/rust-lang/fls/blob/main/exts/ferrocene_spec_lints/require_paragraph_ids.py)
- `paragraph-ids.json` per paragraph: `id, number, link, checksum` (`paragraph.content_checksum()`); per section `id, number, title, link, paragraphs, informational`. — [paragraph_ids.py](https://github.com/rust-lang/fls/blob/main/exts/ferrocene_spec/paragraph_ids.py)
- Changelog per Rust release reproduces every "Language" release-note item with the FLS change or a justification for no change (sentence patterns, e.g. "Lints are outside the scope of the FLS"); lists "New paragraphs", "Changed paragraph", "Removed paragraphs" by ID. — [changelog.rst](https://github.com/rust-lang/fls/blob/main/src/changelog.rst); [dev-guide.rst](https://github.com/rust-lang/fls/blob/main/src/dev-guide.rst)
- Contribution kinds include "Flags": tell the team about upstream changes, leaving the edit to them. — [CONTRIBUTING.rst](https://github.com/rust-lang/fls/blob/main/CONTRIBUTING.rst)
- Ferrocene matrix: "We need to find at least one test for each section of the specification"; annotation comment at end of test file `// ferrocene-annotations: fls_3xvm61x0t251` + section name line; bulk `ferrocene-annotations` files annotate a whole directory; patched compiletest emits `tests-ui.json` `{bulk_annotations_file_name, tests:[{file, annotations:[{id, file}]}]}`; the tool renders HTML. UM CLI IDs like `um_rustc_cap_lints`. — [traceability-matrix README](https://github.com/ferrocene/ferrocene/blob/main/ferrocene/tools/traceability-matrix/README.md)
- No checksum use was found in the traceability-matrix tool source (grep), i.e. a changed paragraph does not by itself flag annotated tests. — [traceability-matrix/src](https://github.com/ferrocene/ferrocene/tree/main/ferrocene/tools/traceability-matrix/src)
- WHATWG: "normative changes to a WHATWG standard requires tests, usually submitted to web-platform-tests"; Changes section: a normative change "should have corresponding test changes". — [WHATWG working mode](https://whatwg.org/working-mode) [web]
- WPT CSS metadata: "Each test requires at least one link to specifications" via `<link rel="help" href="…#anchor">` using ToC anchors, primary section first; `<meta name="assert">` optional but highly recommended. — [css-metadata](https://web-platform-tests.org/writing-tests/css-metadata.html) [web]
- HTML WPT directories are named after multipage spec URLs (e.g. `webappapis/atob/`). — [WPT html README mirror](https://chromium.googlesource.com/external/w3c/web-platform-tests/+/refs/heads/executorwebdriver/html/README.md) [search snippet]
- Bikeshed `<wpt>` (spec→test direction): line-per-test path, `WPT Path Prefix`, `pathprefix`, `hidden`, `title`, `skip-existence-check`; fatal error for listed tests that don't exist and (with a prefix) for unlisted tests; `bikeshed update --wpt`. — [Bikeshed docs §13](https://speced.github.io/bikeshed/) [web]

### Inferences
- FLS already computes the per-paragraph checksum spec-graph would need for "upstream records pinning lines by hash"; the published `paragraph-ids.json` is a machine-readable ID+checksum index an external project could pin against.
- Neither FLS/Ferrocene nor WPT flags tests when a paragraph changes; review is triggered by human changelog discipline (FLS) or by the normative-change-requires-test rule (WHATWG). Bikeshed's "unlisted test under prefix is fatal" is a closed-world check like spec-graph's.

### Gaps
- wpt.fyi spec-coverage features and whether WHATWG specs (vs CSS) use `<wpt>` blocks today not verified.

## LLM-agent features in these tools (as of 2026)

### Takeaway
Only Requiem ships an MCP server (read graph, list suspect links, mark reviewed, edit). useblocks' Pharaoh adds agent skills for sphinx-needs. StrictDoc has an "AI Assistant" backlog item and Markdown front-matter coexistence with agent skill files. Doorstop, OFT, FLS: none found.

### Cited Findings
- Requiem `req-mcp` tools list and agent-config snippets. — [req-mcp/README.md](https://github.com/danieleades/requiem/blob/main/req-mcp/README.md)
- StrictDoc SDOC-RMC-30 "AI Assistant" `STATUS: Backlog`; agent-skill front-matter example in Markdown docs. — [Backlog.sdoc](https://github.com/strictdoc-project/strictdoc/blob/main/docs/strictdoc_28_Backlog.sdoc); [user guide](https://github.com/strictdoc-project/strictdoc/blob/main/docs/strictdoc_01_user_guide.sdoc)
- Pharaoh (useblocks) skills + `ubc`/ubCode MCP integration. — [mirror](https://vat.pages.dev/useblocks/pharaoh) [web, unverified]
- Machine-readable exports usable by agents: sphinx-needs `needs.json`, StrictDoc JSON/ReqIF, OFT aspec XML, FLS `paragraph-ids.json`, Ferrocene `tests-ui.json`. — sources above.

### Inferences
- Requiem's MCP `review_requirement` lets an agent clear a suspect link — the same rubber-stamp risk as `doorstop clear all`, now automatable. Spec-graph should require a reason and reviewer identity on any clear.

### Gaps
- Doorstop issues/discussions on AI not checked; no generated-code linkage feature found in any tool beyond StrictDoc's experimental code HASH.
