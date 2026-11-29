# Task: label which bathroom remodelers have Facebook/Instagram ads live right now (Meta Ad Library)

You are running on my own computer. You have no access to any repo or prior session; everything you need is here.

## Input
`us-bath-remodelers-qualified.csv` is in the current folder (409 rows, one business per row, `name` is unique).
Columns include: name, metro, phone_number, website, full_address, … , place_link.
If the file is not in the current folder, ask me where it is. Do not edit the original file.

## What to produce
`us-bath-remodelers-qualified-with-fb.csv`: the same rows and columns, plus 4 new ones:
- `fb_status`: active | no_active_ads | no_advertiser_match | rate_limited | error
- `fb_active_ads`: the number of active ads (blank unless status is active or no_active_ads)
- `fb_page_match`: the Facebook advertiser name that was matched
- `fb_page_id`: the Meta page id (so a row can be spot-checked at
  https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=US&view_all_page_id=<id>)

## How it works (already worked out; do not redesign it)
- Meta's Ad Library API needs a token, and plain curl of the website gets a JS challenge. A real (headless) Chromium via
  Playwright gets through.
- KEYWORD search matches ad text, not the advertiser, so it can't verify a business. Instead, type the business
  name into the search box. Its dropdown lists ADVERTISERS. Skip the first option (the quoted keyword search), click the
  best name match, and the URL gets `view_all_page_id=<id>`. Reload that URL and read "~N results" or "No ads match".
- Meta throttles bursts. A throttled reply says "Rate limit exceeded" in its GraphQL response, and the page then shows
  "No ads match", which is a FALSE zero. The script watches for that and only accepts a zero when two loads agree.
- A match is on name only. Same-name pages in other cities exist, so treat a match as a candidate, not proof.

## Steps
1. Setup: you need Node 18+. In this folder run `npm init -y`, then `npm i playwright`, then `npx playwright install chromium`.
2. Save the script below as `meta-adlib-verify.js` exactly as written.
3. **Control check first (required).** West Shore Home is a known heavy advertiser.
   Write `control.csv` with the header `place_id,name,city` and one row `ctrl1,West Shore Home,`. Then run
   `node meta-adlib-verify.js --in control.csv --out control.jsonl`.
   - If it says `active` with a count > 0: the method works from this machine. Go on.
   - If it says `rate_limited` or `no_active_ads`: STOP and tell me. Zeros would not be trustworthy.
4. Run 3 rows: `node meta-adlib-verify.js --in us-bath-remodelers-qualified.csv --out adlib.jsonl --limit 3`.
   Show me the 3 result lines. Then run the full list with the same command without `--limit`. Run it in the background
   if you can. It is resumable: rerunning skips rows already done, but retries `error` and `rate_limited` ones. It runs at
   about 30-40 s per business, roughly 4 hours. Don't raise `--concurrency` above 1 or lower `--gap-ms`; that's what triggers
   the throttle.
   - If more than ~20% of rows come back `rate_limited`, pause 30+ minutes and rerun the same command. It picks those up.
5. Re-run the West Shore Home control at the end. If it no longer reads active, the late zeros are suspect, so tell me which rows ran
   after it broke.
6. Merge: join `adlib.jsonl` onto the CSV by `name` (the script writes `place_id` blank and `name` as the key) and write
   `us-bath-remodelers-qualified-with-fb.csv` with the 4 columns above. Keep every input row. A row that was never checked
   gets `fb_status` blank.
7. Report back: counts per fb_status, how many are `active`, the 10 with the most active ads, and the control results
   (start and end). Also list any `active` rows where `fb_page_match` looks like a different business (another city, or a
   national brand page for a local dealer), so I can eyeball those.

Rules: don't log into Facebook. The Ad Library works logged out, and a logged-in session risks the account. Don't
sign up for anything or spend money. Don't change the matching logic. If something in the method seems broken
(e.g. the search box isn't found, or the dropdown shows no advertisers), stop and show me a screenshot instead
of working around it.

## Script: `meta-adlib-verify.js`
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
(The usage line in the header mentions `NODE_USE_ENV_PROXY=1`. That was for a proxied cloud container. You don't need it on this machine.)
