# clay-pipeline-ops

Build, copy, check, fix and run **Clay tables** by having Claude call Clay's own web API through a logged-in browser. That's the same API the Clay app uses when you click around.

Claude can **create tables, columns and rows from scratch** and read any table's full design in one call. It can also save a table as a reusable **blueprint**, rebuild it anywhere, and automatically catch differences between a copy and its original, including missing run conditions. All of that is faster than clicking, and the official Clay CLI can't create tables or columns at all.

---

## When to use it

Use it for any work inside a Clay table or workbook:

- "Build a table for X" / "Add a formula / merge / AI prompt / lookup column"
- "Copy the US pipeline and build the UK version"
- "Send these rows to the master table"
- "Compare these two tables" / "Is the UK copy the same as the US one?"
- "Run it on 10 rows", then "run the rest"
- "Why is this column blank?" / "Do the counts add up?"
- "Push the signal to HubSpot from Clay"

**Not for:** Clay **Workflows**, which use the Clay CLI, or finding people and companies in Clay's database, which uses the Clay MCP tools.

---

## What you need

1. **The Playwright browser, logged in to app.clay.com** with the account that has access to the workspace.
2. **The workspace or table URL**, e.g. `https://app.clay.com/workspaces/<ws>/workbooks/<wb>/tables/<t_…>`.

That's all. There are no API keys, no installs and no CLI.

If Claude reports **403 "no access to this workspace"** while you're still logged in, your access to that workspace has been removed. Claude stops there.

---

## The toolkit (`scripts/clay-lib.js`)

Claude loads it into the Clay page once and then calls these:

| Tool | What it does for you |
|---|---|
| **Blueprint export** | Saves a table's full design (columns, formulas, prompts, lookups, run conditions, column order) as a portable file |
| **Blueprint import** | Rebuilds that design in any new or empty table, in the right order, in every view. A **dry run** shows the plan first without writing anything |
| **Diff** | Lists every difference between two tables, or a table and its blueprint: columns, formulas, prompts, inputs, missing **run conditions** (flagged loudly), order, and view filters, sorts and hidden columns |
| **Pre-send check** | After a test send, compares the new master with the reference master on one or more category columns. Returns **BLOCK** if values appear that the reference never has (e.g. "Not Qualified"), naming the exact people |
| **Pipeline map** | Shows which tables send to or look up which, with each one's gate. Ungated sends say `(no gate)` |
| **Run monitor** | Done, skipped and error counts per action column |
| **Create table / run / reorder** | The building blocks: Auto-run is switched off on every new table, runs go in chunks of 1,000, and column order is set in every view |

---

## How a job runs (the 6 steps)

| # | Step | Why |
|---|---|---|
| 1 | **Read the reference.** Read the table being copied and every table that sends into it (the pipeline map shows them all). | Run conditions sit on the *sending* tables |
| 2 | **Announce.** Claude says exactly what it will change before any write or run. | Clay changes hit client systems and can spend credits |
| 3 | **Write.** Build with the toolkit. | Blueprints copy designs exactly |
| 4 | **Verify.** Re-read the result, and after any copy the **diff must come back clean**. | The diff becomes the change log you see |
| 5 | **Test.** Run 10–30 *real* rows, show them by name, then the **pre-send check must PASS**. | It catches a missing gate before the full send |
| 6 | **Scale.** Only after your go, in chunks of 1,000, with the monitor until done. | Then reconcile the counts |

After every change you get the counts, a breakdown of the key column, a few named example rows, and a "what's left" list of at most 3 items.

---

## Hard rules

- **No writes, runs, HubSpot updates or credit spend without telling you first.** Full runs and CRM writes need your explicit go.
- **Copying a pipeline means copying its run conditions.** Diff and pre-send check enforce it.
- **Faithful copies:** every difference from the original is listed.
- **Keep it simple when asked:** no helper columns, only the columns you asked for.
- **Columns go where the original has them**, in every view.
- **Blank on purpose stays blank:** Claude asks why before filling a column.
- **New structure gets built in a sandbox first** where possible, then rebuilt in the client workspace from the blueprint.

---

## Tested and proven

These were all proven live on 2026-11-24 in a sandbox workspace, and many earlier on client tables:

- Create tables (with or without a new workbook), add and delete rows, create, edit and delete every main column type.
- **The full mini-pipeline:** a sender table with a gated Send table data column feeding a master. The 3 qualified rows went through; the Not Qualified and Needs Review rows were blocked with `RUN_CONDITION_NOT_MET`.
- **Blueprint round trip:** the sender and the master were rebuilt from blueprints into new tables, and the diff came back **identical** for both.
- **A real client mistake, re-created on purpose:** a copy with its gate removed. The diff flagged the missing run condition, the pre-send check returned **BLOCK** ("Not Qualified, Needs Review"), and the pipeline map showed `sends (no gate)`.
- Deleting master rows leaves the sending tables' rows untouched.
- **v2.1:** the dry-run import wrote nothing (6 columns before, 6 after). The pre-send check named Charlie, Echo and Foxtrot as the blocked rows. The view diff caught a single hidden column.
- Running on chosen rows, force re-runs, reordering per view, renaming and moving tables.

**Not yet proven:** HubSpot writes at scale, and blueprint import of lookups and AI prompts into a *different workspace* (their account IDs must be remapped). Each goes in `LEARNINGS.md` once it's tried.

---

## Files

| File | What it is | Who reads it |
|---|---|---|
| `README.md` | This page: the plain-English overview | You |
| `SKILL.md` | The playbook Claude follows: loading the toolkit, the 6 steps, the rules | Claude, every time |
| `LEARNINGS.md` | New findings: observations, then confirmed facts, then promotion into the skill, plus the improvement backlog | Claude at the start, and added to at the end of each session |
| `scripts/clay-lib.js` | The toolkit (blueprints, diff, pre-send check, map, monitor, create, run, reorder) | Loaded into the Clay page |
| `references/api-recipes.md` | Exact endpoints and request bodies | Claude, when writing calls |
| `references/column-types.md` | Working settings per column type (formula, use-ai, lookup, Send table data, HubSpot) | Claude, when building a column |
| `references/gotchas.md` | Real mistakes from client builds, and the traps to avoid | Claude, before any copy or full run |
| `evals/evals.json` | Test prompts for checking the skill | Skill testing |

**Sandbox:** keep a free personal Clay workspace as a test bed, e.g. a workbook holding "CPO Test - Source A / Source B / Master / Master 2". Re-use them to test changes to the toolkit.

---

## How the skill gets better

1. At the end of any Clay session, Claude adds anything new to **`LEARNINGS.md` → Observations**, with the date and context.
2. An observation is **confirmed** once it's seen in a second, independent job, or proven by a definite API result.
3. Confirmed items are **promoted** into `SKILL.md` or a reference file, then logged as promoted.

One-off quirks never change the playbook on their own. Ideas for new features go in the **Improvement backlog**.

No client IDs, keys or data live in this folder, so it's safe to publish. Client blueprints are saved in that client's own run folder.
