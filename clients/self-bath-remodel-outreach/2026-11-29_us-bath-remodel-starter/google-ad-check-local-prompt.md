# Task: label which bathroom remodelers have Google ads running (Google Ads Transparency Center)

You are running on my own computer. You have no access to any repo or prior session; everything you need is here.

## Input
`us-bath-remodelers-409-master.csv` is in the current folder (409 rows, `business_name` unique, `website` column).
Some rows already have `google_status` filled from an earlier partial run; recheck every row anyway.
If the file is not here, ask me where it is. Do not edit the original.

## What to produce
`us-bath-remodelers-409-master-with-google.csv`: same rows and columns, with `google_status` and `google_ads_30d` overwritten
from this run (status: active | no_recent_ads | blocked | error; ads_30d = ads shown in the last 30 days). Then re-sort:
rows with fb_status=active AND google_status=active first, then fb only, then google only, then the rest; update the
`priority` column to 1/2/3/4 to match.

## How it works (already worked out; do not redesign it)
- Google's Ads Transparency Center blocks plain HTTP clients with a captcha; a real (headless) Chromium via Playwright loads it.
- The page takes the business's DOMAIN in the URL:
  `https://adstransparency.google.com/?region=US&domain=<domain>&preset-date=Last+30+days`
  and shows "<N> ads" (or "~N ads") for all advertiser accounts whose ads point at that domain, or "0 ads".
  Matching by domain avoids same-name confusion.
- If Google shows its "unusual traffic" captcha page, the script records `blocked` and stops after 5 in a row.

## Steps
1. Setup (Node 18+): `npm init -y && npm i playwright && npx playwright install chromium` in this folder.
2. Save BOTH scripts below exactly as written: `meta-adlib-verify.js` (only its CSV reader is used) and `google-ads-verify.js`.
3. Control: make `control.csv` with header `name,website` and rows `West Shore Home,westshorehome.com` and
   `Crescent Remodeling,crescentremodeling.com`. Run `node google-ads-verify.js --in control.csv --out control.jsonl`.
   Expect West Shore Home `active` (~500) and Crescent `no_recent_ads` (0). If not, STOP and tell me.
4. `node google-ads-verify.js --in us-bath-remodelers-409-master.csv --out gads.jsonl --limit 5`, show me the 5 lines,
   then run without `--limit` (resumable; ~30-45 min at the default concurrency 2). If it stops on `blocked`, wait 30+
   minutes and rerun the same command; it retries blocked rows.
5. Merge `gads.jsonl` onto the CSV by the script's `name` field = `business_name` and write the output file.
6. Report: counts per google_status, how many are active on BOTH Facebook and Google, and the 10 with the most Google ads.
   Flag rows whose website is a national brand/franchise domain (e.g. bathfitter.com, rebath.com) because the count
   is the parent brand's ads, not the local dealer's.

Rules: don't sign into Google, don't spend money, don't change the method. If the page layout differs from the
description (no "ads" count appears), stop and show me a screenshot.

## Script 1: `meta-adlib-verify.js`
```js
#!/usr/bin/env node
/*
 * meta-adlib-verify.js :: is THIS business running ads on Facebook/Instagram right now?
 *
 * Method (probed 2026-11-29, transcript in clients/self-bath-remodel-outreach STATE.md):
 *   - Meta's Ad Library API 500s without a token; plain curl of the web UI gets a JS challenge (403).
 *   - Headless Chromium clears the challenge. KEYWORD search matches AD TEXT, not the advertiser
 *     ("West Shore Home" keyword -> 0, though its ads appear under "bathroom remodel"), so it cannot verify.
 *   - The search box's typeahead lists ADVERTISERS (pages). Type the business name, take the best
 *     name-matching option (skip the first, quoted, keyword option), click it -> URL carries
 *     view_all_page_id=<id> and the page shows "~N results" (active ads) or "No ads match".
 *   - Facebook page profiles themselves are login-walled from a datacentre egress: no page-ID shortcut.
 *
 * Input CSV needs `name` (+ optional `place_id`, `city`). Output JSONL, one record per row, resumable:
 *   {place_id, name, status, match, match_score, page_id, active_ads, options, checked_at}
 *   status = active | no_active_ads | no_advertiser_match | rate_limited | error
 *   A zero is only written after two loads agree with no "Rate limit exceeded" in Meta's GraphQL replies.
 * A name-only match is a CANDIDATE: same-name pages in other cities exist (franchise brands repeat).
 *
 * Usage: NODE_USE_ENV_PROXY=1 node meta-adlib-verify.js --in leads.csv --out adlib.jsonl
 *          [--concurrency 1] [--gap-ms 5000] [--backoff-ms 120000] [--country US] [--min-score 0.6] [--limit N]
 * Probed only WITH NODE_USE_ENV_PROXY=1 in the proxied container; keep it on the command line.
 * Meta rate-limits bursts: default 1 worker, 5 s gap, 2-min backoff on a rate-limit signal (~35 s/business).
 */
const fs = require('fs');

const STOP = new Set(['llc', 'inc', 'the', 'of', 'and', 'co', 'company', 'corp', 'ltd', 'pllc', 'lp']);
function norm(s) {
  return String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/['’]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w && !STOP.has(w));
}
// Bidirectional token overlap: share of the lead's tokens found in the candidate, and of the
// candidate's tokens found in the lead (+ city tokens, which advertisers often append). Score = min.
// Trade words carry no identity: "Ortega Bath Remodeling" must not match a page called "Bath Remodeling".
// When the lead has distinctive (non-trade) tokens, the forward share is measured on those alone.
const GENERIC = new Set(['bath', 'baths', 'bathroom', 'bathrooms', 'remodel', 'remodeling', 'remodelers', 'remodeler',
  'kitchen', 'kitchens', 'home', 'homes', 'improvement', 'improvements', 'renovation', 'renovations', 'construction',
  'design', 'designs', 'solutions', 'services', 'service', 'contractor', 'contractors', 'contracting', 'shower',
  'showers', 'tub', 'tubs', 'pro', 'pros', 'group', 'llc', 'builders', 'restoration', 'interiors']);
function scoreMatch(leadName, candidate, city) {
  const a = norm(leadName), b = norm(candidate);
  if (!a.length || !b.length) return 0;
  const lead = new Set([...a, ...norm(city)]);
  const key = a.filter(w => !GENERIC.has(w));
  const base = key.length ? key : a;
  const fwd = base.filter(w => b.includes(w)).length / base.length;
  const back = b.filter(w => lead.has(w)).length / b.length;
  return Math.min(fwd, back);
}
function pickBest(leadName, options, city, minScore = 0.6) {
  let best = null, score = 0;
  options.forEach((t, i) => {
    if (!t || t.startsWith('"')) return; // the first option is the quoted keyword search, not a page
    const s = scoreMatch(leadName, t, city);
    if (s > score) { score = s; best = i; }
  });
  return score >= minScore ? { index: best, text: options[best], score } : { index: null, text: null, score };
}
// Returns active-ad count (number), 0 for "No ads match", or null when the page has not rendered either.
function parseActive(text) {
  if (/No ads match your search criteria/.test(text)) return 0;
  const m = String(text).match(/~?([\d,]+)\s+results?\b/);
  return m ? parseInt(m[1].replace(/,/g, ''), 10) : null;
}
function readCsv(f) {
  const lines = fs.readFileSync(f, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
  const split = l => { const out = []; let cur = '', q = false;
    for (let i = 0; i < l.length; i++) { const c = l[i];
      if (q) { if (c === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c; }
    out.push(cur); return out; };
  const H = split(lines.shift());
  return lines.map(l => { const c = split(l); return Object.fromEntries(H.map((h, i) => [h, c[i] || ''])); });
}

// Meta answers a throttled search with "Rate limit exceeded" in its GraphQL reply and the page then
// renders "No ads match" — indistinguishable from a real zero on the page (2026-11-29: the same
// advertiser read ~28, NOADS, NOADS across three loads). So every page watches its GraphQL replies.
function watchRateLimit(p) {
  const flag = { hit: false };
  p.on('response', async r => {
    if (!r.url().includes('/api/graphql')) return;
    try { if (/Rate limit exceeded/i.test(await r.text())) flag.hit = true; } catch (e) {}
  });
  return flag;
}
async function readCount(ctx, pageId, opts) {
  const p = await ctx.newPage(); const rl = watchRateLimit(p);
  try {
    await p.goto(`https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${opts.country}&view_all_page_id=${pageId}`, { timeout: 45000 });
    await p.waitForTimeout(6000);
    let n = null, prev;
    for (let t = 0; t < 12; t++) {
      const v = parseActive(await p.innerText('body').catch(() => ''));
      if (v !== null && v === prev) { n = v; break; }
      prev = v; await p.waitForTimeout(1500);
    }
    return { n, rateLimited: rl.hit };
  } finally { await p.close().catch(() => {}); }
}
async function checkOne(ctx, row, opts) {
  const p = await ctx.newPage(); const rl = watchRateLimit(p);
  const rec = { place_id: row.place_id || '', name: row.name, status: 'error', match: null, match_score: 0,
    page_id: null, active_ads: null, options: [], checked_at: new Date().toISOString() };
  try {
    await p.goto(`https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${opts.country}&q=remodel&search_type=keyword_unordered`, { timeout: 45000 });
    const box = p.getByPlaceholder(/keyword or advertiser/i).first();
    await box.waitFor({ timeout: 20000 });
    await box.click(); await box.fill('');
    await box.pressSequentially(row.name, { delay: 50 });
    await p.waitForTimeout(4500);
    const els = await p.locator('[role="option"]').all();
    const texts = [];
    for (const e of els) texts.push(((await e.innerText().catch(() => '')) || '').split('\n')[0].trim());
    rec.options = texts.filter(t => t && !t.startsWith('"')).slice(0, 8);
    if (rl.hit) { rec.status = 'rate_limited'; return rec; }
    const best = pickBest(row.name, texts, row.city, opts.minScore);
    rec.match_score = +best.score.toFixed(2);
    if (best.index === null) { rec.status = 'no_advertiser_match'; return rec; }
    rec.match = best.text;
    await els[best.index].click();
    for (let t = 0; t < 10 && !rec.page_id; t++) {
      await p.waitForTimeout(500); rec.page_id = (p.url().match(/view_all_page_id=(\d+)/) || [])[1] || null;
    }
    if (!rec.page_id) { rec.error = 'no page_id after click'; return rec; }
  } catch (e) { rec.error = String(e.message || e).split('\n')[0]; return rec; }
  finally { await p.close().catch(() => {}); }
  // The post-click render does not show the count reliably; a fresh load of the advertiser URL does.
  // A zero is accepted only when a SECOND load, after a pause, also reads zero with no rate-limit signal.
  const a = await readCount(ctx, rec.page_id, opts);
  if (a.rateLimited) { rec.status = 'rate_limited'; return rec; }
  if (a.n === null) { rec.error = 'count not rendered'; return rec; }
  if (a.n > 0) { rec.active_ads = a.n; rec.status = 'active'; return rec; }
  await new Promise(r => setTimeout(r, opts.gapMs));
  const b = await readCount(ctx, rec.page_id, opts);
  if (b.rateLimited) { rec.status = 'rate_limited'; return rec; }
  if (b.n === null) { rec.error = 'count not rendered (confirm)'; return rec; }
  rec.active_ads = b.n; rec.status = b.n > 0 ? 'active' : 'no_active_ads';
  return rec;
}

async function main() {
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
  const IN = arg('in'), OUT = arg('out');
  if (!IN || !OUT) { console.error('usage: --in leads.csv --out adlib.jsonl [--concurrency 1] [--gap-ms 5000]'); process.exit(1); }
  const opts = { country: arg('country', 'US'), minScore: parseFloat(arg('min-score', '0.6')),
    gapMs: parseInt(arg('gap-ms', '5000'), 10) };
  const conc = parseInt(arg('concurrency', '1'), 10), limit = parseInt(arg('limit', '0'), 10);
  const backoffMs = parseInt(arg('backoff-ms', '120000'), 10);
  const done = new Set();
  if (fs.existsSync(OUT)) for (const l of fs.readFileSync(OUT, 'utf8').split('\n').filter(Boolean)) {
    try { const r = JSON.parse(l); if (!['error', 'rate_limited'].includes(r.status)) done.add(r.place_id || r.name); } catch (e) {}
  }
  let rows = readCsv(IN).filter(r => r.name && !done.has(r.place_id || r.name));
  if (limit) rows = rows.slice(0, limit);
  console.error(`[adlib] ${rows.length} to check (${done.size} already done), concurrency ${conc}`);
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const tally = {}; let i = 0, n = 0;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const worker = async () => {
    // NO locale option: keep the context default (the locale A/B on 2026-11-29 was confounded by the rate
    // limit, so it proves nothing either way; default is the probed-good setting).
    const ctx = await browser.newContext();
    while (i < rows.length) {
      const row = rows[i++];
      let rec;
      for (let attempt = 0; attempt < 4; attempt++) {
        rec = await checkOne(ctx, row, opts);
        if (rec.status === 'rate_limited') {
          console.error(`[adlib] rate limited; backing off ${backoffMs / 1000}s`); await sleep(backoffMs * (attempt + 1)); continue;
        }
        if (rec.status === 'error' && attempt === 0) { await sleep(opts.gapMs); continue; }
        break;
      }
      fs.appendFileSync(OUT, JSON.stringify(rec) + '\n');
      tally[rec.status] = (tally[rec.status] || 0) + 1; n++;
      if ((n % 10) === 0) console.error(`[adlib] ${n}/${rows.length}`, JSON.stringify(tally));
      await sleep(opts.gapMs);
    }
    await ctx.close();
  };
  await Promise.all(Array.from({ length: conc }, worker));
  await browser.close();
  console.log(JSON.stringify({ checked: rows.length, ...tally }));
}

module.exports = { norm, scoreMatch, pickBest, parseActive, readCsv };
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
```

## Script 2: `google-ads-verify.js`
```js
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
```
(The usage lines mention `NODE_USE_ENV_PROXY=1`; that was for a proxied cloud container. Not needed here.)
