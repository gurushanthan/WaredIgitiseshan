# Apollo + Mailsfinder Search Recipes — Paste-Ready (Founder, ~10 min)

Builds a verified UK contact list from the 40 companies in `docs/uk-prospects.csv`
(18 Priority A → 16 B → 6 C). Both tools are free without a card. Export CSVs to
`docs/leads-apollo.csv` / `docs/leads-mailsfinder.csv`; never email a guessed or
unverified address.

## Recipe 1 — Apollo (free: 75 credits/mo, 2 sequences, Gmail sending only)
1. Search → People. Filters:
   - Location: United Kingdom
   - Industry: Transportation/Trucking/Railroad, Logistics & Supply Chain, Wholesale
   - Company size: 11–50, 51–200, 201–500 (run 51–200 first)
   - Job titles: Operations Director, Director of Operations, Warehouse Manager,
     Head of Operations, Head of Warehousing, Logistics Manager
   - Seniority: Director, Manager, Senior
2. Company-name shortcut (fastest): search each Priority A company from the CSV
   one by one and reveal the Ops Director / Warehouse Manager email. 1 credit
   per email reveal; 8 per phone — emails only.
3. Already-named public contacts to verify first (9): Adam Kenny (Kammac),
   Steve Rich (Creed), Jon Dunell (GBA), Andy Taylor (Expect), Lewis Madden
   (Romac), Michael Murphy (J&J), Mark Murphy (Thomas Ridley), Ian Evans
   (Harlech), Philip Mehaffey (Henderson).
4. Export the list with: name, title, company, verified email. Dedupe against
   `docs/uk-prospects.csv` statuses before any outreach.

## Recipe 2 — Mailsfinder (free: 100 credits/day, 3 per found email ≈ 33/day)
1. Finder → Company domain search for Priority B companies not covered by Apollo.
2. Pattern fallback (only where the tool returns nothing): try
   `firstname.lastname@domain` / `firstname@domain` patterns the tool suggests,
   then **verify** — unverified guesses never get mailed.
3. Daily rhythm: ~33 finds/day → all 40 companies covered in ~2 days alongside
   Apollo's 75/month.

## Recipe 3 — Leama (free: 50 prospect credits/mo, research only)
1. Scan `waredigitise.com`; ICP = UK 3PL/wholesale, 11–500 staff, Ops/Warehouse leaders.
2. Schedule overnight delivery; review fit scores + openers each morning; add
   net-new companies to `docs/uk-prospects.csv` as Priority B with source noted.

## Sending rules (unchanged)
- Explee (their mailboxes, $30 free test) or LinkedIn first — never bulk cold
  mail from `waredigitise.com`. Relevant B2B only, sender identified, opt-out
  honoured instantly, replies logged in `docs/WORKLOG.md` same day.
