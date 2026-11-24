# Column types: settings that work

The package IDs below are Clay-global. `authAccountId` values are per workspace: copy them from an existing column in that workspace (GET the table) and never hard-code another client's.

## Contents
- Formula
- Merge / coalesce (waterfall)
- normalize-url
- use-ai (prompt column)
- Lookup multiple rows in other table
- Route-row (Send table data)
- HubSpot (lookup / update)

## Formula
```js
{type:'formula', typeSettings:{dataTypeSettings:{type:'text'}, formulaType:'text', formulaText:'{{f_a}}?.records?.[0]?.["Company Name"]'}}
```
- `dataTypeSettings.type` must be `'text'`, even when the formula returns an object. `'json'` and `'object'` are rejected.
- A formula that returns an object displays as `[object Object]`. A use-ai prompt reading `{{thatFormula}}?.["key"]` gets **empty**, and the prompt silently falls back to other inputs. Read keys straight from the **action** column instead, because action outputs come through as real objects.
- Returning a whole lookup record fails with `SIZE_LIMIT_EXCEED`. Return only the keys you need.
- A fixed value is just a string literal: `"Buying Committee"`.
- To list signals: `[{{f_a}},{{f_b}}]?.filter(Boolean)?.join(";")`.

## Merge / coalesce (UI "Merge columns")
```js
{type:'formula', typeSettings:{dataTypeSettings:{type:'text'}, formulaType:'waterfall', formulaWaterfall:[{formula:'{{f_lookupId}}'},{formula:'{{f_create}}?.id'}]}}
```
Typical use: a complete CRM ID made from the lookup ID, falling back to the created ID.

## normalize-url
Copy actionKey, packageId and bindings from an existing column, then add a formula column for the output: `{{f_action}}?.normalizedUrl`.

LinkedIn country subdomains break exact-URL matching, because `uk.linkedin.com/in/x` ≠ `www.linkedin.com/in/x`. Normalize them in the input binding:
`{{url}}?.replace(/^https?:\/\/[a-z]{2,3}\.linkedin\.com/i,"https://www.linkedin.com")`.
Histogram the URL hosts in each source table before building any URL-keyed lookup.

## use-ai (prompt column)
- Copy `actionPackageId`, `authAccountId` (prefer the client's own key, which costs no Clay credits), `customRateLimitRules` and `inputsBinding` from a working use-ai column, then swap the prompt.
- **`optionalPathsInInputs.prompt` must list every token path the prompt reads**, nested ones included:
  - `{{X}}` → `[X]`
  - `{{X}}?.["Company Name"]` → `[X,"Company Name"]`
  - `{{lk}}?.records?.[0]?.["HubSpot Id"]` → `[lk,"records",0,"HubSpot Id"]` (add `[lk]` and `[lk,"records"]` too)

  If any path is missing, a single blank input fails the whole row with `ERROR_BLANK_TOKEN`.
- Wrap values with `Clay.formatForAIPrompt(...)` like the existing prompts do.
- The full output is at `bulk-fetch-records` with `includeExternalContentFieldIds:[fid]`, under `cells[fid].externalContent.fullValue`.
- Answer schema: return an empty string when nothing is found, never a "Not found" placeholder. When porting a schema, carry the bounds, the `required` list and null-on-missing.

## Lookup multiple rows in other table
Package `4299091f-3cd3-4d68-b198-0143575f471d`, actionKey `lookup-multiple-rows-in-other-table`.
```js
inputsBinding:[
 {name:'tableId', formulaText:'"t_target"'},
 {name:'fields|targetColumn', formulaText:'"f_targetCol"'},
 {name:'fields|filterOperator', formulaText:'"EQUAL"'},
 {name:'fields|rowValue', formulaText:'{{f_key}}'}],
referencedTableId:'t_target'
```
- The output is `{{lk}}?.records` (an array of objects keyed by the target table's **column names**).
- `records[0]` is fine when the key is unique. When the target holds several companies on one domain, `[0]` can pick the wrong entity: match on the name first if correctness matters, and only when the user wants that complexity.
- Lookups read a snapshot. Re-run them after the target table changes.

## Route-row (Send table data)
Package `b1ab3d5d-b0db-4b30-9251-3f32d8b103c1`, actionKey `route-row`. List mode sends one target row per element:
```js
{dataTypeSettings:{type:'json'}, actionKey:'route-row', actionVersion:1, actionPackageId:'b1ab3d5d-…',
 inputsBinding:[{name:'tableId',formulaText:'"t_master"'},{name:'rowData',formulaMap:{}},{name:'columnOrder',formulaText:'[]'},
  {name:'type',formulaText:'"list"'},{name:'listData',formulaText:'{{f_cdn}}?.contacts'}],
 referencedTableId:'t_master',
 conditionalRunFormulaText:'{{f_qual}} == "Qualified Job Title"'}   // ← THE GATE. Copy it from the reference.
```
- `listData` can be an inline object literal: `[{"fullName":{{f_name}},"jobQualification":{{f_q}}}]` (tested).
- A gate that isn't met shows on the sender as status `ERROR_RUN_CONDITION_NOT_MET`, and nothing is sent (tested).
- Text columns on a new table: `POST …/fields` with body `{name, type:'text', activeViewId, typeSettings:{dataTypeSettings:{type:'text'}}}`.
- Creating the column registers a source on the target automatically. The target's source column exposes the payload, so a master formula reads `{{f_source}}?.jobQualification`.
- Dedupe happens on the target (e.g. on the Person LinkedIn URL), and the **oldest row wins**. A person sent from two tables keeps the *first* table's payload, so a qualification or label from table A can stick to a person who also came via table B (which should have had no label).
- **Route-row appends and never updates.** After changing the prompt or gate, clean up the target before re-sending, or old and new rows stack up.
- Deleting target rows: check the source settings (`destroySourceRecordOnTableRecordDelete`). Test on a few rows that the *sending* tables' rows survive.
- **Gate check before any full send:** for each sending table, compare its gate (and any `listData` filter) with the reference pipeline's. Then test-send 10–30 rows and compare the target's key-column distribution with the reference master.

## HubSpot
- `hubspot-lookup-object` with several `fieldsToFilterBy` **ANDs** them. Match on domain alone, or chain separate lookups (lookup 2 runs only if lookup 1 is empty) and coalesce the results.
- Coalesce the matched ID (`lookup.results[0].id || create.id`) and point **every** write (update, note, association) at the coalesced ID, never at `create.id`.
- `hubspot-update-object`: `objectTypeId:"0-1"` for contacts, `objectId:{{Contact Id}}`, map only the fields you need (`fields|<property>`), `removeBlankValues:true`. It's often set to `runAsButton`.
- HubSpot CRM lookups cost 0 credits. **Any write to HubSpot is a client-system change:** test on about 5 named contacts, let the user check them in HubSpot, then scale on their go.
