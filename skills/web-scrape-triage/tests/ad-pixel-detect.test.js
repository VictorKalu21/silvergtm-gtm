#!/usr/bin/env node
/* Tests for ad-pixel-detect.js: request-URL classification (the whole signal) and the ad_signal rule.
 * URL shapes are the ones seen on westshorehome.com in the 2026-11-29 probe plus each network's
 * documented tag endpoints. */
const { classifyRequest, adSignal, emptyHits, normUrl } = require('../scripts/ad-pixel-detect.js');
let fails = 0;
const check = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fails++; };

check('meta pixel beacon', classifyRequest('https://www.facebook.com/tr/?id=123&ev=PageView') === 'meta_pixel');
check('meta fbevents.js', classifyRequest('https://connect.facebook.net/en_US/fbevents.js') === 'meta_pixel');
check('meta signals config', classifyRequest('https://connect.facebook.net/signals/config/123?v=2.9') === 'meta_pixel');
check('facebook like-button is NOT a pixel', classifyRequest('https://www.facebook.com/plugins/like.php?href=x') === null);
check('facebook page link is NOT a pixel', classifyRequest('https://www.facebook.com/trulyremodeling') === null);
check('google ads conversion', classifyRequest('https://googleads.g.doubleclick.net/pagead/viewthroughconversion/123/') === 'google_ads');
check('googleadservices', classifyRequest('https://www.googleadservices.com/pagead/conversion_async.js') === 'google_ads');
check('gtag AW- loader', classifyRequest('https://www.googletagmanager.com/gtag/js?id=AW-1234567') === 'google_ads');
check('gtag G- loader is analytics', classifyRequest('https://www.googletagmanager.com/gtag/js?id=G-ABC123') === 'ga');
check('GTM container is gtm, not ads', classifyRequest('https://www.googletagmanager.com/gtm.js?id=GTM-55RX6TF') === 'gtm');
check('GA4 collect', classifyRequest('https://region1.google-analytics.com/g/collect?v=2') === 'ga');
check('tiktok', classifyRequest('https://analytics.tiktok.com/i18n/pixel/events.js') === 'tiktok');
check('bing uet', classifyRequest('https://bat.bing.com/bat.js') === 'bing');
check('nextdoor = other_ads', classifyRequest('https://ads.nextdoor.com/public/pixel/ndp.js') === 'other_ads');
check('ordinary asset', classifyRequest('https://example.com/wp-content/theme.css') === null);

const h = emptyHits(); check('no hits -> no signal', adSignal(h) === false);
check('GA + GTM only -> no signal', adSignal({ ...h, ga: 3, gtm: 1 }) === false);
check('meta -> signal', adSignal({ ...h, meta_pixel: 1 }) === true);
check('google ads -> signal', adSignal({ ...h, google_ads: 2 }) === true);
check('LinkedIn/Nextdoor alone -> no signal (not homeowner lead-gen)', adSignal({ ...h, other_ads: 2 }) === false);

check('scheme-less website gets https', normUrl('www.abc.com') === 'https://www.abc.com');
check('empty website -> null', normUrl('') === null);

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
