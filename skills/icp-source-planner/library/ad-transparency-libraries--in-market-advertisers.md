---
source: Ad-transparency libraries (LinkedIn Ad Library, Meta Ad Library, Google Ads Transparency, TikTok)
vertical: in-market / actively-advertising companies (buying-intent + competitor intel)
verdict: partial (LinkedIn = validated firsthand; Meta/Google/TikTok mechanics = TO-VERIFY)
last_validated: 2026-07-12
access: server-rendered HTML (LinkedIn, plain curl) + official API (Meta) — web-scrape-triage Tier 1 / Tier 0
dispatch: web-scrape-triage
cost_tier: free
---

# Ad-Transparency Libraries × In-Market Advertisers

Taxonomy **type 16**. The signal: a company *actively running ads* = budgeted + in-market. Ad-transparency
libraries are public by regulatory mandate (EU DSA + political-ad transparency), so they're a free, legally-clean
source class — the opposite side of the line from authenticated LinkedIn (Voyager = STOP). Two uses: (1) an
in-market **prospect signal**, (2) a **double-verify primitive** — confirm a firmographically-sourced list actually
advertises. Firmographic sourcing gives you *who could buy*; the ad library confirms *who's spending now*.

## LinkedIn Ad Library — VALIDATED firsthand (Silver GTM ABM engine, 2026-07)
- **Public, no login.** Plain `curl` + browser UA; data is server-rendered in the HTML.
- Search: `https://www.linkedin.com/ad-library/search?keyword=X&countryCode=us&dateOption=last-30-days`
- **KEY primitive:** `?accountOwner=<company name>` = **exact-advertiser filter** (returns only that advertiser's ads
  — the reliable verify). `keyword=` matches ad **text**, not advertiser identity → unreliable for company verify
  (e.g. "Team Cymru" returned Welsh "Cymru" businesses).
- Card fields: advertiser name in a `font-bold leading-[20px]` div; ad copy in `commentary__content`; ad links
  `/ad-library/detail/{id}`; the LinkedIn company URL is on the detail page.
- Pagination: `paginationToken` did NOT advance in testing — page-1 (~24 ads) was enough per advertiser.
- **Rate limit:** ~429 after 3–4 rapid hits → space 3–4s + backoff.
- **Proven result:** 158 firmographically-qualified ABM companies → **121 confirmed running live ads** via
  `accountOwner` verify (30 no, 7 name-mismatch). Scripts were /tmp parse.js + verify.js (background).

## Meta Ad Library — web UI method VALIDATED 2026-11-29 (`web-scrape-triage/scripts/meta-adlib-verify.js`), throttled
- API 500s without a token; plain curl of the UI gets a JS challenge (403); **headless Chromium clears it**.
- Keyword search matches AD TEXT, not the advertiser — cannot verify a business by name. The search box typeahead lists
  ADVERTISERS: type the name, skip the quoted first option, click the best match → `view_all_page_id=<id>` → reload that URL
  and read "~N results" / "No ads match". Facebook page profiles are login-walled from a datacentre egress.
- **Rate limit:** throttling arrives as "Rate limit exceeded" inside the GraphQL reply and the page renders "No ads match" —
  a false zero. The script watches GraphQL replies and confirms zeros with a second load. From this container, after ~20
  probes, a single check did not complete in 10 min of backoffs. Run from a residential IP or as a slow overnight label only.
- Free pre-filter that needs no Meta at all: `ad-pixel-detect.js` (Meta Pixel / Google Ads tag on the rendered site).
- **Official API — still TO-VERIFY:** web UI `facebook.com/ads/library`; official **Ad Library API** at `facebook.com/ads/library/api`.
- **Unverified mechanics:** exact token/access requirements; whether *general commercial* ads are API-queryable
  without political-ad ID verification (historically the API skewed to political/issue/housing-employment-credit;
  EU DSA widened coverage). Confirm before relying on it. Meta ID/verification may gate the API.

## Google Ads Transparency Center — web UI method VALIDATED 2026-11-30 (`web-scrape-triage/scripts/google-ads-verify.js`)
- RPC via curl → 302 to google.com/sorry (captcha). Headless Chromium loads the UI; the URL takes the DOMAIN:
  `?region=US&domain=<domain>&preset-date=Last+30+days` → "<N> ads" across every advertiser account pointing at it.
  Domain match avoids same-name errors. preset-date changes the count (7 any-time → 5 last-30-days on one probe).
- Datacentre egress gets the captcha after ~30 page loads, and a residential IP got it too (2026-11-30).
- **Use DataForSEO instead** (`google-ads-dataforseo.js`): `ads_search` with `target=<bare domain>`, $0.002/call, returns
  advertiser name + first/last_shown per ad. 409 domains = $0.82; all-time recheck of the no-ads set = $0.43.

## Google Ads Transparency Center (older notes)
- Web UI: `adstransparency.google.com` — search ads by advertiser + region + format. API access unclear; likely
  UI/scrape only. To-verify: query grammar, whether advertiser→ad list is enumerable.

## TikTok Commercial Content Library — TO-VERIFY
- `library.tiktok.com` — EU-DSA-mandated ad library with a research API for EU ads. To-verify: access, scope, non-EU coverage.

## Fields / coverage
Advertiser name + (usually) a link to the advertiser's platform page → company. Ad **creative/copy** (personalization
gold). Dates, format, sometimes spend/impression bands (political only). NO firmographics, NO domain → enrich
(name→domain per R4) + Apollo for people.

## Method (the double-verify play, reusable)
1. Firmographic-source a candidate list (Apollo: title + tech-stack, or any type-1..14 source).
2. For each company, hit the ad library's exact-advertiser filter (LinkedIn `?accountOwner=`) → keep only those
   with live ads = confirmed in-market. 3. Pull a sample of their live creative for personalization.

## Restrictions / line
Public/regulatory-mandated = free & clean (logged-out). Rate-limit + space requests. This is the STOP-safe side —
the *authenticated* LinkedIn (feed/Voyager) is the other side; don't cross it.

## Gotchas
- LinkedIn `keyword=` matches ad text, not advertiser → use `accountOwner` for company verify.
- Meta API ≠ "all ads free" — verify the commercial-ad access path before promising it to a client.
- Name→domain still required downstream (R4).

## Runs
- 2026-07-11/12 — Silver GTM ABM engine — 121/158 companies confirmed running live LinkedIn ads (`adlib_verified.csv`). LinkedIn method validated; Meta/Google/TikTok not yet run.
