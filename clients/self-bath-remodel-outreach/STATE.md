# self-bath-remodel-outreach — state

**Owner:** operator's own job-seeking outreach (not a Silver GTM client) · **Vertical:** US residential bathroom
remodelers · **Offer:** speed-to-lead calling of ad quote requests (`ICP.md`) · **Opened:** 2026-11-29

## Current run — `2026-11-29_us-bath-remodel-starter/` (FILTERS DONE — owner-finding not started)
Starting set, 5 metros (Houston, Tampa Bay, Phoenix, Atlanta, Charlotte), 26 anchors x 6 queries = 156 tiles.
Operator decisions 2026-11-29: Maps as the list (google-maps-scrape), **no review floor**, ad check is a filter,
**ad-pixel check is the PRIMARY ad filter** (Meta Ad Library rate-limits this egress; it runs only on the
pixel-positive subset to label "ads live now").

Funnel so far:
| step | rows |
|---|---|
| Maps universe (COVERAGE COMPLETE, 1 heal pass) | 9,229 |
| qualify rules (drops: not_in_icp 2,386 · off_icp_type 670 · name_deny 73) | 6,100 |
| footprint gate (1,788 far from hubs, 15 wrong state) | 4,297 |
| + keyword rows recovered by name (bath/shower/remodel/renovat/kitchen), in footprint | +340 → 4,637 |
| dedupe (first run for this client, ref files 0 = valid) | 4,637 |
| collapse domains → distinct websites / no-website track | 3,171 / 1,202 |
| ad-pixel check (Meta Pixel or Google Ads tag) — 2,995 loaded, 176 failed | 871 (Meta 422 · Google Ads 754) |
| site-text classify → bath_remodeler | 525 (trade/supplier 141 · no_bath 86 · unclear 41 · refinish 37 · not_icp 22 · national 15 · commercial 4) |
| **+ free-quote CTA = PASS ALL** (`leads_pass_all.csv`) | **409** (Houston 94 · Tampa 95 · Atlanta 93 · Phoenix 81 · Charlotte 46) |
| Meta Ad Library live-ads label | BLOCKED — egress throttled (1 check > 10 min); run from a residential IP later |

Of the 409: Google Ads tag 344, Meta Pixel 203, financing 128, franchise dealers 8, +40 sibling Maps locations sharing a
domain. 98 have no address on Maps (service-area) — metro assigned from lat/long.

Next: owner-finding on the 409 (STEP 6) when the operator says go. Not started: owner-finding (`owner-prompt.md` ready), emails, verification — no credits without an explicit go.
No-website track (1,202) parked: cannot carry a pixel; revisit if Meta Ad Library access recovers.

## Gotchas found on this run
- In this container, Node `https` to scraper.tech WITHOUT `NODE_USE_ENV_PROXY=1` returns **HTTP 200 with 0 rows**
  (silent). Every engine command here runs with `NODE_USE_ENV_PROXY=1` (IMPROVEMENTS.md).
- Meta Ad Library: keyword search matches ad TEXT not advertiser; advertiser typeahead → `view_all_page_id` works;
  throttling renders as "No ads match" (detected in `meta-adlib-verify.js`).
