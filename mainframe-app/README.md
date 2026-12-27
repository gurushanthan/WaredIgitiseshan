# WareDigitise workspace app

Warehouse stock-tracking workspace for small, single-site UK warehouses:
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
