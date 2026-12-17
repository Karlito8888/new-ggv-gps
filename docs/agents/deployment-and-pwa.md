# Web deployment (Cloudflare Worker) and PWA updates

Read when deploying `apps/web`, touching `wrangler.jsonc`, `rangeWorker.ts`, `sw.ts`,
`vite-plugin-pwa` settings or `UpdateToast`.

## Deployment

Cloudflare Workers Builds on a push to `main` touching `apps/web`, `packages/shared`,
`package.json`, `bun.lock` or `bunfig.toml` (build watch paths). Root directory `/apps/web`,
build variable `SKIP_DEPENDENCY_INSTALL=1`, build
`cd ../.. && vp install --frozen-lockfile && vp run gate && vp run build`, deploy
`vpx wrangler@4.158.0 deploy` (npx refuses the `devEngines` Bun pin). Settings live in the
dashboard (Settings > Build).

- Rebuild without a commit: `curl -X POST "$MYGGVGPS_DEPLOY_HOOK"` (`~/.config/omp-secrets.env`).

- The host is the Cloudflare Worker `myggvgps` (account `cb.dweb49@gmail.com`, id
  `18c8ae8a5d2ecced60a363bba044c702`) on the custom domain `myggvgps.charlesbourgault.com`, in the
  `charlesbourgault.com` zone.
- `apps/web/wrangler.jsonc` serves `dist/` as static assets with
  `not_found_handling: "single-page-application"`; `apps/web/public/_headers` carries the security
  headers and the `immutable` cache of `/assets/*` and `/tiles/*`. The HTTP to HTTPS redirect and HSTS
  (6 months, no subdomains) are zone settings, not files of this repo.
- `quality.yml` runs the gate plus a Semgrep scan (`p/owasp-top-ten`, `p/security-audit`,
  `p/typescript`, `p/react`) on every push and PR to `main`.

`/tiles/*` goes through a Worker script, nothing else does. Workers static assets answer a `Range`
request with `200` and the whole file (developers.cloudflare.com, Static Assets, Billing and
Limitations), and pmtiles throws on that ("HTTP Byte Serving", `pmtiles/src/index.ts`).
`run_worker_first: ["/tiles/*"]` sends those requests to `apps/web/src/rangeWorker.ts`, which slices
the asset into a `206`. Measured 2026-11-12 with the service worker bypassed: five tile reads, all
`206`, map drawn; `/sprites/light.json` with a `Range` header answers `200` and the whole file.
Without the Worker, every visit the service worker does not yet control loses the map. Static asset
requests are free; only tile reads invoke the Worker and count against the plan's daily request
quota.

CI credentials: GitHub secret `CLOUDFLARE_API_TOKEN` (token `charlesbourgault-setup-deploy`, the one
charlesbourgault-website deploys with, `CHARLESBOURGAULT_CLOUDFLARE_API_TOKEN` in
`~/.config/omp-secrets.env`) and variable `CLOUDFLARE_ACCOUNT_ID`. On this workstation the ambient
`CLOUDFLARE_API_TOKEN` is another token (`myggv-zone-dns`): a local deploy sets both:

```bash
cd apps/web && CLOUDFLARE_API_TOKEN="$CHARLESBOURGAULT_CLOUDFLARE_API_TOKEN" \
  CLOUDFLARE_ACCOUNT_ID=18c8ae8a5d2ecced60a363bba044c702 vpx wrangler@4.158.0 deploy
```

Checking by hand that production serves the local build:

```bash
LIVE=$(curl -s "https://myggvgps.charlesbourgault.com/?cb=$RANDOM" \
       | grep -oE 'assets/index-[A-Za-z0-9_-]+\.js')
curl -s "https://myggvgps.charlesbourgault.com/$LIVE" -o /tmp/prod.js
cmp /tmp/prod.js "apps/web/dist/${LIVE}"
```

## PWA updates: `autoUpdate` and the mandatory `skipWaiting`

`vite.config.ts` declares `registerType: "autoUpdate"`, and `src/sw.ts` calls `self.skipWaiting()` at
module level, before `clientsClaim()`. Both are required, and that is the trap: `vite-plugin-pwa`
forces `workbox.skipWaiting` only on the `generateSW` path. This project uses
`strategies: "injectManifest"` (it owns its `sw.ts`), so changing `registerType` alone leaves the new
worker waiting indefinitely, and the installed PWA keeps serving the previous precached bundle. The
tool's `guide/inject-manifest.md` says so explicitly.

Measured 2026-08-23, before/after: with `"prompt"`, two relaunches still served the old bundle and
the old version number, with a toast asking for a tap. Since: one relaunch suffices, and moving up
from the old worker takes two relaunches with no gesture (the first swaps the worker silently, the
second serves the new app).

Nothing may reinstate a periodic `registration.update()`. The browser checks at every launch, the
right moment for a walk of a few minutes, whereas an update found mid-navigation would reload the
page and discard the active route.

`UpdateToast` therefore carries a single state, `offlineReady`: `needRefresh` can no longer fire. No
"Update" button goes back in.
