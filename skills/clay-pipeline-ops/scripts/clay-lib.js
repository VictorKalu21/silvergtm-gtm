// clay-lib.js — browser-side library for Clay's internal API.
// Defines window.clay. Load ONCE per page (re-load after any navigation) with the Playwright tool
// browser_run_code_unsafe:
//   async (page) => { await page.addScriptTag({ path: '<this skill's base directory>/scripts/clay-lib.js' }); }
// then call from browser_evaluate:  async () => JSON.stringify(await clay.diff('t_a','t_b'))
// Must run on an app.clay.com page where the user is logged in (credentials:'include').
//
// READ-ONLY: get, table, cols, fid, allIds, fetchRecords, dist, status, exportBlueprint, diff,
//            preSendCheck, pipelineMap, monitor
// WRITES (announce to the user first): post, patch, del, createTable, run, importBlueprint, reorder
(() => {
  const API = 'https://api.clay.com';
  const req = async (method, path, body) => {
    const r = await fetch(API + path, {
      method, credentials: 'include',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    let json; try { json = JSON.parse(text); } catch { json = text; }
    if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${typeof json === 'string' ? json : JSON.stringify(json)}`.slice(0, 600));
    return json;
  };
  const get = p => req('GET', p), post = (p, b) => req('POST', p, b), patch = (p, b) => req('PATCH', p, b), del = p => req('DELETE', p);

  // ---------- read ----------
  const table = async tid => { const x = await get('/v3/tables/' + tid); return x.table || x; };
  const cols = (t, max = 200) => t.fields.map(f => ({
    id: f.id, name: f.name, type: f.type, actionKey: f.typeSettings?.actionKey,
    formula: (f.typeSettings?.formulaText || '').slice(0, max),
    gate: (f.typeSettings?.conditionalRunFormulaText || '').slice(0, max),
  }));
  const fid = (t, name) => {
    const m = t.fields.filter(f => f.name === name);
    if (m.length !== 1) throw new Error(`"${name}" matched ${m.length} fields in ${t.name}`);
    return m[0].id;
  };
  // Biggest view = all rows (first view is often filtered).
  const allIds = async (tid, t) => {
    t = t || await table(tid);
    let best = [];
    for (const v of t.views) {
      const r = await get(`/v3/tables/${tid}/views/${v.id}/records/ids`);
      if ((r.results || []).length > best.length) best = r.results;
    }
    return best;
  };
  const fetchRecords = async (tid, ids, extFids = []) => {
    const out = [];
    for (let i = 0; i < ids.length; i += 500)
      out.push(...((await post(`/v3/tables/${tid}/bulk-fetch-records`, { recordIds: ids.slice(i, i + 500), includeExternalContentFieldIds: extFids })).results || []));
    return out;
  };
  const val = (rec, f) => rec.cells?.[f]?.value;
  const status = (rec, f) => rec.cells?.[f]?.metadata?.status;
  const dist = (recs, fids) => {
    const c = {};
    for (const r of recs) { const k = fids.map(f => val(r, f) ?? '(blank)').join(' | '); c[k] = (c[k] || 0) + 1; }
    return Object.fromEntries(Object.entries(c).sort((a, b) => b[1] - a[1]));
  };
  // Column order lives in view.fields[fid].order as fractional-index STRINGS ("t" < "w" < "x" < "yz") — compare as strings.
  const orderedIds = (t, view) => {
    const v = view || t.views.find(x => x.name === 'Default view') || t.views[0];
    const byStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    const ids = v?.fields ? Object.entries(v.fields).sort((a, b) => byStr(String(a[1].order), String(b[1].order))).map(e => e[0]) : [];
    return [...ids.filter(id => t.fields.some(f => f.id === id)), ...t.fields.map(f => f.id).filter(id => !ids.includes(id))];
  };

  // ---------- write ----------
  // New table (+ new workbook unless workbookId given). Auto-run switched OFF straight away.
  const createTable = async ({ workspaceId, workbookId, name, type = 'spreadsheet' }) => {
    const x = await post('/v3/tables', { workspaceId, workbookId, name, type });
    const t = x.table || x;
    await patch('/v3/tables/' + t.id, { tableSettings: { AUTO_RUN_ON: false } });
    return { tableId: t.id, workbookId: t.workbookId, viewId: t.firstViewId };
  };
  const run = async (tid, fieldIds, ids, forceRun = false) => {
    const res = [];
    for (let i = 0; i < ids.length; i += 1000)
      res.push(await patch(`/v3/tables/${tid}/run`, { runRecords: { recordIds: ids.slice(i, i + 1000) }, fieldIds, forceRun }));
    return res;
  };
  // Put fields in `names` order in EVERY view (moves each before its successor, back to front).
  const reorder = async (tid, names) => {
    const t = await table(tid);
    const ids = names.map(n => fid(t, n));
    for (const v of t.views)
      for (let i = ids.length - 2; i >= 0; i--)
        await patch(`/v3/workspaces/${t.workspaceId}/tables/${tid}/views/${v.id}/fields/${ids[i]}`, { beforeFieldId: ids[i + 1] });
    return { views: t.views.length, fields: ids.length };
  };

  // ---------- blueprints ----------
  // Field ids inside typeSettings become {{@Name}} tokens so a blueprint is portable between tables.
  // A table's single source column ("Rows from: …") is named after its sender, so it becomes the generic
  // token @@SOURCE@@ and maps onto whatever source column the target table has.
  const SYSTEM = new Set(['f_created_at', 'f_updated_at']);
  const srcFields = t => t.fields.filter(f => f.type === 'source');
  const tokenName = (t, f) => (f.type === 'source' && srcFields(t).length === 1 ? 'SOURCE' : f.name);
  const tokenize = (t, obj) => {
    let s = JSON.stringify(obj ?? {});
    for (const f of t.fields) if (!SYSTEM.has(f.id)) s = s.split(f.id).join('@@' + tokenName(t, f) + '@@');
    return JSON.parse(s);
  };
  const exportBlueprint = async tid => {
    const t = await table(tid);
    const byId = Object.fromEntries(t.fields.map(f => [f.id, f]));
    const fieldsInOrder = orderedIds(t).map(id => byId[id]);
    const names = t.fields.map(f => f.name);
    return {
      blueprintVersion: 1, name: t.name, tableType: t.type, exportedFrom: t.id, exportedAt: new Date().toISOString(),
      duplicateNames: [...new Set(names.filter((n, i) => names.indexOf(n) !== i))],
      externalRefs: [...new Set((JSON.stringify(t.fields.map(f => f.typeSettings)).match(/\b[tf]_[0-9A-Za-z]{17,}\b/g) || []).filter(id => !byId[id] && id !== t.id))],
      columns: fieldsInOrder.filter(f => !SYSTEM.has(f.id)).map(f => ({ name: tokenName(t, f) === 'SOURCE' ? 'SOURCE' : f.name, sourceName: f.type === 'source' ? f.name : undefined, type: f.type, typeSettings: f.type === 'source' ? {} : tokenize(t, f.typeSettings) })),
      // Views are recorded for diffing (filters/sorts reference columns by name). importBlueprint does not create views.
      views: t.views.map(v => ({ name: v.name, filter: tokenize(t, v.filter ?? null), sort: tokenize(t, v.sort ?? null),
        hidden: Object.entries(v.fields || {}).filter(([, s]) => s.isVisible === false).map(([id]) => byId[id] ? tokenName(t, byId[id]) : id).sort() })),
    };
  };
  const refsOf = c => [...new Set((JSON.stringify(c.typeSettings).match(/@@([^@]+)@@/g) || []).map(m => m.slice(2, -2)))];
  // Create every non-source column of a blueprint in tableId (source columns appear by themselves once a
  // sender routes to the table). remap: {'t_old':'t_new', 'f_old':'f_new'} for external refs.
  // Columns are created in dependency order, then put in blueprint order in every view.
  // dryRun:true = return the plan (create order, unresolved refs, external refs left) and write NOTHING.
  const importBlueprint = async (tableId, bp, { remap = {}, skip = [], dryRun = false } = {}) => {
    const t0 = await table(tableId);
    const ids = Object.fromEntries(t0.fields.map(f => [f.name, f.id]));
    const srcs = srcFields(t0);
    if (srcs.length === 1) ids.SOURCE = srcs[0].id; // run the sender's route-row creation first so this exists
    const todo = bp.columns.filter(c => c.type !== 'source' && !skip.includes(c.name) && !ids[c.name]);
    const created = [], unresolved = [];
    let progress = true;
    while (todo.length && progress) {
      progress = false;
      for (let i = 0; i < todo.length; i++) {
        const c = todo[i];
        if (!refsOf(c).every(n => ids[n])) continue;
        let s = JSON.stringify(c.typeSettings);
        for (const n of refsOf(c)) s = s.split('@@' + n + '@@').join(ids[n]);
        for (const [a, b] of Object.entries(remap)) s = s.split(a).join(b);
        if (dryRun) { ids[c.name] = '(planned)'; created.push(c.name); }
        else {
          const x = await post(`/v3/tables/${tableId}/fields`, { name: c.name, type: c.type, activeViewId: t0.firstViewId || t0.views[0].id, typeSettings: JSON.parse(s) });
          ids[c.name] = (x.field || x).id; created.push(c.name);
        }
        todo.splice(i--, 1); progress = true;
      }
    }
    for (const c of todo) unresolved.push({ name: c.name, missing: refsOf(c).filter(n => !ids[n]) });
    const remainingExternalRefs = (bp.externalRefs || []).filter(r => !remap[r]);
    if (dryRun) return { dryRun: true, wouldCreate: created, alreadyExist: bp.columns.filter(c => c.type !== 'source' && t0.fields.some(f => f.name === c.name)).map(c => c.name), skipped: skip, sourceResolved: !bp.columns.some(c => c.name === 'SOURCE') || srcs.length === 1, unresolved, remainingExternalRefs };
    const t1 = await table(tableId);
    const wanted = bp.columns.map(c => (c.name === 'SOURCE' ? srcFields(t1)[0]?.name : c.name)).filter(n => n && t1.fields.some(f => f.name === n));
    if (created.length) await reorder(tableId, wanted);
    return { created, unresolved, remainingExternalRefs };
  };

  // ---------- diff ----------
  // a, b = tableId or blueprint object. Compares by column NAME; ids don't matter.
  const asBp = async x => (typeof x === 'string' ? exportBlueprint(x) : x);
  const flat = (o, p = '', out = {}) => {
    if (o && typeof o === 'object' && !Array.isArray(o)) { for (const k of Object.keys(o)) flat(o[k], p ? p + '.' + k : k, out); }
    else out[p] = JSON.stringify(o);
    return out;
  };
  const IGNORE = /^(dataTypeSettings\.|isExtractedField|referencedTableId$)/;
  const bindings = ts => Object.fromEntries((ts.inputsBinding || []).map(b => [b.name, b.formulaText ?? JSON.stringify(b.formulaMap ?? b)]));
  const diff = async (a, b, { remap = {} } = {}) => {
    const A = await asBp(a), B = await asBp(b);
    const norm = s => { for (const [x, y] of Object.entries(remap)) s = String(s).split(x).join(y); return s; };
    const an = A.columns.map(c => c.name), bn = B.columns.map(c => c.name);
    const out = { a: A.name, b: B.name, onlyInA: an.filter(n => !bn.includes(n)), onlyInB: bn.filter(n => !an.includes(n)), changed: [], orderDiffers: false };
    const common = an.filter(n => bn.includes(n));
    out.orderDiffers = common.join('|') !== bn.filter(n => an.includes(n)).join('|');
    for (const n of common) {
      const ca = A.columns.find(c => c.name === n), cb = B.columns.find(c => c.name === n);
      if (ca.type !== cb.type) { out.changed.push({ column: n, key: 'type', a: ca.type, b: cb.type }); continue; }
      const { inputsBinding: ia, ...ra } = ca.typeSettings || {}, { inputsBinding: ib, ...rb } = cb.typeSettings || {};
      const fa = { ...flat(ra), ...Object.fromEntries(Object.entries(bindings(ca.typeSettings || {})).map(([k, v]) => ['input:' + k, JSON.stringify(v)])) };
      const fb = { ...flat(rb), ...Object.fromEntries(Object.entries(bindings(cb.typeSettings || {})).map(([k, v]) => ['input:' + k, JSON.stringify(v)])) };
      for (const k of new Set([...Object.keys(fa), ...Object.keys(fb)])) {
        if (IGNORE.test(k)) continue;
        if (norm(fa[k]) !== norm(fb[k])) out.changed.push({ column: n, key: k === 'conditionalRunFormulaText' ? 'RUN CONDITION (gate)' : k, a: (fa[k] ?? '(missing)').slice(0, 300), b: (fb[k] ?? '(missing)').slice(0, 300) });
      }
    }
    // Views: compare filters / sorts / hidden columns of views that exist in both (by view name).
    out.views = [];
    const va = A.views || [], vb = B.views || [];
    for (const v of va) {
      const w = vb.find(x => x.name === v.name);
      if (!w) { out.views.push({ view: v.name, key: 'view', a: 'exists', b: '(missing)' }); continue; }
      for (const k of ['filter', 'sort', 'hidden'])
        if (norm(JSON.stringify(v[k] ?? null)) !== norm(JSON.stringify(w[k] ?? null)))
          out.views.push({ view: v.name, key: k, a: JSON.stringify(v[k]).slice(0, 300), b: JSON.stringify(w[k]).slice(0, 300) });
    }
    for (const w of vb) if (!va.some(x => x.name === w.name)) out.views.push({ view: w.name, key: 'view', a: '(missing)', b: 'exists' });
    out.identical = !out.onlyInA.length && !out.onlyInB.length && !out.changed.length && !out.orderDiffers;
    out.viewsIdentical = !out.views.length;
    return out;
  };

  // ---------- pre-send check ----------
  // Compare the value breakdown of one column in a reference table vs a target table.
  // Categories present in the target but absent from the reference = likely missing gate. BLOCK on them.
  // cols: one column name or an array (each checked on its own). opts.label = a column to show for example rows
  // (e.g. 'Full Name'); opts.examples = how many example rows per unexpected value (default 5).
  // opts.ignore = values to treat as expected anyway (e.g. '(blank)' when blanks are intended).
  const preSendCheck = async (refTid, cols, tgtTid, { label, examples = 5, ignore = [] } = {}) => {
    cols = Array.isArray(cols) ? cols : [cols];
    const R = await table(refTid), G = await table(tgtTid);
    const rRecs = await fetchRecords(refTid, await allIds(refTid, R));
    const gRecs = await fetchRecords(tgtTid, await allIds(tgtTid, G));
    const lf = label ? fid(G, label) : null;
    const checks = cols.map(col => {
      const rf = fid(R, col), gf = fid(G, col);
      const rd = dist(rRecs, [rf]), gd = dist(gRecs, [gf]);
      const unexpected = Object.keys(gd).filter(k => !(k in rd) && !ignore.includes(k));
      const ex = Object.fromEntries(unexpected.map(u => [u, gRecs.filter(r => (val(r, gf) ?? '(blank)') === u).slice(0, examples).map(r => lf ? val(r, lf) : r.id)]));
      return { column: col, reference: rd, target: gd, unexpected, examples: ex };
    });
    const bad = checks.filter(c => c.unexpected.length);
    return { reference: R.name, target: G.name, checks,
      verdict: bad.length ? 'BLOCK — ' + bad.map(c => `${c.column}: ${c.unexpected.join(', ')}`).join(' · ') : 'PASS' };
  };

  // ---------- pipeline map ----------
  // Mermaid graph of which tables send to / look up which, with gates. Pass a workbook id.
  const pipelineMap = async (workspaceId, workbookId) => {
    const all = (await get(`/v3/workspaces/${workspaceId}/tables`)).results || [];
    const tabs = all.filter(t => !workbookId || t.workbookId === workbookId);
    const names = Object.fromEntries(all.map(t => [t.id, t.name]));
    const edges = [], nodes = new Set();
    for (const s of tabs) {
      const t = await table(s.id); nodes.add(t.id);
      for (const f of t.fields) {
        const ts = f.typeSettings || {};
        const target = ts.referencedTableId || (bindings(ts).tableId || '').replace(/"/g, '');
        if (!/^t_/.test(target || '')) continue;
        nodes.add(target);
        const gate = ts.conditionalRunFormulaText ? ' if ' + ts.conditionalRunFormulaText.replace(/\{\{(f_\w+)\}\}/g, (m, id) => '[' + (t.fields.find(x => x.id === id)?.name || id) + ']') : ' (no gate)';
        const kind = ts.actionKey === 'route-row' ? 'sends' : ts.actionKey?.startsWith('lookup') ? 'looks up' : ts.actionKey || 'refs';
        edges.push({ from: t.id, to: target, label: `${f.name}: ${kind}${ts.actionKey === 'route-row' ? gate : ''}` });
      }
    }
    const id = x => x.replace(/[^A-Za-z0-9]/g, '');
    const esc = s => String(s).replace(/"/g, "'").slice(0, 120);
    const mermaid = ['flowchart LR', ...[...nodes].map(n => `  ${id(n)}["${esc(names[n] || n)}"]`),
      ...edges.map(e => `  ${id(e.from)} -->|"${esc(e.label)}"| ${id(e.to)}`)].join('\n');
    return { edges: edges.map(e => ({ from: names[e.from] || e.from, to: names[e.to] || e.to, label: e.label })), mermaid };
  };

  // ---------- run monitor ----------
  // Status breakdown per action column (SUCCESS / ERROR_RUN_CONDITION_NOT_MET / no-run ...).
  const monitor = async (tid, colNames) => {
    const t = await table(tid);
    const fids = (colNames || t.fields.filter(f => f.type === 'action').map(f => f.name)).map(n => [n, fid(t, n)]);
    const recs = await fetchRecords(tid, await allIds(tid, t));
    const out = { rows: recs.length };
    for (const [n, f] of fids) { const c = {}; for (const r of recs) { const s = status(r, f) || (val(r, f) == null ? '(not run)' : '(value, no status)'); c[s] = (c[s] || 0) + 1; } out[n] = c; }
    return out;
  };

  window.clay = { req, get, post, patch, del, table, cols, fid, allIds, fetchRecords, val, status, dist,
    createTable, run, reorder, exportBlueprint, importBlueprint, diff, preSendCheck, pipelineMap, monitor };
  return 'clay-lib loaded';
})();
