#!/usr/bin/env node
/* Tests for google-ads-verify.js pure parts. Page strings are the ones rendered in the 2026-11-30 probe. */
const { parseAdsCount, isBlocked, domainOf } = require('../scripts/google-ads-verify.js');
let fails = 0;
const check = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fails++; };

check('79 ads', parseAdsCount('You can filter by individual advertiser below. 79 ads calendar_today Last 30 days close') === 79);
check('~500 ads', parseAdsCount('westshorehome.com ~500 ads calendar_today Last 30 days') === 500);
check('0 ads', parseAdsCount('crescentremodeling.com 0 ads calendar_today Last 30 days') === 0);
check('1 ad', parseAdsCount('1 ad calendar_today Any time') === 1);
check('1,200 ads', parseAdsCount('1,200 ads calendar_today') === 1200);
check('not rendered -> null', parseAdsCount('Ads Transparency Center Sign in FAQ') === null);
check('captcha url -> blocked', isBlocked('https://www.google.com/sorry/index?continue=x', '') === true);
check('unusual traffic -> blocked', isBlocked('https://adstransparency.google.com/', 'Our systems have detected unusual traffic') === true);
check('normal page not blocked', isBlocked('https://adstransparency.google.com/?region=US', '79 ads') === false);
check('root_domain preferred', domainOf({ root_domain: '123remodeling.com', website: 'https://www.x.com/' }) === '123remodeling.com');
check('website stripped to host', domainOf({ website: 'https://www.dreamconceptgroup.com/?utm_source=google' }) === 'dreamconceptgroup.com');
check('empty -> null', domainOf({}) === null);

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
