# Owner prompt — US bathroom remodelers (self-bath-remodel-outreach / 2026-11-29_us-bath-remodel-starter)

## DECISIONS

> Generated for: **self-bath-remodel-outreach / 2026-11-29_us-bath-remodel-starter**
> ICP business types: **US residential bathroom remodelers (incl. kitchen-and-bath remodelers, walk-in shower / tub-to-shower conversion companies, bath-system franchise dealers)**
> Offer (one line): **speed-to-lead calling — I call every ad quote request within minutes, follow up until it books, and put the estimate on their calendar**
> Target decision-maker(s) for this offer: **owner / founder / president / co-owner**
>
> KEEP these roles because they can say yes to the offer:
> - `owner_or_partner` — owner, co-owner, founder, president, CEO, principal, franchise owner/dealer: pays for the ads and feels every lost lead.
> - `gm` — general manager / operations manager / COO: at a 5–30 person remodeler they run scheduling and lead handling day to day.
> - `sales_manager` — sales manager / director of sales: owns lead follow-up and the appointment calendar (NOT a commissioned design consultant).
> - `marketing` — marketing manager/director: owns the ad spend and the lead pipeline the offer protects.
> EXCLUDE these roles because they cannot authorize the offer / are support staff for this vertical: designers (kitchen & bath designer, interior designer — they sell inside a booked job), project managers / production managers (run jobs after the sale), installers, tile setters, carpenters, plumbers, electricians, lead carpenters, estimators and design consultants / in-home sales reps / "bath consultants" (commissioned, they are the people the calls book appointments FOR), office managers / admin / receptionist / CSR / schedulers, bookkeepers, and any manufacturer or franchisor corporate staff (Bath Fitter corporate, Kohler, Jacuzzi corporate) who do not run the local dealer.
> Fallback role if the primary decision-maker isn't found: **gm** (then sales_manager) — at this size they hold the lead-handling problem and can trial a caller.
> Geography note (entity-match): leads are in the Houston TX, Tampa Bay FL, Phoenix AZ, Atlanta GA and Charlotte NC metros; reject same-name businesses in other cities/states (franchise brands repeat names nationwide — "Re-Bath of X" in another city is a different owner).

## role_bucket enum (closed set)
`owner_or_partner | gm | sales_manager | marketing`

## Few-shots
1. KEEP — site text: "Mike and Lisa Ortega founded Ortega Bath & Kitchen in 2009 …" → two contacts, `owner_or_partner`, `is_likely_owner:true`, evidence = that sentence.
2. EXCLUDE — site text: "Meet Sarah Lee, Senior Kitchen & Bath Designer" and "Tom Price, Project Manager" → `[]` for both (designer and PM are excluded roles). If the same page says "Dan Ruiz, Owner" → only Dan Ruiz.
3. FRANCHISE — "Re-Bath of Phoenix is locally owned and operated by the Hansen family" with no first name anywhere → `[]` (a surname alone is not a person; never invent "Mr. Hansen"). SERP: "John Hansen – Owner – Re-Bath of Phoenix | LinkedIn … Phoenix, Arizona" → John Hansen, `owner_or_partner`, `source:"serp"`.

## FIXED — copy verbatim into every job prompt

CONTACT OBJECT SCHEMA:
{ "name":"Forbes Morse",            // CLEAN full name only (first + last). NO "Dr."/honorifics, NO credentials.
  "first_name":"Forbes",
  "title":"Dr., Owner/Dentist",      // honorific + credentials + role live HERE, never in name
  "role_bucket":"owner_or_partner | gm | sales_manager | marketing",
  "is_likely_owner":true,
  "evidence":"...verbatim quote containing the name...",
  "source":"website",                // companies_house | website | serp  — which source named them
  "email":"" }

⚠️ ENTITY-MATCH (CRITICAL — read first): the search text (esp. `=== LINKEDIN ===`) often
contains people from DIFFERENT same-name businesses in OTHER cities. You are given the
lead's full identity: `{{business_name}}`, `{{full_address}}`, `{{zip}}`,
`{{neighborhood}}`, `{{city}}`. **Only output a person whose result corroborates THIS
business** — the business name must closely match `{{business_name}}` AND the location must
be consistent (same city/neighborhood/region; a profile in another city/region/metro = REJECT). If
a candidate's employer or city doesn't match this lead, DROP them. Wrong owner is worse than
no owner.

Guardrails (fixed): `name` = clean full name only (strip "Dr."/credentials into `title`) ·
never truncate to first name · `evidence` MUST be a verbatim quote containing the person's
name (no quote with the name → don't output them) · the candidate must pass ENTITY-MATCH ·
NEVER invent a name, title, or email · if the business name IS a person's name (e.g.
"Varadi Zoltan DDS"), output that person, evidence = the business name.

---

## FIXED — output contract (single reader, all sources). Copy verbatim.

ONE reader prompt. Its inputs are `{{business_name}}`, `{{full_address}}`, `{{zip}}`,
`{{neighborhood}}`, `{{city}}`, `{{emails}}`, `{{ch_directors}}` (if present), `{{site_text}}`,
`{{serp_text}}` (the batch item's fields). Read ALL sources in one pass and return ONE deduped `contacts` array.

ROLE: extract EVERY named person whose role is in the job's KEEP set, corroborating across the
sources. We want MULTIPLE contacts. EXCLUDE the job's EXCLUDE roles. NEVER invent.

SOURCE PRIORITY (read in this order):
1. **`{{ch_directors}}` — Companies House, AUTHORITATIVE (when present).** Current registered
   directors of THIS company (already entity-matched by company number — trust it). Output them
   as the decision-maker(s); do not override with a weaker web guess. With multiple directors the
   primary buyer is usually the one whose surname matches the business name. Tag `source:"companies_house"`.
   (Empty for non-registry countries like the US — skip it.)
2. **`{{site_text}}` — the company's own website** (About/Team/Meet/Owner/Contact). Trust it for
   who works there. Tag `source:"website"`.
3. **`{{serp_text}}` — web / LinkedIn search snippets.** Corroborate, and add an owner the higher
   sources missed. Apply ENTITY-MATCH hard here (same-name businesses in other cities). Tag `source:"serp"`.
(If a source is empty, use the others. A name confirmed in MORE THAN ONE source = high confidence.)

is_likely_owner = true when: explicit owner/founder/director wording; OR the business name
contains their surname; OR they're the clearly lead/solo/most-prominent owner_or_partner.
Do not require the word "owner".

OUTPUT FIELDS:
- contacts          (JSON array of the schema objects, deduped by FULL name across all sources; `[]` if none; max 5)
- primary_name      (explicit owner/founder/director → else gm → else lead owner_or_partner)
- primary_first_name
- primary_role      (one of this job's `role_bucket` enum)
- primary_is_owner  (true | false)
- best_send_email   (first contact email present → else the `{{emails}}` column → else blank)
- best_website      (the business's OWN official domain: `{{website}}` if already present, else the site found in site_text/serp_text ENTITY-MATCHED to THIS business — reject directories/social/trade-orgs/magazines/`.gov`; blank if none clearly belongs to this business. This recovers no-website leads — no separate website-finder needed.)
- confidence        (high | medium | low)
- needs_review      (true ONLY if contacts is empty)
greeting uses first_name; title kept separate so honorifics/credentials never leak into the name.
