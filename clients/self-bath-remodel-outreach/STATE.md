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
| Meta Ad Library live-ads label (run on operator's machine 2026-11-30 via `meta-ad-check-local-prompt.md`) | **68 active** · 165 no_active_ads · 174 no_advertiser_match · 2 error → `us-bath-remodelers-qualified-with-fb.csv` |

Of the 409: Google Ads tag 344, Meta Pixel 203, financing 128, franchise dealers 8, +40 sibling Maps locations sharing a
domain. 98 have no address on Maps (service-area) — metro assigned from lat/long.

Next: owner-finding on the 409 (STEP 6) when the operator says go. Not started: owner-finding (`owner-prompt.md` ready), emails, verification — no credits without an explicit go.
No-website track (1,202) parked: cannot carry a pixel; revisit if Meta Ad Library access recovers.

## Gotchas found on this run
- In this container, Node `https` to scraper.tech WITHOUT `NODE_USE_ENV_PROXY=1` returns **HTTP 200 with 0 rows**
  (silent). Every engine command here runs with `NODE_USE_ENV_PROXY=1` (IMPROVEMENTS.md).
- Meta Ad Library: keyword search matches ad TEXT not advertiser; advertiser typeahead → `view_all_page_id` works;
  throttling renders as "No ads match" (detected in `meta-adlib-verify.js`).

## Meta Ad Library results (2026-11-30, residential IP)
- 68 of 409 have Facebook/Instagram ads live (Atlanta 16, Phoenix 16, Houston 15, Tampa 12, Charlotte 9); median 6 active ads.
- 49 of the 68 also carry a Meta Pixel; 19 run Meta ads with no pixel the site check saw.
- Top counts are regional multi-market operators (Premier Home Pros ~1,500, Expo ~650, Improveit ~540, New Bath Today ~260,
  USA Showers ~170, Joyce ~140): likely have in-house call centres; weaker fit for a speed-to-lead offer than the 5–50 ad tier.
- The cloud egress could not run this check (throttled); a residential IP ran all 409 in one pass. Use the local prompt next time.

## Owner-finding on the 68 live Facebook advertisers (2026-11-30) → `fb-active-68-owners.csv`
- Rung 2 (Haiku read of site text): 9 of 68 named (13%) — sites mostly name nobody or first names only.
- Rung 3 (Haiku web search, BBB-first): +28 of 59 → **37 of 68 named (54%)**, 36 owner-level; entity checked per lead.
- Emails, on-site only (operator: "email should be from the site"): 45 of 68 have one — 28 generic (info@/office@),
  8 other company addresses, 9 sister-domain mailboxes printed on the site; **0 personal owner addresses on-site**.
  23 have none. Name + email: 21 · name only: 16 · email only: 24 · neither: 7. 18 rows flagged needs_review.
- Not verified (no credits spent). Next if wanted: verify the 45 (MillionVerifier → BounceBan), then the other 341.

## 2026-11-30 (cont.) — verify, owners on the other 341, Google Ads check → `us-bath-remodelers-409-master.csv`
- **Verify (68 list):** MillionVerifier's key is NOT injected by this container's proxy (`apikey_not_found` /
  `No apikey specified` on every form); BounceBan is. Ran BounceBan-only (`owner/bounceban68.jsonl`): of 45 on-site
  emails, 42 deliverable (17 of them on catch-all domains), 2 risky, 1 undeliverable. 46 BounceBan credits.
- **Owners on 341:** site read 59 named (17%); web-search sweep named 12 more before the **200-WebSearch-per-turn
  budget** (shared by all subagents in a turn) ran out — most of the 282 queued were never searched (written `[]`).
  71 of 341 named so far. Next: rerun the sweep on the unnamed in tranches of ≤90 leads per turn (~2 searches each).
  Some sweep evidence is the search tool's summary, not a verbatim snippet → flagged `name from web search`.
- **Google Ads Transparency:** new `web-scrape-triage/scripts/google-ads-verify.js` (domain in URL, last-30-days
  count; test passes). curl → google.com/sorry captcha 3/3; headless Chromium works for ~30 checks then captcha
  (5 blocked in a row). 35 checked: 15 active. Full run handed to the operator's machine via
  `google-ad-check-local-prompt.md` (same pattern as the Meta check).
- Master file priority: 1 = FB+Google live (4 so far), 2 = FB only (64), 3 = Google only (11), 4 = rest (330).
  108 of 409 named, 302 with an on-site email, 81 with both.

## Google ads via DataForSEO (2026-11-30) — replaces the captcha'd page check
- Google's own Transparency page captcha'd the datacentre egress AND the operator's home connection. DataForSEO
  `serp/google/ads_search/live/advanced` with `target=<domain>`: $0.002/call (list price, not the 3x SERP markup).
  New `web-scrape-triage/scripts/google-ads-dataforseo.js` + test. Login saved as an environment network secret.
- 409 × last-30-days = $0.818: **171 live** (shown ≤3 days ago), 23 shown earlier in the 30 days, 215 none.
  215 × all-time = $0.43: 25 last ran 31–90 days ago, 40 ran 91–365 days ago, **150 never advertised on Google**.
- Cross-check vs the 28 page-checked domains: 24 agree; 4 differ because Google's UI "Last 30 days" counted ads whose
  last_shown was ~6–7 weeks old (DataForSEO filters on last_shown). `www.` in the target returns nothing: use the bare domain.
- Master priority now: 1 FB+Google live 36 · 2 FB only 32 · 3 Google live only 135 · 4 Google in last 90d 38 · 5 rest 168.
- Total DataForSEO spend this run: ~$1.27 (balance was $8.66).

## Ad-runners list (2026-11-30) → `running-ads-fb-or-google.csv` (203 = FB live or Google live)
- Platforms: Facebook + Google 36 · Facebook only 32 · Google only 135.
- Owner sweep on the 102 unnamed ad-runners (6 agents × ≤33 searches, under the 200/turn budget): 56 named, most from
  state business filings / BBB via search summaries (low confidence, flagged). The 31 unnamed from the 68 list were
  already fully searched and were not re-run.
- BounceBan on the 99 unverified ad-runner emails: 92 deliverable, 4 risky, 3+1 undeliverable (99 credits).
- Result: 126 of 203 named · 133 sendable emails (all on-site, mostly info@/office@) · 79 with owner + sendable email ·
  23 with neither (phone only).
