# GitHub Pages hosting

The `github-pages-cloudflare` branch includes a GitHub Actions workflow that publishes the marketing site and the built app at `/app/`.

To enable deployment, set the repository's Pages source to **GitHub Actions**. The workflow runs on pushes to `github-pages-cloudflare` and can also be started manually from the Actions tab.

Set the repository Actions variable `VITE_API_BASE_URL` to the public API origin before building the app, for example `https://api.example.com`. This value is included in the public frontend bundle and must not contain credentials or other secrets.

GitHub Pages only hosts static files. It cannot run `mainframe-app/server.mjs`, provide the SQLite database, handle account authentication, or send account emails. The current API is still the Node.js/SQLite server; the Cloudflare backend port is a separate required step before `/app/` can sign in or persist shared warehouse data. The API host must allow credentialed CORS requests from the Pages origin for session cookies to work.

Do not put database credentials, setup keys, or email-provider keys in GitHub Actions variables prefixed with `VITE_`; those are compiled into browser-visible JavaScript. Configure backend secrets only in the backend provider.