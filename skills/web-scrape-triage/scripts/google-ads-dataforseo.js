#!/usr/bin/env node
/*
 * google-ads-dataforseo.js :: is THIS business's website advertised on Google right now? (paid, captcha-free)
 *
 * Why: Google's own Ads Transparency page (google-ads-verify.js) serves a captcha after ~30 loads from a datacentre
 * egress AND from the operator's home connection (2026-11-30). DataForSEO resells the same Transparency data.
 *
 * Probe 2026-11-30 (3 calls, $0.002 each, live mode):
 *   POST https://api.dataforseo.com/v3/serp/google/ads_search/live/advanced
 *   [{"target":"<domain>","location_code":2840,"date_from":"YYYY-MM-DD","date_to":"YYYY-MM-DD"}]
 *   westshorehome.com -> 40 items (page cap), last_shown today · 123remodeling.com -> 12 items, 2 advertiser ids,
 *   last_shown today · crescentremodeling.com -> status 40102 "No Search Results" (= no ads; still billed $0.002).
 *   Each item: advertiser_id, title (advertiser legal name), first_shown, last_shown.
 *   No date_from/date_to = all time: a 30-day no_ads domain can still return older ads (uniquebuilderstexas.com: 23,
 *   last shown 2026-10-14). Google's own UI 'Last 30 days' counted those 23; DataForSEO filters by last_shown.
 *   Auth: Basic (DataForSEO login:password). In the cloud container the proxy injects it; pass any placeholder.
 *
 * Output JSONL, resumable: {place_id, name, domain, status, ads_in_window, ads_capped, advertisers,
 *   last_shown, days_since_last_shown, cost, checked_at}
 *   status = live (an ad shown within --live-days, default 3) | recent (shown in the window, not lately)
 *          | no_ads | error
 * Usage: NODE_USE_ENV_PROXY=1 node google-ads-dataforseo.js --in leads.csv --out gads_dfs.jsonl
 *          [--days 30 | --days 0 = no date filter, all-time] [--live-days 3] [--concurrency 4] [--max-cost 2] [--limit N]
 */
const fs = require('fs');
const { readCsv } = require('./meta-adlib-verify.js');
const { domainOf } = require('./google-ads-verify.js');

const PAGE_CAP = 40; // one ads_search page returns at most 40 items
function summarize(task, now = new Date(), liveDays = 3) {
  const out = { status: 'error', ads_in_window: 0, ads_capped: false, advertisers: '', last_shown: null, days_since_last_shown: null, cost: task && task.cost || 0 };
  if (!task) return out;
  if (task.status_code === 40102) { out.status = 'no_ads'; return out; }
  if (task.status_code !== 20000) { out.error = `${task.status_code} ${task.status_message}`; return out; }
  const items = ((task.result || [])[0] || {}).items || [];
  if (!items.length) { out.status = 'no_ads'; return out; }
  out.ads_in_window = items.length; out.ads_capped = items.length >= PAGE_CAP;
  out.advertisers = [...new Set(items.map(i => i.title).filter(Boolean))].join('; ');
  const last = items.map(i => Date.parse(String(i.last_shown || '').replace(' +00:00', 'Z').replace(' ', 'T'))).filter(Number.isFinite);
  if (last.length) {
    const max = Math.max(...last);
    out.last_shown = new Date(max).toISOString();
    out.days_since_last_shown = Math.floor((now - max) / 86400000);
  }
  out.status = out.days_since_last_shown !== null && out.days_since_last_shown <= liveDays ? 'live' : 'recent';
  return out;
}
const ymd = d => d.toISOString().slice(0, 10);

async function main() {
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
  const IN = arg('in'), OUT = arg('out');
  if (!IN || !OUT) { console.error('usage: --in leads.csv --out gads_dfs.jsonl [--max-cost 2]'); process.exit(1); }
  const days = parseInt(arg('days', '30'), 10), liveDays = parseInt(arg('live-days', '3'), 10);
  const conc = parseInt(arg('concurrency', '4'), 10), limit = parseInt(arg('limit', '0'), 10), maxCost = parseFloat(arg('max-cost', '2'));
  const auth = 'Basic ' + Buffer.from(`${process.env.DATAFORSEO_LOGIN || 'proxy-injected'}:${process.env.DATAFORSEO_PASSWORD || 'proxy-injected'}`).toString('base64');
  const done = new Set(); let spent = 0;
  if (fs.existsSync(OUT)) for (const l of fs.readFileSync(OUT, 'utf8').split('\n').filter(Boolean)) {
    try { const r = JSON.parse(l); spent += r.cost || 0; if (r.status !== 'error') done.add(r.place_id || r.domain); } catch (e) {}
  }
  let rows = readCsv(IN).filter(r => domainOf(r) && !done.has(r.place_id || domainOf(r)));
  if (limit) rows = rows.slice(0, limit);
  const now = new Date(), from = ymd(new Date(now - days * 86400000)), to = ymd(now);
  console.error(`[dfs] ${rows.length} to check (${done.size} done, $${spent.toFixed(3)} spent so far), cap $${maxCost}`);
  const tally = {}; let i = 0;
  const worker = async () => {
    while (i < rows.length) {
      if (spent >= maxCost) { console.error(`[dfs] --max-cost $${maxCost} reached; stopping (rerun resumes)`); i = rows.length; break; }
      const row = rows[i++], domain = domainOf(row);
      let task;
      try {
        const res = await fetch('https://api.dataforseo.com/v3/serp/google/ads_search/live/advanced', {
          method: 'POST', headers: { Authorization: auth, 'content-type': 'application/json' },
          body: JSON.stringify([days > 0 ? { target: domain, location_code: 2840, date_from: from, date_to: to } : { target: domain, location_code: 2840 }]) });
        task = ((await res.json()).tasks || [])[0];
      } catch (e) { task = { status_code: -1, status_message: String(e.message || e) }; }
      const s = summarize(task, now, liveDays);
      spent += s.cost;
      const rec = { place_id: row.place_id || '', name: row.name || row.business_name || '', domain, ...s, checked_at: new Date().toISOString() };
      fs.appendFileSync(OUT, JSON.stringify(rec) + '\n');
      tally[rec.status] = (tally[rec.status] || 0) + 1;
    }
  };
  await Promise.all(Array.from({ length: conc }, worker));
  console.log(JSON.stringify({ ...tally, spent_usd: +spent.toFixed(4) }));
}

module.exports = { summarize };
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
