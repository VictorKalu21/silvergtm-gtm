#!/usr/bin/env node
/*
 * ad-pixel-detect.js :: does this business's website fire paid-ads tracking? (a free "runs ads" signal)
 *
 * Why a browser and not curl (probe 2026-11-29, 3 sites): westshorehome.com's raw HTML has NO
 * fbevents.js and NO AW- id (tags load through Google Tag Manager), but a rendered load fires
 * 3 Meta (facebook.com/tr, connect.facebook.net) and 12 Google Ads (googleadservices /
 * googleads.g.doubleclick / pagead) requests. Two small remodelers fired neither (one GA only).
 * So the signal is the NETWORK REQUESTS of a rendered page, not grep over HTML.
 *
 * What it proves: a Meta Pixel / Google Ads tag means the business runs or has run paid ads with
 * conversion tracking. It does NOT prove ads are live today — pair with meta-adlib-verify.js
 * for that (rate-limited from datacentre egress; run it on the pixel-positive subset only).
 *
 * Input CSV needs `website` (+ optional `place_id`, `name`). Output JSONL, resumable:
 *   {place_id, name, website, final_url, status, meta_pixel, google_ads, ga, gtm, tiktok, bing, other_ads,
 *    ad_signal, checked_at}
 *   status = ok | error ; ad_signal = true when meta_pixel || google_ads || tiktok || bing
 * Usage: NODE_USE_ENV_PROXY=1 node ad-pixel-detect.js --in leads_domains.csv --out pixels.jsonl
 *          [--concurrency 6] [--wait-ms 7000] [--limit N]
 */
const fs = require('fs');

// One request URL -> which ad/analytics network it belongs to (null = not tracking).
const RULES = [
  ['meta_pixel', /(^|\.)facebook\.com\/tr[/?]|connect\.facebook\.net\/.*fbevents\.js|connect\.facebook\.net\/signals\//],
  ['google_ads', /googleadservices\.com\/pagead|googleads\.g\.doubleclick\.net\/pagead|google\.com\/pagead\/(1p-)?(user-list|conversion)|googletagmanager\.com\/gtag\/js\?id=AW-|google\.com\/ccm\/collect/],
  ['tiktok', /analytics\.tiktok\.com/],
  ['bing', /bat\.bing\.com/],
  ['other_ads', /snap\.licdn\.com|px\.ads\.linkedin\.com|ads\.nextdoor\.com|tr\.snapchat\.com|ct\.pinterest\.com|s\.pinimg\.com\/ct/],
  ['gtm', /googletagmanager\.com\/gtm\.js/],
  ['ga', /google-analytics\.com\/(g\/)?collect|region1\.google-analytics\.com|googletagmanager\.com\/gtag\/js\?id=G-/],
];
function classifyRequest(url) {
  const u = String(url || '').replace(/^https?:\/\/(www\.)?/, '');
  for (const [k, re] of RULES) if (re.test(u)) return k;
  return null;
}
function emptyHits() { return { meta_pixel: 0, google_ads: 0, ga: 0, gtm: 0, tiktok: 0, bing: 0, other_ads: 0 }; }
function adSignal(h) { return h.meta_pixel > 0 || h.google_ads > 0 || h.tiktok > 0 || h.bing > 0; }
function normUrl(w) {
  w = String(w || '').trim();
  if (!w) return null;
  return /^https?:\/\//i.test(w) ? w : 'https://' + w; // scheme-less values are fetched, not skipped
}
const { readCsv } = require('./meta-adlib-verify.js');

async function checkSite(ctx, row, opts) {
  const url = normUrl(row.website);
  const rec = { place_id: row.place_id || '', name: row.name || '', website: row.website || '', final_url: null,
    status: 'error', ...emptyHits(), ad_signal: false, checked_at: new Date().toISOString() };
  if (!url) { rec.error = 'no website'; return rec; }
  const p = await ctx.newPage();
  const hits = emptyHits();
  p.on('request', r => { const k = classifyRequest(r.url()); if (k) hits[k]++; });
  try {
    await p.goto(url, { timeout: 30000, waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(opts.waitMs);
    await p.mouse.wheel(0, 2500).catch(() => {}); // some tags fire on scroll / interaction
    await p.waitForTimeout(2000);
    rec.final_url = p.url(); rec.status = 'ok';
  } catch (e) {
    rec.error = String(e.message || e).split('\n')[0].slice(0, 160);
    if (hits.meta_pixel + hits.google_ads > 0) rec.status = 'ok'; // partial load still fired tags
  } finally { await p.close().catch(() => {}); }
  Object.assign(rec, hits); rec.ad_signal = adSignal(hits);
  return rec;
}

async function main() {
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
  const IN = arg('in'), OUT = arg('out');
  if (!IN || !OUT) { console.error('usage: --in leads.csv --out pixels.jsonl [--concurrency 6]'); process.exit(1); }
  const opts = { waitMs: parseInt(arg('wait-ms', '7000'), 10) };
  const conc = parseInt(arg('concurrency', '6'), 10), limit = parseInt(arg('limit', '0'), 10);
  const done = new Set();
  if (fs.existsSync(OUT)) for (const l of fs.readFileSync(OUT, 'utf8').split('\n').filter(Boolean)) {
    try { const r = JSON.parse(l); done.add(r.place_id || r.website); } catch (e) {}
  }
  let rows = readCsv(IN).filter(r => r.website && !done.has(r.place_id || r.website));
  if (limit) rows = rows.slice(0, limit);
  console.error(`[pixel] ${rows.length} to check (${done.size} already done), concurrency ${conc}`);
  const { chromium } = require('playwright');
  let browser = await chromium.launch();
  const tally = { ok: 0, error: 0, ad_signal: 0, meta_pixel: 0, google_ads: 0 }; let i = 0, n = 0;
  const worker = async () => {
    let ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    let used = 0;
    while (i < rows.length) {
      const row = rows[i++];
      if (++used % 50 === 0) { await ctx.close().catch(() => {}); ctx = await browser.newContext({ ignoreHTTPSErrors: true }); }
      const rec = await checkSite(ctx, row, opts);
      fs.appendFileSync(OUT, JSON.stringify(rec) + '\n');
      tally[rec.status]++; n++;
      if (rec.ad_signal) tally.ad_signal++; if (rec.meta_pixel) tally.meta_pixel++; if (rec.google_ads) tally.google_ads++;
      if (n % 100 === 0) console.error(`[pixel] ${n}/${rows.length}`, JSON.stringify(tally));
    }
    await ctx.close().catch(() => {});
  };
  await Promise.all(Array.from({ length: conc }, worker));
  await browser.close();
  console.log(JSON.stringify({ checked: rows.length, ...tally }));
}

module.exports = { classifyRequest, adSignal, emptyHits, normUrl };
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
