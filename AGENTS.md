# AGENTS.md: new-ggv-gps

Hard requirements are in `.omp/RULES.md` (the only file subagents receive). Read
`~/.omp/agent/bank/new-ggv-gps/index.md` for project identity and structural decisions.

## Commands

- `vp run gate` before claiming anything works: `vp check` (Oxlint type-aware + Oxfmt, whole repo),
  typecheck of shared, web and mobile, vitest of shared and web (mobile has no tests), and
  `check:sprites`.
- One test file: `vp -C apps/web test run src/__tests__/<file>.test.ts`; shared tests:
  `vp -C packages/shared test run`.
- Web: `vp run dev`, `vp run build`, `vp run preview`. Lots snapshot for mobile:
  `vp run snapshot:lots`.
- Icons: `design/icon.svg` is the master; `design/render-icons.sh` writes every mobile and web icon
  (needs `resvg` and ImageMagick 7 from apt; run from the repo root after `vp install`).

## Layout and tooling facts

- A `src/...` path without a prefix lives in `apps/web/src/`.
- `apps/web` deploys to Cloudflare Workers on pushes to `main` that touch `apps/web`,
  `packages/shared`, `package.json`, `bun.lock`, `bunfig.toml` or the deploy workflow.
- Vite+ (`vite-plus`, `vp`) pins Vite, Rolldown, Vitest, Oxlint and Oxfmt. The root `vite.config.ts`
  holds the `lint` and `fmt` blocks for the whole repo, mobile included (its `apps/mobile/**` override
  ports `eslint-config-expo`, with `eslint-plugin-expo` and `eslint-plugin-react-hooks` for
  `react-hooks-js/immutability` and `purity`); `apps/web/vite.config.ts` keeps the build and test
  config.
- `vite` resolves to `@voidzero-dev/vite-plus-core` through the root `catalog` and `overrides`: bump
  `vite-plus` and that alias together.
- Lint is type-aware (`typeAware` + `typeCheck`), which also type-checks files `tsc` skips, such as
  `vite.config.ts`.
- `src/vite-env.d.ts` only references types shipped by packages (`vite/client` declares `*.png` and
  `*.mp3`; `vite-plugin-pwa/react` declares `virtual:pwa-register/react`). Redeclaring those modules
  duplicates them; if an asset import fails to typecheck, the cause is elsewhere.

## Read on demand

- `docs/agents/backend-and-routing.md` when touching the Convex client or its two `anyApi` calls,
  `useNavigationFlow`, `useRouting`, the OSRM hosts or map layer drawing.
- `docs/agents/mobile-app.md` when touching map assets, the Welcome selectors, location permissions,
  legal surfaces, the emulator or Metro, release builds or EAS Update.
- `docs/agents/verification.md` when judging a change: gate coverage, browser checks, offline tests,
  measuring on the phone.
- `docs/agents/deployment-and-pwa.md` when deploying, or touching `wrangler.jsonc`, `rangeWorker.ts`,
  `sw.ts` or `UpdateToast`.
- `docs/agents/ui-conventions.md` when adding a dependency, string, icon, colour, CSS feature,
  external host or village coordinate.
