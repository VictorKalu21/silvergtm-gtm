---
name: clay-pipeline-ops
description: Build, copy, port, audit, repair and run Clay TABLE pipelines by driving Clay's internal web API from a logged-in Playwright browser. It can create tables and rows from scratch; create, edit and delete formula, merge, use-ai, lookup, Send table data (route-row) and HubSpot columns; export a table as a portable blueprint and rebuild it anywhere; diff two tables (including run conditions); run a pre-send check against a reference master; draw a pipeline map; and monitor runs. Use this WHENEVER the work is inside a Clay table or workbook — "add a column in Clay", "build a table", "port the US table to UK", "copy this table", "send rows to the master table", "build a lookup", "run it on 10 rows", "why is this Clay column blank", "check the counts", "compare these tables", "push signals to HubSpot from Clay", "mirror the template" — even if the user never says "API" or "skill". Prefer it over the Clay CLI for table work (the CLI cannot create tables or columns); use the CLI only for Clay Workflows.
metadata:
  version: 2.1.0
---

# Clay pipeline ops (browser internal API)

**Read `LEARNINGS.md` in this folder first.** It holds recent observations that aren't in this playbook yet.

Clay's web app talks to `https://api.clay.com/v3/...`. When the user is logged in to app.clay.com in the Playwright browser, calls made from that page use their session. That means you can read a whole table's design in one call, and you can **create tables, columns and rows** yourself. That's faster than clicking, and the CLI can do neither.

- **Mechanics:** `references/api-recipes.md` (endpoints) and `references/column-types.md` (settings per column type).
- **Judgment:** `references/gotchas.md`, the mistakes from real builds. Skim it before any port or full run.
- **Tooling:** `scripts/clay-lib.js`, loaded into the page as `window.clay`.

## Load the library (once per page, again after any navigation)

```js
// browser_run_code_unsafe
async (page) => { await page.addScriptTag({ path: '<this skill's base directory>/scripts/clay-lib.js' }); }
// then browser_evaluate
async () => JSON.stringify(await clay.diff('t_reference', 't_copy'))
```

| Function | What it does | Writes? |
|---|---|---|
| `table(t)` / `cols(t)` / `fid(t, name)` | Table design / a compact column list / name → field ID (throws on 0 or >1 matches) | no |
| `allIds(t)` / `fetchRecords(t, ids, extFids)` / `dist(recs, fids)` | All row IDs (from the biggest view) / rows / value breakdown | no |
| `exportBlueprint(t)` | Portable JSON of the table design: columns in view order, with field IDs replaced by `{{@@Column Name@@}}` and the single source column as `@@SOURCE@@` | no |
| `diff(a, b, {remap})` | Compares two tables or blueprints by column name: missing or extra columns, type, formula, prompt, inputs, **RUN CONDITION**, order; plus `views` (filters, sorts, hidden columns) | no |
| `preSendCheck(refT, cols, tgtT, {label, examples, ignore})` | Compares the breakdown of one or more **category** columns (not names or URLs) between target and reference. Returns **BLOCK** with example rows by `label` if the target has values the reference never has | no |
| `pipelineMap(ws, wb)` | Which tables send to or look up which, with each gate (`sends (no gate)` stands out), plus Mermaid | no |
| `monitor(t, [cols])` | Run-status counts per action column | no |
| `createTable({workspaceId, workbookId?, name})` | New table (a new workbook if no ID given). **Auto-run is switched off** | yes |
| `importBlueprint(t, bp, {remap, skip, dryRun})` | Creates the blueprint's columns in dependency order, then puts them in blueprint order in every view. **Run with `dryRun:true` first** and show the plan (what it would create, unresolved references, IDs still to remap) | yes (no, with dryRun) |
| `run(t, fids, ids, force)` | Runs action columns in chunks of 1,000 | yes |
| `reorder(t, names)` | Puts the columns in that order in every view | yes |

Save a blueprint to disk with `browser_evaluate`'s `filename` parameter. Keep client blueprints in that client's run folder, never in this skill folder. To rebuild from a saved blueprint, read the file and embed the JSON in the evaluate call.

## Before touching anything

1. Navigate to the table and check `GET /v3/me`. A 403 "no access to this workspace" while `/me` returns 200 means workspace access was removed: **stop and tell the user**.
2. Read the IDs from the URL: `/workspaces/<ws>/workbooks/<wb>/tables/<t_…>/views/<gv_…>`.
3. Map large responses down inside the evaluate call. Full table JSON overflows the tool output.

## The operating loop

1. **Read the reference.** When mirroring a table, read it *and every table that sends into it* (`pipelineMap` shows them all at once). Run conditions live on the *sending* table's route-row column.
2. **Plan and announce.** Before any write (table, column, row, run, move or rename), tell the user exactly what changes. Proceed when they've said go for this step. A sandbox workspace that the user has okayed for testing counts as a go.
3. **Write.** Use the library or the recipes. Formulas use field IDs (`{{f_…}}`), never names.
4. **Verify.** Re-read the result: some endpoints return 200 and do nothing. **After any port, `diff(reference, copy, {remap})` must come back with no unexplained differences, and every remaining difference must be reported.**
5. **Test on real rows.** Pick 10–30 rows that have the inputs (by filter, never "first N"), run, and show results by name. **Then run `preSendCheck(referenceMaster, keyColumn, newMaster)`. A BLOCK stops the job until it's explained.**
6. **Scale only on the user's go.** Run in chunks of 1,000, use `monitor` until done, then reconcile counts against the sources.

## Rules that exist because they were broken

- **Copying a pipeline means copying its gates.** An ungated Send table data column pushed 639 unqualified contacts into a client master. `diff` + `preSendCheck` are the mechanical guard, so don't skip them.
- **Faithful ports list every change.** The `diff` output *is* the change log. Present it before testing.
- **Keep it simple when the user says so.** Reference a lookup straight from the prompt (`{{lookup}}?.records?.[0]?.["Company Name"]`). Add no helper columns. Deliver exactly the columns asked for.
- **Don't fill gaps left blank on purpose.** Ask why the column is blank and who filters on it downstream.
- **Mirror column placement in every view** (use `reorder`).
- **Spending credits or writing to a CRM needs an explicit go**, every time. Own-key `use-ai` costs tokens, not Clay credits. Check `authAccountId` before quoting a cost.
- **Find the root cause before fixing.** Follow a blank cell back up its chain with a query, and report once, neutrally.
- **Build new structure in a sandbox first** where possible: create the table, test, diff, then rebuild in the client workspace from the blueprint.

## Common jobs

| Job | How |
|---|---|
| Copy a table or pipeline (preferred) | `exportBlueprint` → `createTable` → `importBlueprint` with `dryRun` (show the plan) → `importBlueprint` for real (sender first, with `remap` {old master → new master}; then the master, so `@@SOURCE@@` resolves) → `diff` |
| Copy via the UI instead | api-recipes §Share as template |
| Audit a workbook | `pipelineMap`, then `diff` against its reference |
| Add a formula, merge, use-ai, lookup, send or HubSpot column | column-types |
| Add or delete rows | api-recipes §Rows |
| Run, re-run, check progress | `run`, `monitor` |
| An endpoint that isn't documented here | Do the action once in the UI, then read `browser_network_requests` |

## Reporting back

After every change, show counts, a breakdown of the key column and named example rows. End multi-step work with a **"what's left"** list of at most 3 items, adding a "+N more" line if needed.

## Closing the session: record what you learned

Before finishing, ask: *did I hit an endpoint, behaviour, error or user correction that this playbook doesn't cover?* If so, add it to `LEARNINGS.md` → Observations with the date and one line of context. Leave out client IDs and data. Ideas for the skill go in its Improvement backlog. Promote into this file only after a second independent confirmation, a definite API result, or the user's say-so, and log the promotion.
