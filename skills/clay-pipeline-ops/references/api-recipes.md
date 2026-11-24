# Clay internal API recipes

All calls run inside `browser_evaluate` on an app.clay.com page:
`fetch('https://api.clay.com/v3/...', {method, credentials:'include', headers:{'content-type':'application/json'}, body: JSON.stringify(...)})`.
Responses are sometimes wrapped (`x.table || x`). Map big responses down before returning them, because the tool output caps at about 25k tokens.

Most of this is wrapped by `scripts/clay-lib.js` (`window.clay`). Use the raw recipes for anything the library doesn't cover.

## Contents
- Session
- Read
- Tables (create / rename / move)
- Rows (add / delete)
- Columns
- Run
- Views (order)
- Copy a table (Share as template, UI)
- Discovering new endpoints

## Tables (create)
- `POST /v3/tables` with body `{workspaceId, name, type:'spreadsheet', workbookId?}` returns `{table:{id, workbookId, firstViewId, fields:[Created At, Updated At], views…}}`.
  - Without `workbookId` it **creates a new workbook**. Pass one to add the table to an existing workbook.
  - **Auto-run defaults to ON.** Switch it off immediately: `PATCH /v3/tables/<t>` with body `{tableSettings:{AUTO_RUN_ON:false}}`.
  - A new table comes with 6 preset views (Default, All rows, Support, Fully enriched, Non-enrichment, Errored).
- List a workspace's workbooks with `GET /v3/workspaces/<ws>/workbooks`, and its tables with `GET /v3/workspaces/<ws>/tables` (each result has `workbookId`).

## Rows
- **Add:** `POST /v3/tables/<t>/records` with body `{records:[{cells:{<fid>:value,…}}]}` returns the created records with IDs. If Auto-run is on, adding rows triggers runs, so switch it off first.
- **Delete:** `DELETE /v3/tables/<t>/records` with body `{recordIds:[…]}` returns 200 `{}`. Deleting rows on a route-row **target** (the master) leaves the sending table's rows and their Send status untouched (tested).

## Session
- `GET /v3/me` returns 200 with the user. Use it to check that you're logged in.
- `GET /v3/workspaces/<ws>` returns 403 when you've lost workspace access (as opposed to being logged out). `GET /v3/workspaces` (list) is admin-only, so don't rely on it.

## Read
- `GET /v3/tables/<t>` returns `fields[]` (id, name, type, typeSettings), `views[]` (id, name, filter), `tableSettings` (`AUTO_RUN_ON`) and the source field's `typeSettings.sourceIds`.
- `GET /v3/tables/<t>/count`
- `GET /v3/workspaces/<ws>/workbooks/<wb>/tables` lists the tables in a workbook. (`/v3/workbooks/<id>` returns NoMatchingURL.)
- `GET /v3/tables/<t>/views/<gv>/records/ids` returns `{results:[recordIds]}`. **Use the view with the most IDs.** `firstViewId` is often a filtered view and under-counts. "All rows" is usually safe; confirm by comparing the counts.
- `POST /v3/tables/<t>/bulk-fetch-records` with body `{recordIds:[…≤500], includeExternalContentFieldIds:[fids]}`.
  - Basic and formula values are at `cells[fid].value`.
  - Action cells give a status string as `value`. Run status is at `cells[fid].metadata.status` (`SUCCESS`, …).
  - The full AI or action output is at `cells[fid].externalContent.fullValue`, but only when that fid is in `includeExternalContentFieldIds`.
- `GET /v3/sources/<s_…>` returns the routing source's name and `state.numSourceRecords`. That tells you how many rows each sending table pushed.

## Columns
- **Create:** `POST /v3/tables/<t>/fields` with body `{name, type, activeViewId:'<real gv_>', typeSettings}`. `activeViewId:null` is rejected with 400 "value does not match any of the allowed types".
  - Formula: `type:'formula'`, `typeSettings:{dataTypeSettings:{type:'text'}, formulaType:'text', formulaText:'…'}`
  - Action: `type:'action'`, `typeSettings:{dataTypeSettings:{type:'json'}, actionKey, actionVersion:1, actionPackageId, inputsBinding:[…], authAccountId?, …}`. Copy these from an existing column of the same kind via GET.
  - New action columns don't run automatically. Formula columns compute on every row straight away, at no cost.
- **Edit:** `PATCH /v3/tables/<t>/fields/<f>` with body `{typeSettings:{…the FULL typeSettings…}}` (and/or `{name}`). Send the whole object: GET it, modify it, PATCH it back.
- **Delete:** `DELETE /v3/tables/<t>/fields/<f>` returns 200 `{}`. Only delete columns you created this job, unless the user explicitly asks for others.
- Before editing or deleting a field, search every field's `JSON.stringify(typeSettings)` for its ID, so you know what depends on it.
- Don't mutate extracted fields (`isExtractedField:true`). Add a new column instead.

## Run
- `PATCH /v3/tables/<t>/run` with body `{runRecords:{recordIds:[…≤1000]}, fieldIds:[actionFid], forceRun:false}` returns `{"runMode":"INDIVIDUAL"}`.
  - `forceRun:true` re-runs cells that already ran. Use it after changing a prompt or binding.
  - Loop over chunks of 1,000 for bulk runs, then poll by bulk-fetching statuses.
- A route-row run creates rows in the target table, and the target's own lookups then need running there too. Lookups are **stale until re-run**: rerun them after the looked-up table changes.
- If `tableSettings.AUTO_RUN_ON` is false, nothing runs until you trigger it.

## Views (column order)
- Each view holds its own order in `view.fields[fid].order` as **fractional-index strings** (`"t" < "w" < "x" < "yz"`). Sort them as strings, not numbers.
- **Hide or show a column in a view:** the same endpoint as below, with body `{isVisible:false|true}` (tested).
- `PATCH /v3/workspaces/<ws>/tables/<t>/views/<gv>/fields/<f>` with body `{beforeFieldId:'<f it should sit before>'}`.
  - The `/workspaces/<ws>/` prefix is required. Without it you get 200 and nothing happens.
  - Repeat the call for every view.
  - You can't use it to move a field to the very end (`beforeFieldId:null` returns 400). New fields are appended there anyway.
- Always re-read the view to verify the order.

## Tables (rename / move)
- Rename: `PATCH /v3/tables/<t>` with body `{name}`.
- Move to another workbook: `PATCH /v3/tables/<t>` with body `{workbookId:'wb_…'}`. Rows, sources and settings survive the move. Verify afterwards: rows, `AUTO_RUN_ON`, sourceIds.

## Copy a table (Share as template, UI only)
The **blueprint route** (`exportBlueprint` → `createTable` → `importBlueprint` → `diff`) is now preferred. It exposes no sharing link and comes with a diff. Use Share as template only if the user asks for it.
1. Open the table menu (`data-testid="topbar-table-menu-button"`) → Edit table settings → switch **Share as template** on at the bottom → Save. This gives a `https://app.clay.com/shared-table/share_…` link.
   - Warning: the template preview shows real rows to anyone with the link. Say so, then do what the user decides about leaving sharing on.
2. Open the link → "Create table using template" → pick the workspace → Create table.
3. The result has every column and mapping, 0 rows, a source column with `sourceIds: []`, and lands in Home.
4. Turn **Auto-run off** on the copy (UI toggle plus confirm dialog), then rename and move it via the API.
5. Repoint everything table-specific: lookup `tableId`/`targetColumn`/`referencedTableId`, and route-row targets. Creating a route-row column that points at the copy registers a new source on it automatically.

## Discovering new endpoints
Do the action once by hand in the UI, then read `browser_network_requests` (and `browser_network_request` for the body). This is how the view-reorder endpoint was found.
