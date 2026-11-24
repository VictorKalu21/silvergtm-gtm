# Learnings and improvements

Findings move in one direction:
**Observations** (seen once: dated, with context) → **Confirmed** (seen in a second independent job, proven by a definite API result, or the user says promote) → **Promoted** into `SKILL.md` or a reference file, then logged at the bottom.

Never change the playbook because of one observation, since one table's quirk can be specific to a workspace, plan or setup.

**At the start of a session:** read this whole file.
**At the end of a session that used this skill:** ask "did I hit anything SKILL.md or the references don't cover?" If so, add it under Observations before finishing. Ideas for improving the skill itself go under **Improvement backlog**.

No client IDs, keys or row data here. Describe a finding in general terms (e.g. "a UK master table"), not with workspace or account IDs.

---

## Observations (seen once, not rules yet)

- (empty; everything was promoted on 2026-11-24 at the user's request)

## Confirmed (awaiting promotion)

- (none)

## Improvement backlog (ideas for the skill itself)

- **Cross-workspace blueprint import:** remap `authAccountId` (use-ai, HubSpot) and lookup table/field IDs automatically by matching names in the target workspace. *Blocked: needs a second real workspace to test.*
- **Blueprint library:** store reusable, non-client pipeline blueprints (e.g. "signal sources → master contact table → HubSpot") in `blueprints/` as sellable, redeployable assets, with client prompts stripped first. *Blocked: needs a real pipeline to turn into a blueprint.*
- **Create views from a blueprint:** import currently recreates columns only, and views are just diffed. The view-create endpoint hasn't been captured (do it once in the UI and read the network requests).
- **Blueprints from disk:** a small helper that reads a saved blueprint file and loads it into the page, so large blueprints don't have to be pasted into the evaluate call.

## Promoted (history)

- 2026-11-24, **v2.1.0** (user said "promote"). Built and tested in the sandbox:
  - `importBlueprint(..., {dryRun:true})`: a plan with no writes (column count unchanged before and after).
  - `preSendCheck` takes several columns, shows example rows by a label column, and has an `ignore` list. Check **category** columns only: a unique column such as a name flags every new row.
  - `diff` also compares views (filters, sorts, hidden columns) as `views` / `viewsIdentical`.
  - Hiding or showing a column: the same view endpoint with body `{isVisible:false|true}`.

  Promoted from Observations (user's say-so):
  - Route-row master dedupe keeps the oldest row's payload.
  - Workspace-access 403 while `/me` returns 200.
  - Share-as-template exposes rows.
  - `beforeFieldId:null` returns 400.
  - `/v3/workspaces` (list all) is admin-only.
  - `addScriptTag` works on app.clay.com.
  - Route-row `listData` accepts an object literal.
- 2026-11-24, **v2.0.0**: tested live in a sandbox workspace:
  - Create table (`POST /v3/tables`): a new workbook if none is given, and Auto-run defaults to ON.
  - Add and delete rows (`/records`).
  - Text columns.
  - A gate that isn't met shows `ERROR_RUN_CONDITION_NOT_MET`.
  - Deleting master rows leaves sender rows intact.
  - View order is stored as fractional-index strings.
  - New toolkit `scripts/clay-lib.js` (blueprints, diff, preSendCheck, pipelineMap, monitor) proven end to end, including catching a re-created missing-gate mistake.
  - Blueprints replace Share-as-template as the preferred copy method.

  Build speed: a 4-table pipeline was built, copied, diffed and checked in minutes. On real jobs the time goes into the 10–30 row tests and the user's review, which should stay deliberately slow.
- 2026-11-24, **v1.0.0**: everything in `references/` and the SKILL.md rules, drawn from a client's UK and US Tier 1 contact-signal builds and a GCC TAM build (2026-10 to 2026-11).
