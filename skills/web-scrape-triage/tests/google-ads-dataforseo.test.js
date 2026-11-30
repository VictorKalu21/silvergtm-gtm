#!/usr/bin/env node
/* Tests for google-ads-dataforseo.js summarize(): shapes are the 2026-11-30 probe responses. */
const { summarize } = require('../scripts/google-ads-dataforseo.js');
let fails = 0;
const check = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fails++; };
const now = new Date('2026-11-30T18:00:00Z');
const item = (title, last) => ({ advertiser_id: 'AR1', title, first_shown: '2025-03-14 20:55:33 +00:00', last_shown: last });

const live = summarize({ status_code: 20000, cost: 0.002, result: [{ items: [item('123 REMODELING LLC', '2026-11-30 16:35:40 +00:00'), item('123REMODELING INC', '2026-11-30 16:05:51 +00:00')] }] }, now);
check('shown today -> live', live.status === 'live' && live.days_since_last_shown === 0);
check('advertiser names deduped and kept', live.advertisers === '123 REMODELING LLC; 123REMODELING INC');
check('count = items', live.ads_in_window === 2 && live.ads_capped === false);
const old = summarize({ status_code: 20000, cost: 0.002, result: [{ items: [item('X LLC', '2026-11-10 08:00:00 +00:00')] }] }, now);
check('shown 20 days ago -> recent', old.status === 'recent' && old.days_since_last_shown === 20);
const cap = summarize({ status_code: 20000, cost: 0.002, result: [{ items: Array.from({ length: 40 }, () => item('W', '2026-11-30 10:00:00 +00:00')) }] }, now);
check('40 items flagged as capped', cap.ads_capped === true);
const none = summarize({ status_code: 40102, status_message: 'No Search Results.', cost: 0.002 }, now);
check('40102 -> no_ads, still costed', none.status === 'no_ads' && none.cost === 0.002);
const err = summarize({ status_code: 40501, status_message: 'Invalid Field' }, now);
check('other code -> error', err.status === 'error' && /40501/.test(err.error));
check('missing task -> error', summarize(undefined, now).status === 'error');

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
