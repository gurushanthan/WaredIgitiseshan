# WareDigitise account email

Self-service signup and password recovery require a working email sender. The app sends confirmation and reset messages through the Resend HTTP API; credentials stay on the server.

## Local development

Copy `.env.example` to `.env`, then run `npm run dev`. If no Resend credentials are present and `NODE_ENV` is not `production`, signup, confirmation, and reset screens provide a local email preview link. The API is bound to `127.0.0.1` for local use.

## Recommended hosted deployment: Render

The repository includes a Render Blueprint in `render.yaml`. Connect this GitHub repository in the Render Dashboard and create a Blueprint from it. Review the paid single-instance service and persistent disk. Render generates `WAREDIGITISE_SETUP_KEY`; provide `RESEND_API_KEY` and a verified `RESEND_FROM` address when prompted, then deploy. Keep the setup key private and use it on the first administrator setup screen.

The Blueprint attaches `waredigitise.com`; update the domain's DNS records to the values Render provides. The existing GitHub Pages DNS/CNAME setup must be replaced or redirected to Render. Keep automatic deploys disabled until you are ready to promote reviewed changes. The service serves marketing at `/`, the workspace at `/app/`, and the API at `/api/` over HTTPS.

## Alternative: manual Docker host

Copy `mainframe-app/.env.production.example` to `mainframe-app/.env.production`, fill in the real secrets, then run `docker compose up -d --build` from the repository root. The Compose setup binds to `127.0.0.1:8787`; terminate HTTPS at your reverse proxy and forward the domain to that address. A static-only host cannot run the account API or database.

Production startup refuses to run unless `WAREDIGITISE_DB` is an explicit absolute path, preventing accidental use of the repository-local database. Compose mounts the named `waredigitise_data` volume at `/data`. Preserve this volume when replacing containers, back it up regularly, and test restoring a backup before accepting production data. Run a single application instance while using SQLite; multiple instances against separate local database files can split account and warehouse data. For horizontally scaled deployments, use a shared database such as PostgreSQL instead.

After the WMS is live, deploy the Sanity editor separately from `sanity-studio` with `npm ci`, `npm run build`, and `npm run deploy`. In Sanity Manage, allow the production website origin under API CORS; never expose a write token in the public site.

The reset and confirmation links use `WAREDIGITISE_APP_URL`. Keep the server behind HTTPS. Hosted registration and recovery are disabled when email delivery or the public HTTPS app URL is not configured.

Enter `WAREDIGITISE_SETUP_KEY` on the first-run administrator screen. The setup endpoint rejects requests without the configured key, and the key is no longer needed after the first administrator exists. Do not share it or commit it to source control.

Reset and email-confirmation tokens are random, stored only as hashes, expire after 30 minutes, and are single-use. Invitation tokens are random, stored only as hashes, expire after 7 days, and are single-use. Admins invite users by email; invitees choose their own username and password when accepting. Admins can view and revoke pending invitations. Resetting a password revokes the account's active sessions.
