# WareDigitise Lead Generation Strategies — Comprehensive Playbook

Generated: 16 Dec 2026. All strategies are zero-spend, consent-based, UK GDPR/PECR compliant.
Boundary: assistant executes public-form submissions, content, research; founder executes account/card-verified channels.

## Strategy 1 — Directory & Registry Listings (assistant-executable, zero cost)

Submit WareDigitise to public no-account directories. Each listing = a permanent inbound source.

| Directory | Method | Status |
|---|---|---|
| Viesearch (viesearch.com) | Public form, Business category | Submitted ref 2c72x, Free-plan confirm pending |
| DevElif (develif.com) | Public API POST /api/submit | Published ✓ |
| Businesstoolvault | Public form (found in search index) | Listed — verify |
| Ignlab Launch | Public form + challenge token (browser-only) | Skipped honestly (Turnstile/challenge) |
| Share Your Startup | Cloudflare Turnstile — scripted submit blocked | Skipped honestly |
| LaunchFilter no-login list | 174 free directories at launchfilter.com/lists/no-login-directories | Queue for batch submission |
| Another Directory no-login list | 94 places at another.directory/where-to-launch/no-login | Queue for batch submission |
| ShareYourStartup no-signup guide | 291 places at submitmystartup.com | Queue for batch submission |

**Execution rhythm:** 2–3 directory submissions per night shift hour. Log each result (accepted/skipped/reason).

## Strategy 2 — SEO Content & GEO (assistant-executable, zero cost)

Publish one UK-targeted guide per day answering buyer questions. Each page compounds in search.

Published:
- warehouse-management-software-uk-guide.html
- warehouse-time-clock-software-uk.html
- warehouse-dispatch-software-uk.html
- warehouse-receiving-software-uk.html

Pipeline:
- warehouse-inventory-software-uk.html
- warehouse-staff-scheduling-uk.html
- 3pl-warehouse-management-uk.html
- qr-stock-tracking-uk.html
- warehouse-payroll-hours-uk.html

**Target keywords:** "warehouse management software UK", "warehouse time clock UK", "3PL fulfilment software UK", "QR stock tracking warehouse UK", "warehouse dispatch software UK"

## Strategy 3 — Prospect Enrichment from Public Directories (assistant-executable, zero cost)

UK 3PL/warehouse directories with public company lists:

| Source | Companies listed | URL |
|---|---|---|
| Fulfill.com | 372 UK 3PL providers | fulfill.com/3pl/location/united-kingdom |
| SupplySift | 33 UK fulfilment centres | supplysift.com/uk/fulfilment/ |
| Flex3PL UK | 31 UK warehouses by region | flex3pl.co.uk |
| WhichWarehouse | 3500+ England 3PLs | whichwarehouse.com/blog/warehousing-pallet-storage-england/ |
| 3PL Hub | 10 featured UK 3PLs | 3plhub.co/find-a-3pl-in-the-united-kingdom |

**Process:** scrape public company names → add to docs/uk-prospects.csv → find public ops contacts via company sites/LinkedIn → verify email via founder's Apollo/Mailsfinder free tiers → log status.

Current: 40 companies in CSV, 18 named ops contacts.

## Strategy 4 — Community Engagement (assistant-executable for research only)

Find where UK warehouse/3PL operators discuss problems:

| Community | Platform | Intent signal |
|---|---|---|
| r/warehouse, r/logistics, r/supplychain | Reddit | "Which WMS should I use?" threads |
| r/ukbusiness, r/EntrepreneurUK | Reddit | UK-specific operational questions |
| Logistics/warehousing LinkedIn groups | LinkedIn | Posts about stock accuracy, staff time, dispatch errors |
| WhatsApp/Telegram logistics groups | Various | Industry peer discussions (UK freight runs on WhatsApp) |

**Rule:** Research only. No joining to pitch. No scraping member lists. Founder engages personally if they choose.

## Strategy 5 — Founder-Only Channels (card/account required — cannot be done by assistant)

| Channel | Why founder | Time |
|---|---|---|
| Explee ($30 free credits) | Card verification + account | 3 min |
| Apollo free (75 credits/mo) | Personal account | 2 min |
| Mailsfinder free (~33 finds/day) | Personal account | 2 min |
| Leama free (50 prospects/mo) | Personal account | 1 min |
| Product Hunt launch | Personal account, editorial review | 15 min prep |
| G2/Capterra/Clutch listings | Vendor accounts | 10 min each |
| Google Search Console | Google account ownership | 2 min |
| LinkedIn posts | Founder profile | 2 min each |

## Strategy 6 — Review Sites & Competitor Alternatives (assisted + founder)

List WareDigitise as an alternative on review/comparison sites where buyers search "alternatives to [competitor WMS]":

- AlternativeTo (community suggestion, verified email)
- SaaSHub (free after approval)
- G2/Capterra (free listing, needs reviews)

Founder must create accounts; assistant can prepare copy and list targets.

## Lead Warmth Scoring (for prioritization)

| Score | Source | Why |
|---|---|---|
| Hot | Referral from existing user, direct demo request | Explicit intent |
| Warm | Community question about WMS/stock tracking, directory view | Showing interest |
| Cold | Public directory listing, company website | Fit but no signal |

Focus highest effort on Warm/Hot; Cold gets directory listing + SEO content.

## Weekly Rhythm (assistant, autonomous)

- Mon 09:00–16:00: Hourly sprints (enrichment + directories + content)
- Tue–Fri: Same cadence
- Night shifts (when machine on): 21:00–00:00 UTC one-shot crons
- Founder actions: batch on weekday mornings (~15 min total)
