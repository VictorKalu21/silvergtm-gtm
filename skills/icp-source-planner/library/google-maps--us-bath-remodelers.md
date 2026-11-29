---
source: Google Maps (scraper.tech searchmaps) + rendered-site ad-pixel check
vertical: US residential bathroom remodelers that run paid ads and sell by free quote (speed-to-lead offer)
verdict: validated
last_validated: 2026-11-29
access: google-maps-scrape engine + web-scrape-triage ad-pixel-detect.js (headless Chromium, network requests)
dispatch: google-maps-scrape
cost_tier: free
---

# Google Maps × US residential bathroom remodelers

**Coverage:** 5 metros (Houston, Tampa Bay, Phoenix, Atlanta, Charlotte), 26 anchors × 6 queries = 156 tiles →
9,229 universe → 4,637 in-ICP in footprint → 3,171 distinct websites (+1,202 no website). ~80–95 passing
businesses per large metro, ~45 for Charlotte.
**Fields:** name, phone, website, google_types, rating/reviews, lat/long = can; street address = partial
(98 of 409 survivors are service-area businesses with blank address/city — use lat/long for metro); owner = can't (STEP 6).
**Fill rates:** website 68% of in-ICP rows; on-site email 1,954 of 3,171 sites (62%); ad tag 871 of 2,995 loaded sites (29%).
**Restrictions:** none on Maps beyond credits. Meta Ad Library throttles datacentre egress hard (see gotchas).
**Method:**
1. Categories Bathroom remodeler / Kitchen remodeler / Remodeler + keyword rows ("bathroom remodeling company",
   "walk-in shower installation", "tub to shower conversion"); deny supply/showroom/plumber/handyman types and
   national corporates by name (config: `clients/self-bath-remodel-outreach/self-bath-remodel-config.json`).
2. collapse-domains → `ad-pixel-detect.js` on every website (rendered load; Meta Pixel or Google Ads tag = keep).
   Raw HTML grep misses GTM-loaded tags — must be network requests.
3. Haiku site-text classify on tag-positive sites only (`classify-prompt.md` in the run folder): keep
   `bath_remodeler` with `quote_cta:true`.
**Funnel (2026-11-29):** 871 tag-positive → 525 bath_remodeler → **409 with a free-quote CTA**. Drops: trade/supplier 141,
remodeler_no_bath 86, unclear 41, refinish_only 37, not_icp 22, national_corporate 15, commercial 4; 116 bath remodelers had no quote CTA.
Of the 409: Google Ads tag 344, Meta Pixel 203, financing 128, franchise dealers only 8 (Jacuzzi Bath Remodel 3,
Luxury Bath 2, Bath Planet 1, Granite Transformations 1) — the vertical is overwhelmingly independents.
**Cost actuals:** Maps credits for 156 tiles (paginated ≤6 pages); pixel check ~0.8 sites/s at concurrency 6 (~65 min / 3,171);
classify 15 Haiku batches × 60, ~5 min wall.
**Gotchas:**
- Node https needs `NODE_USE_ENV_PROXY=1` in the proxied container or scraper.tech returns 200 with 0 rows.
- Maps "Bathroom remodeler" is polluted with tile/cabinet/countertop shops and showrooms (trade_or_supplier was the
  biggest drop even after the type deny) — the site-text classify is required, not optional.
- Meta Ad Library cannot be the filter from this egress: a single-business check did not finish in 10 min (rate limited
  through 3 backoffs). Use the pixel as the filter, the library as a later label from a residential IP.
**Runs:** 2026-11-29 — self-bath-remodel-outreach (operator's own outreach) — 409 pass-all — owner-finding not started.
