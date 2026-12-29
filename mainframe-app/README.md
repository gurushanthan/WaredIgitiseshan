# WareDigitise workspace app

Warehouse stock-tracking workspace for independent UK warehouses running one busy site:
QR-labelled receiving, live stock visibility, processing and dispatch tracking,
replacing paper and spreadsheets.

## Stack

- React + TypeScript + Vite front end (`src/`)
- Node.js API server (`server.mjs`, Node >= 22.13 — see `.nvmrc`)
- SQLite database created by the server at runtime

## Run locally

```bash
npm ci
npm run dev
```

Other scripts:

```bash
npm run lint    # oxlint
npm run build   # type-check + production build
npm test        # build + server auth tests
npm run api     # API server only
```

Copy `.env.example` to `.env` for local configuration. Never commit `.env`
or real credentials.

## Notes

- The public sample workspace (`/app/?sample=1`) is read-only example data.
  Sample data loaded from the Overview is clearly labelled “sample” and can be
  deleted from Receiving when you are ready for live stock.
- Pilot workflow customisation covers fields, stages, labels, roles and
  dashboard views configured during setup. New modules or third-party
  integrations are scoped separately.

## Production configuration

Required server/Worker secrets (never commit values):

- `WAREDIGITISE_AUTH_SECRET` — 32+ random characters; HMAC key for email
  verification codes. Rotating it invalidates outstanding codes only.
- `WAREDIGITISE_SETUP_KEY` — 32+ characters, one-time first-admin setup.
- `RESEND_API_KEY`, `RESEND_FROM` — transactional email.
- `WAREDIGITISE_APP_URL` (https), `WAREDIGITISE_ALLOWED_ORIGIN`.

Security model: HttpOnly/Secure/SameSite=Strict session cookies, hashed
tokens, email verification before activation, optional TOTP two-factor
authentication for admins, persisted rate limits, warehouse-scoped data,
time-clock tablet accounts restricted to the clock endpoints, and an audit
log for key account/stock events. Staff PINs are for a shared warehouse
tablet: anyone with the tablet and a worker's PIN can clock that worker, so
PINs must be kept private and the tablet kept in the warehouse.

## Backup, restore and monitoring runbook

- The Cloudflare deployment stores data in a SQLite-backed Durable Object.
  Before any Worker deploy that changes schema, export each warehouse from
  Account & security → Export workspace data (JSON) and keep the files
  somewhere private. There is no automated point-in-time restore in the
  free setup; treat exports as the backup of record until scheduled backups
  are added.
- Node deployments: back up the SQLite file at `WAREDIGITISE_DB` with the
  server stopped, or use SQLite `.backup`. Restore by replacing the file
  and restarting.
- Monitoring: check `GET https://api.waredigitise.com/api/health` (expect
  `{"ok":true}`) and the GitHub Pages workflow after every deploy; review
  the in-app audit log for failed logins and account changes. Cloudflare
  dashboard analytics/WAF events should be reviewed weekly.
- Deploy order: set/confirm Worker secrets first, deploy the Worker
  (manual "Deploy Cloudflare API" workflow), verify `/api/health` and a
  test login, then merge the frontend branch to publish GitHub Pages.
  Rollback: redeploy the previous Worker version in Cloudflare and revert
  the frontend merge commit; schema migrations in this codebase are
  additive (new columns/tables) so old code can run against the new schema.
