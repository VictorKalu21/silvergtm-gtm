# Clay gotchas and process mistakes (real, from client builds)

Each item cost real time once. The process mistakes matter more than the mechanics.

## Process mistakes (do the opposite)
1. **Ported a pipeline without its gates.** The UK master was copied from the US template and Send table data columns were added to the source tables, all ungated. The US master was 100% qualified job titles; the UK one received 639 unqualified or "Needs Review" rows. Fix pattern: read the reference *sending* tables' route-row `conditionalRunFormulaText`, and compare key-column distributions after the test send.
2. **Blamed the model before finding the cause.** 1,168 blank revenues were called a "model browse failure". Most had no source page plus missing upstream domains. Follow the blank up its chain with a query first.
3. **Trusted a false zero.** `WHERE col = ''` returned 0 because blanks are NULL. Always run the complementary query before concluding anything from an absence.
4. **Removed a gate without eyeballing what it dropped.** "Low confidence" meant the scrape failed, not that the result was usable. Sample the dropped bucket first.
5. **Mislabelled the cost.** An own-key AI scrape was called a "paid data licence". Check `actionKey`/`authAccountId` before quoting a cost.
6. **Silent changes in "faithful" ports:** a relocated date input, a dropped schema `confidence` 0–1 bound and `required` list, and curly apostrophes turned into `???` by PowerShell ASCII output. Diff the live result against the source field by field, and list every change.
7. **Scaled before a write-back and validation existed.** The write-back and an accuracy check come before any scale run.
8. **Called a company match wrong from its name, HQ or LinkedIn alone.** The domain was right: the "other" company was in the site footer (a group entity). Verify on the domain's own site, and never auto-drop.
9. **Filled a gap that was blank on purpose.** Ask why it's blank and who filters on it.
10. **Overbuilt when asked to "keep it simple".** Helper columns and inline matching logic were rejected. The lookup supplies the values and the prompt reads them directly.

## Mechanics
- **Route-row dedupe on the master keeps the oldest row's payload.** A person sent from two source tables keeps the first table's values, so a label meant for table A (e.g. "Not Qualified") can stick to people who also came from table B, where they should be unlabelled. Gate or blank such labels.
- **Share-as-template preview exposes real rows** to anyone with the link. Prefer blueprints.
- **`GET /v3/workspaces` (list all) is admin-only (403).** List per workspace instead: `/v3/workspaces/<ws>/workbooks` and `/v3/workspaces/<ws>/tables`.
- **`preSendCheck` on a unique column** (names, URLs) flags every new row. Check category columns only (qualification, signal, status).
- Formula columns that return objects read as empty to use-ai prompts. Read from the action column instead (column-types §Formula).
- Missing `optionalPathsInInputs` causes `ERROR_BLANK_TOKEN` on any blank input.
- Several companies on one domain in a lookup target: `records[0]` can pick the wrong entity, though a shared CRM ID may still be right.
- Counting over a filtered `firstViewId` under-counts. Use the view with the most IDs.
- A view-order PATCH without the `/workspaces/<ws>/` prefix returns 200 and has no effect. A PATCH to the view's `fields` map does the same.
- `rows list` (CLI) is in creation order, not the UI's sort. Find rows by filter, never by "first N".
- The UI's "Merge columns" is stored as `formulaType:'waterfall'`.
- When Auto-run is off, new action columns sit idle until you call PATCH /run.
- Losing workspace access mid-job shows up as 403 on the workspace and its tables, while `/v3/me` still returns 200. Stop and tell the user.

## Clay CLI (only for Workflows; read-only for tables)
- Run it as `wsl /home/<user>/.local/bin/clay <args>` from **PowerShell** (Git Bash mangles the path). Pass JSON inputs as a **file** under `/mnt/c/...`, because wsl strips inline quotes.
- `tables query-live`: blanks are `NULL` (except columns whose formula ends in `|| ""`). It can't select action columns. It has no IN, BETWEEN or HAVING. Limits: ≤20 columns, ≤5 WHERE clauses, ≤1,500 characters.
- `tables rows get` returns full action JSON under `cells.<col>.fields`; `rows list` flattens it.
- `workflows actions test <pkg> <actionKey> --inputs <file>` tests a single action out of band. It's heavily rate-limited: exit code 4 means rate-limited, not zero results.
- PowerShell `Out-File -Encoding utf8` adds a BOM. Strip it before `JSON.parse`.
