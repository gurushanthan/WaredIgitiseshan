# GitHub Pages and Cloudflare

The `github-pages-cloudflare` branch publishes the marketing site and the warehouse app at `/app/`. GitHub Pages serves the static frontend; a Cloudflare Worker handles the API and stores data in a SQLite-backed Durable Object.

## GitHub setup

1. In repository **Settings → Pages**, set the source to **GitHub Actions**.
2. In **Settings → Secrets and variables → Actions → Variables**, set `VITE_API_BASE_URL` to `https://api.waredigitise.com`.
3. Add Actions secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
4. Push to `github-pages-cloudflare` to publish the frontend. The **Deploy Cloudflare API** workflow is manual; run it from the Actions tab after configuring the Cloudflare account.

## Cloudflare setup

The Worker config claims the custom domain `api.waredigitise.com`, which requires `waredigitise.com` to be an active zone in the same Cloudflare account. Add the domain to Cloudflare and update its nameservers at your registrar. Preserve the GitHub Pages DNS records in Cloudflare: the four GitHub Pages apex A records and the `www` CNAME to `gurushanthan.github.io`. Keep those records DNS-only. Wrangler creates the API custom-domain record and certificate when the Worker is deployed.

Before deploying, configure these Worker secrets in Cloudflare:

- `WAREDIGITISE_SETUP_KEY`: a random value at least 32 characters long, used once to create the first administrator.
- `RESEND_API_KEY` and `RESEND_FROM`: required for account verification, recovery, and invitations in production.
- `WAREDIGITISE_AUTH_SECRET`: 32+ random characters; HMAC key for email verification codes. Signup returns 503 in production until this is set.

The Worker has a 100,000-request daily free allowance and SQLite storage/row limits. Free-tier limits are not unlimited; excess usage can cause API requests to fail until the allowance resets.

## Important

The API base URL is compiled into public JavaScript and must contain only the public API origin, never credentials. Keep setup keys and email-provider keys in Cloudflare Worker secrets, not in GitHub variables or any `VITE_` variable. The existing Node server remains available for local development and other hosts; the Cloudflare Worker uses the same API routes with Durable Object SQLite storage.