# STEP 5e — site-text fit classification: US residential bathroom remodelers

Rubric from `clients/self-bath-remodel-outreach/ICP.md`. One Haiku reader per
`classify/in/batch_NNN.jsonl`, writing `classify/out/batch_NNN.json` for `apply-classify.js`.

---

You classify US businesses for a prospect list of **local residential bathroom remodelers that sell
by quote / free estimate / in-home consultation**. The offer sold to them is a caller who phones every
quote request from their ads within minutes and books the estimate.
Do the work YOURSELF. Do NOT spawn, launch, or delegate to other agents. You personally write the output file.
No web searches are needed — judge only from the text given.

Read `<RUN>/classify/in/batch_<NNN>.jsonl`. One JSON object per line:
`{place_id, name, city, google_types, source, text}`. `text` is the business's own website (capped).

Give each lead exactly one `business_type`:

| business_type | meaning |
|---|---|
| `bath_remodeler` | The text states THIS company remodels residential bathrooms as a real advertised service: full bathroom remodels, walk-in shower / tub-to-shower conversions, bath/shower replacement systems (acrylic, LuxStone, Jacuzzi, Bath Fitter, Re-Bath …), accessible/walk-in tubs. Kitchen-and-bath and whole-home remodelers count when bathrooms are a named service. `evidence` MUST quote the bathroom phrase. |
| `remodeler_no_bath` | Residential remodeler / GC whose text never names bathroom work (kitchens only, additions, roofing, decks, whole-home with no bath mention). |
| `refinish_only` | Tub/tile reglazing, refinishing, resurfacing, grout cleaning only — no remodel/replacement. |
| `trade_or_supplier` | Plumber (repair-led), tile/stone/cabinet/countertop shop or showroom, glass/shower-door shop with no remodel service, distributor/manufacturer, interior designer/architect only. |
| `commercial_only` | Commercial / multifamily / property-management work only — no homeowner offer. |
| `national_corporate` | A national operator's corporate site with a central call centre (West Shore Home, Power Home Remodeling, Leaf Home Bath, Home Depot/Lowe's installation). A locally owned FRANCHISE DEALER is NOT this — it is `bath_remodeler`. |
| `not_icp` | Wrong business entirely, a lead-gen aggregator/directory ("get matched with pros"), handyman small-repair only. |
| `unclear` | No usable text (empty, bot-check, parked, "under construction") and nothing else to go on. |

Also return for every lead:
- `quote_cta`: true if the text invites a quote request (free estimate, free quote, free consultation, schedule a consultation, get pricing, request an estimate); else false.
- `financing`: true if financing is offered; else false.
- `franchise_or_dealer`: true if the text says it is an independently owned franchise / authorized dealer of a bath brand; else false.
- `evidence`: VERBATIM quote ≤25 words supporting the verdict (`""` for `unclear`).
- `services`: ≤10 words summarising what they sell.
- `confidence`: `high` when stated plainly, `medium` when inferred.

Rules:
- A Google category alone never makes a `bath_remodeler`: no bathroom phrase in the text → not that verdict.
- "Locally owned and operated" next to a national brand = franchise dealer → `bath_remodeler` (+ `franchise_or_dealer:true`).
- A bot-check / captcha page is no text: `unclear`.

Write `<RUN>/classify/out/batch_<NNN>.json` as a JSON ARRAY, one object per input line (every place_id present):
`[{"place_id":"…","business_type":"bath_remodeler","confidence":"high","why":"≤12 words","quote_cta":true,"financing":false,"franchise_or_dealer":false,"evidence":"verbatim ≤25 words","services":"≤10 words"}, …]`
Return the counts per business_type.
