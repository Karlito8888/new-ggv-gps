# Verification: tests, browser checks, measuring on the phone

Read when judging whether a change works: before trusting a green gate, a browser check, an
offline test, or a navigation measurement on a device.

## What the gate covers

`vp run gate` = `vp check` (Oxlint type-aware + Oxfmt, whole repo) + typecheck (shared, web, mobile)

- vitest tests (shared and web; mobile has none) + `check:sprites`. Roughly 20 s.

* `packages/shared/src/__tests__/`: five files cover pure functions (`arrival`, `course`, `geo`,
  `routing`, `version`); the sixth, `useRouting.test.ts`, covers the effect and is the only test in the
  repo that mounts a React component.
* `apps/web/src/__tests__/`: `routeLayers.test.ts`, `rangeWorker.test.ts`, `appOffer.test.ts`.
* `useRouting.test.ts` runs in jsdom declared per file (`@vitest-environment jsdom` docblock,
  documented by vitest): the global config stays `node`, so the pure suites do not pay for DOM
  startup. `@testing-library/react` + `jsdom` exist for this one file, on purpose: the `abort` race
  reached production three times without a test able to see it.
* No timer in that test, real or fake. The fake `fetch` returns its own `Promise.withResolvers`, so
  "the network has not answered yet" is a state the test holds, not a delay it waits for; a test
  written with `setTimeout` would measure machine load. It was validated by reintroducing the
  failure: `pending[0].aborted` and the `setData` assertion go red, then green after the revert. A
  test that never failed proves nothing.
* Without tests: `App.tsx`, `useMapSetup.ts` and `useCourseUpCamera.ts`. A green gate still does not
  prove navigation or the Convex query work: check on a real device.
* Report folders (`archon-out/`, `flow-out/`, `revue-out/`, `frise-out/`) carry their own `*`
  `.gitignore`, and Oxfmt skips git-ignored files: they need no entry in `fmt.ignorePatterns`
  (measured: an unformatted `.ts` dropped in `frise-out/` is not checked).

## Browser checks

- Purge the service worker first. `vp run preview` serves `dist/`, but the PWA precaches its assets:
  a tab that already visited the app replays the old bundle from `workbox-precache-v2-*` without
  saying so, and the measurement covers the previous version. Before each check:

  ```js
  for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
  for (const k of await caches.keys()) await caches.delete(k);
  ```

  Then reload. The symptom when forgotten: values that belong to code just deleted.

- A web check says nothing about the installed PWA: the service worker serves the precached bundle,
  so an online fix can be invisible in the installed app. The only correct protocol: install the SW
  from the previous build, publish the new one, then relaunch. Since `registerType: "autoUpdate"` +
  `self.skipWaiting()` (measured): 1 relaunch suffices, and moving up from the old worker takes 2
  relaunches with no user gesture.
- `page.on('console')` captures nothing in this browser tool (measured 2026-08-23 with a guaranteed
  `console.log`: 0 messages), so a "zero errors" obtained that way proves nothing. The verified
  instrument is to patch `console` inside the page before the app code, then read the array:

  ```js
  await page.evaluateOnNewDocument(() => {
    window.__logs = [];
    for (const k of ["log", "info", "warn", "error"]) {
      const orig = console[k].bind(console);
      console[k] = (...a) => {
        window.__logs.push(k + ": " + a.join(" "));
        orig(...a);
      };
    }
  });
  // then: await tab.evaluate(() => window.__logs)
  ```

  CDP events (`cdp.on('Network.webSocketCreated')`, etc.) do work. Self-test an instrument before
  drawing a negative conclusion from it.

- Offline testing needs the service worker, not a URL block. `Network.setBlockedURLs` does not
  intercept the WebSocket upgrade: blocking `*convex.cloud*` lets a `handshake 101` through and the
  blocks still arrive. The only correct setup is `Network.emulateNetworkConditions { offline: true }`
  after an online load that installs the SW; otherwise the shell itself does not load and no app code
  runs. The emulation is sticky: setting `offline: false` again leaves the tab on
  `ERR_INTERNET_DISCONNECTED`. Use a fresh tab per scenario, and draw no conclusion about automatic
  reconnection from this setup.

## Measuring on the phone: the only instrument that finds navigation bugs

The missing-route bug is invisible from a desktop browser: it needs a GPS stream. The workstation
drives the phone through `adb` + CDP, and the browser tool attaches through `cdp_url`:

```bash
adb forward tcp:9222 localabstract:chrome_devtools_remote   # Chrome tabs AND the installed PWA
curl -s http://localhost:9222/json/list | jq -r '.[]|[.type,.id,.url]|@tsv'
adb reverse tcp:5173 tcp:5173                               # serve a local build to the phone
adb shell monkey -p org.chromium.webapk.ac6c45a09c9c03eb1_v2 -c android.intent.category.LAUNCHER 1
```

The installed PWA is a WebAPK (`org.chromium.webapk.ac6c45a09c9c03eb1_v2` on the A16; the id changes
if the PWA is reinstalled: `adb shell pm list packages | grep webapk`, then the label `MyGGV-GPS` in
`aapt2 dump badging`, finds it). It appears in the same target list; `display-mode: standalone`
confirms it from the page.

Inject four things, otherwise the measurement reproduces nothing:

1. A 1 Hz GPS driver: replace `navigator.geolocation.watchPosition` in `evaluateOnNewDocument`.
   `Emulation.setGeolocationOverride` is not enough: it pushes no stream, and the app's
   `watchPosition` ends in `Timeout expired`, which masks the failure.
2. Network latency: `Network.emulateNetworkConditions { latency: 1500 }`. On the workstation's WiFi
   OSRM answers in about 250 ms and the bug does not show; mobile latency reveals it.
3. The `console` hook above, the only way to read application logs.
4. The trace: open the app with `?trace=1` (or run in DEV) so that `startTrace()`
   (`packages/shared/src/trace.ts`, called by `apps/web/src/main.tsx`) records. Without it
   `window.__trace` does not exist and the timeline has nothing to read.

Fix cadence, aborts dropped in flight and the delay to the first route read better on the timeline
than by eye in the logs: it is a temporal class of bug. After the run, with the tab still open:

```js
await Bun.write("/tmp/trace.json", JSON.stringify(await tab.evaluate(() => window.__trace)));
```

```bash
bun scripts/frise.ts --in=/tmp/trace.json   # writes frise-out/frise.html
```

A desktop run without an injected GPS driver produces a timeline that the page itself refuses to
treat as proof: under five fixes it shows a red banner.

`evaluateOnNewDocument` scripts accumulate on a target and survive `reload`. A GPS driver injected
for an earlier test keeps answering in place of the real GPS (observed here: "real fixes" that were
synthetic). To return to real GPS: close the target (`/json/close/<id>`), relaunch the app, reattach.
