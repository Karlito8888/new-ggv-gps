# External Convex backend, navigation state, routing, map layers

Read when touching the Convex client, `useNavigationFlow`, `useRouting`, the OSRM hosts or any
map layer drawing.

## External backend: this repo owns none

There is no `convex/` folder here. `apps/web/src/main.tsx` opens an unauthenticated
`ConvexProvider` against the Convex deployment of `~/Bureau/myggv`.

Client construction is guarded: `new ConvexReactClient(undefined)` throws at module level, before
the first `render()`, so the `ErrorBoundary` is never mounted and the user sees a blank screen: the
worst failure for an app entered by scanning a QR code. Hence the `try`:

```ts
let convex: ConvexReactClient;
try {
  convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL);
} catch (error) {
  root.render(/* static bilingual "Configuration error" markup */);
  throw error;
}
```

A malformed but plausible URL needs no guard: it throws later from the lazy `get sync()`, during
render, where the `ErrorBoundary` catches it.

Two public myggv functions are called through `anyApi` (no locally generated types, so `tsc` cannot
catch a signature that changes on the server):

- `anyApi.locations.blocks` in `src/App.tsx`: the village block list.
- `anyApi.locations.lotsWithCoordsByBlock` in `packages/shared/src/useDestinationChoice.ts`: the lots
  and coordinates of a block (`useQuery(..., selectedBlock ? { block } : "skip")`).

If `myggv/convex/locations.ts` adds an authentication guard to either function, this app breaks
loudly: `requireIdentity` throws a `ConvexError`, `useQuery` rethrows it from its call site
(`convex@1.49.0`, `dist/esm/react/client.js:464`, also documented at
`docs.convex.dev/functions/error-handling.md`), and the `ErrorBoundary` of `src/main.tsx` shows
"Something went wrong". Convex never retries a failed query: the screen stays until reload.

The silent failure is a change of response shape. `anyApi` is untyped, so `tsc` misses it, and
malformed coordinates would become a `[undefined, undefined]` destination that MapLibre and the OSRM
URL swallow. The `lotList` filter of `useDestinationChoice.ts` sends that case to the existing "No
lots available" path.

On the myggv side the openness of both queries is pinned by a test: `convex/authz.test.ts` lists
them in `OPEN` and calls them without identity, and an exhaustiveness check stops an exported query
from escaping classification. Adding `requireIdentity` to one turns myggv's CI red before
production. The contract is also written in the guard table at the top of `convex/locations.ts`.
Keep the names in sync if either query changes contract.

`VITE_CONVEX_URL` points at myggv's production deployment (`apps/web/.env.production`, committed:
an endpoint URL, not a secret). The CI build (`deploy.yml`) loads it without a GitHub variable.

## Navigation state machine: 4 states

`packages/shared/src/useNavigationFlow.ts`, one `useState`, no router:

```
gps-permission -> welcome -> navigating -> exit-complete
```

There is no `orientation-permission` state: the camera no longer uses the device compass.
`useCourseUpCamera` derives the heading from the GPS direction (`GeolocationCoordinates.heading`,
smoothed by `nextBearing` in `packages/shared/src/course.ts`), which works on Android, Samsung and
iOS without a compass permission. Arrival is not a state: `showArrivedModal` floats over
`"navigating"`, and the map stays interactive (GPS, course-up camera and gestures continue).

## Routing: 3-step cascade (`packages/shared/src/routing.ts`, `useRouting.ts`)

1. OSRM `router.project-osrm.org`, primary.
2. OSRM `routing.openstreetmap.de/routed-foot` (FOSSGIS): same API v1, so `parseManeuver` and
   `OSRMResponse` cover both; `OSRM_HOSTS` holds the list and its order is the cascade.
3. Straight line, last resort (bearing only).

Routing consumes no API key, so there is no CI secret: both hosts are public.

Both hosts are FOSSGIS e.V. servers, bound by its usage terms
(`fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/`): at most one request per second, no
substantial commercial use, OpenStreetMap attribution plus a link to `openstreetmap.org/fixthemap`,
an operator e-mail on the app's site and store entries, and a User-Agent naming the application. The
native app passes its own (`OSRM_HEADERS`, `apps/mobile/src/App.tsx`, through `useRouting`'s
`requestHeaders`); the web app passes none, since a custom header would trigger a CORS preflight and
a browser's User-Agent is accepted.

Per-host timeout: `REQUEST_TIMEOUT_MS` (8 s). Measured on the A16 in the village, 7 requests: 5
answers between 2.0 and 2.9 s, 2 connections never answered (cut at the timeout, the other host took
over). With 3 s, the 2 navigations observed before the change ended on the straight line; with 8 s, 4
navigations out of 4 got an OSRM route. Cost: a blocked host makes the user wait 8 s before the next
one. Both hosts resolve to the same machine (`5.148.170.168`): the second catches a blocked
connection, not a server outage.

Recalculation happens when the user moves more than `RECALC_THRESHOLD_M` (30 m), immediately when
the destination changes. Once fallen back to the straight line, the route climbs back a step only at
the next recalculation (no background retry). Arrival threshold: `ARRIVAL_THRESHOLD_M` (15 m) in
`arrival.ts`.

No debounce, and above all no `abort()` in the cleanup of `useRouting`'s effect. The effect has
`originLat` / `originLng` as dependencies, so it re-runs on every GPS fix, and React runs the previous
cleanup before each re-run. That cleanup cancelled the OSRM request the user was waiting for, once
per second, after which the 30 m guard refused to launch a new one. Once the OSRM round trip exceeded
the GPS cadence, the route never arrived: no line, no instruction, not even the straight-line
fallback (`signal.aborted` exits first). Measured on a Galaxy A16 with +1.5 s latency: zero route
logs in 20 s of navigation. Stale responses are already discarded by a generation token in
`applyRoute`; the only role of the abort is to give way to a newer fetch, at navigation stop and at
unmount. The 500 ms debounce left with it: re-armed by every fix, it starves above 2 Hz, and the 30 m
threshold already caps the request rate.

## Map layers: created once in the `load` handler

`addRouteLayers` and `addArrivalZoneLayer` run once in the `load` handler with empty data; afterwards
everything goes through `setData`. This is structural: `addSource` / `addLayer` go through
`_checkLoaded()` and throw "Style is not done loading.", while `setData` has no state check. Two
traps verified in the installed `maplibre-gl` 6.17 sources:

- `_checkLoaded()` tests `Style._loaded`, which never goes back to false, unlike
  `map.isStyleLoaded()`, which includes tiles. An `addSource` can therefore fail only before the
  style is parsed, which the `isMapReady` guard already excludes: diagnosing a missing line by that
  throw was a mistake.
- Retrying on `map.once('idle')` cannot work during navigation: `idle` requires "No camera
  transitions are in progress" (typings JSDoc), and `useCourseUpCamera` starts a 1 s `easeTo` on
  every GPS fix.

Corollary: never put `if (!map.isStyleLoaded()) return;` in front of a drawing. It turns a loud
failure into a permanent silent absence, which could drop the destination pin together with its
arrival circle.
