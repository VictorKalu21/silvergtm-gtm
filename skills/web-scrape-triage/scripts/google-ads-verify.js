#!/usr/bin/env node
/*
 * google-ads-verify.js :: has THIS business's website been advertised on Google recently?
 *
 * Method (probed 2026-11-30 from a datacentre egress, transcript in clients/self-bath-remodel-outreach STATE.md):
 *   - The Ads Transparency Center RPC (POST /anji/_/rpc/SearchService/SearchSuggestions) answers a plain curl with a
 *     302 to google.com/sorry (captcha) — 3 of 3 calls. Headless Chromium loads the UI and its RPCs return 200.
 *   - The UI takes the lead's DOMAIN straight in the URL:
 *       https://adstransparency.google.com/?region=US&domain=<root_domain>&preset-date=Last+30+days
 *     and renders "<N> ads" (or "~N ads") for every advertiser account whose ads point at that domain.
 *     Matching on the domain, not the name, avoids the same-name problem the Meta check has.
 *   - preset-date=Last+30+days changes the count (mcdowellmountainbuilders.com 7 any-time -> 5 last-30-days), so
 *     the number is "ads shown in the last 30 days", the closest public proxy for "running now".
 *   - A domain with no ads renders "0 ads".
 *
 * Input CSV needs `website` or `root_domain` (+ optional `place_id`, `name`). Output JSONL, resumable:
 *   {place_id, name, domain, status, ads_30d, checked_at}
 *   status = active | no_recent_ads | blocked | error
 *   blocked = Google served its /sorry captcha (rate-limited egress); rerun later, those rows are retried.
 * Caveat: a shared or franchise-parent domain (e.g. a national brand site) counts the parent's ads, not the dealer's.
 *
 * Usage: NODE_USE_ENV_PROXY=1 node google-ads-verify.js --in leads.csv --out gads.jsonl
 *          [--concurrency 2] [--gap-ms 1500] [--days 30] [--limit N]
 */
const fs = require('fs');
const { readCsv } = require('./meta-adlib-verify.js');

// "<N> ads" / "~N ads" / "1 ad" in the rendered page -> number; null when the count has not rendered.
function parseAdsCount(text) {
  const m = String(text || '').match(/(~?)([\d,]+)\s+ads?\s+calendar_today/) || String(text || '').match(/(~?)([\d,]+)\s+ads?\b/);
  return m ? parseInt(m[2].replace(/,/g, ''), 10) : null;
}
function isBlocked(url, text) {
  return /google\.com\/sorry/.test(url || '') || /unusual traffic/i.test(text || '');
}
function domainOf(row) {
  let d = String(row.root_domain || row.website || '').trim().toLowerCase();
  d = d.replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0];
  return d || null;
}
const PRESET = { 7: 'Last+7+days', 30: 'Last+30+days' };

async function checkOne(ctx, row, opts) {
  const domain = domainOf(row);
  const rec = { place_id: row.place_id || '', name: row.name || row.business_name || '', domain, status: 'error', ads_30d: null, checked_at: new Date().toISOString() };
  if (!domain) { rec.error = 'no domain'; return rec; }
  const p = await ctx.newPage();
  try {
    await p.goto(`https://adstransparency.google.com/?region=US&domain=${encodeURIComponent(domain)}&preset-date=${opts.preset}`, { timeout: 45000 });
    let n = null, prev, text = '';
    await p.waitForTimeout(3000);
    for (let t = 0; t < 10; t++) {
      text = await p.innerText('body').catch(() => '');
      if (isBlocked(p.url(), text)) { rec.status = 'blocked'; return rec; }
      const v = parseAdsCount(text);
      if (v !== null && v === prev) { n = v; break; }
      prev = v; await p.waitForTimeout(1200);
    }
    if (n === null) { rec.error = 'count not rendered'; return rec; }
    rec.ads_30d = n; rec.status = n > 0 ? 'active' : 'no_recent_ads';
    return rec;
  } catch (e) { rec.error = String(e.message || e).split('\n')[0].slice(0, 160); return rec; }
  finally { await p.close().catch(() => {}); }
}

async function main() {
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
  const IN = arg('in'), OUT = arg('out');
  if (!IN || !OUT) { console.error('usage: --in leads.csv --out gads.jsonl [--concurrency 2]'); process.exit(1); }
  const opts = { preset: PRESET[arg('days', '30')] || PRESET[30], gapMs: parseInt(arg('gap-ms', '1500'), 10) };
  const conc = parseInt(arg('concurrency', '2'), 10), limit = parseInt(arg('limit', '0'), 10);
  const done = new Set();
  if (fs.existsSync(OUT)) for (const l of fs.readFileSync(OUT, 'utf8').split('\n').filter(Boolean)) {
    try { const r = JSON.parse(l); if (!['error', 'blocked'].includes(r.status)) done.add(r.place_id || r.domain); } catch (e) {}
  }
  let rows = readCsv(IN).filter(r => domainOf(r) && !done.has(r.place_id || domainOf(r)));
  if (limit) rows = rows.slice(0, limit);
  console.error(`[gads] ${rows.length} to check (${done.size} already done), concurrency ${conc}`);
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const tally = {}; let i = 0, n = 0, blockedRun = 0;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const worker = async () => {
    const ctx = await browser.newContext();
    while (i < rows.length) {
      const row = rows[i++];
      const rec = await checkOne(ctx, row, opts);
      fs.appendFileSync(OUT, JSON.stringify(rec) + '\n');
      tally[rec.status] = (tally[rec.status] || 0) + 1; n++;
      blockedRun = rec.status === 'blocked' ? blockedRun + 1 : 0;
      if (blockedRun >= 5) { console.error('[gads] 5 blocked in a row: Google is throttling this egress; stopping (rerun resumes)'); i = rows.length; }
      if (n % 25 === 0) console.error(`[gads] ${n}/${rows.length}`, JSON.stringify(tally));
      await sleep(opts.gapMs);
    }
    await ctx.close();
  };
  await Promise.all(Array.from({ length: conc }, worker));
  await browser.close();
  console.log(JSON.stringify({ checked: n, ...tally }));
}

module.exports = { parseAdsCount, isBlocked, domainOf };
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
