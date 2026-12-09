# UI conventions: libraries, copy, icons, colours, browser floor, external hosts, village data

Read when adding a dependency, a UI string, an icon, a colour, a CSS feature, an external host or a
village coordinate.

## Libraries and animation

- Absent from the code (verified) and banned: `react-map-gl`, `@turf/turf`, `react-router-dom`,
  `Context` / `Redux` / `Zustand`. The app is 100% native MapLibre with local state (`useState`) and no
  global state management.
- No animation library either. Web entrances are CSS `@keyframes` in `app.css`: the bottom card rises
  48 px in 560 ms (`--ggv-ease-out`), its children follow 60 ms apart (the title with a blur), green
  signs (filled plates, turn sign, arrival plate) swing down from their top edge (`sign-flip`,
  700 ms), the road diamond pops in, and buttons press to 97%. Nothing loops forever except the dashed
  ring of the GPS screen during the position request, the spinner and the destination pin pulse.
  There is no exit animation: it would need `@starting-style`, which needs Safari 17.5 (MDN
  browser-compat-data).
- On mobile, React Native `Animated` carries the same card and sign entrances (`useEntrance` in
  `ui.tsx`, skipped when the OS asks for reduced motion), the spinner and the ring.
  `@media (prefers-reduced-motion: reduce)` (`app.css`) neutralises all of them on web.

## Copy, icons, fonts, languages

- App content is English plus a short Tagalog gloss (audience: Filipino residents of Garden Grove
  Village), e.g. `<h1>Enable Location</h1><p>I-enable ang Lokasyon</p>`. A gloss on its own line or in
  its own colour has no parentheses; `inline()` (same line, same colour: placeholders, error lines, the
  privacy link) keeps them.
- Turn instructions go through `TURN_LABELS` (`packages/shared/src/routing.ts`), a table `{en, tl}`
  keyed on the OSRM `modifier` (a closed vocabulary guaranteed by the API; the `type` is open: "new
  identifiers might be introduced without API change"). Any other displayed string goes in `COPY`
  (`packages/shared/src/copy.ts`), never hard-coded in a component.
- Button labels are English only, with no Tagalog gloss, on web and mobile. `inline()` serves selector
  placeholders, error lines and the privacy link, never a button.
- One icon source: `packages/shared/src/icons.ts`, 24x24 paths drawn as `<svg>` by web
  (`components/Icon.tsx`) and by `react-native-svg` on mobile (`src/Icon.tsx`). `RouteStep.icon` is a
  name from that table, never a character: no emoji and no Unicode arrow in the interface.
- Two fonts: Madimi One for titles, buttons and numbers; the system font for paragraphs, fields and
  turn instructions (`--ggv-font-body`; no `fontFamily` on mobile).

## Browser floor

The app's browser floor is not set by `build.target: "esnext"`: that is a transpilation target
("lower nothing"), not a support matrix, and there is no `browserslist` or `build.cssTarget` here. The
installed fleet sets the floor: iPhone X / 8 / 8 Plus are stuck on iOS 16.7 for good (iOS 17 drops the
A11), and those phones circulate in the village. Any CSS feature needing Safari 17+ is dead there,
which is what ruled out `linear()` (Safari/iOS 17.2).

## Colours: Signpost roles

Every card, chip and strip is opaque paper (`--ggv-color-surface`) and every sign is opaque green
(`--ggv-color-cta`): text contrast is computed against one of those two, never against the map. WCAG
2.2 SC 1.4.3 (4.5:1), values computed from the tokens:

| Token                         | Role                                                   |
| ----------------------------- | ------------------------------------------------------ |
| `--ggv-color-text`            | ink, text on paper (16.1:1)                            |
| `--ggv-color-muted`           | eyebrow, notes, version, info button (5.71:1 on paper) |
| `--ggv-color-primary-text`    | Tagalog glosses and links on paper (5.83:1)            |
| `--ggv-color-cta`             | sign fill: CTA, plates, turn sign, arrival plate       |
| `--ggv-color-on-cta`          | text on a sign (8.2:1)                                 |
| `--ggv-color-on-cta-gloss`    | Tagalog on a sign (6.3:1)                              |
| `--ggv-color-secondary` (sun) | diamond, eyebrow dot, check badges: a fill, never text |

Pitfalls: (1) brand-green text never goes on a sign: `.tagalog-inline` forces
`--ggv-color-primary-text`, green on green inside a button, and a button carries no gloss anyway.
(2) An `opacity` on text drops it below 4.5:1: dim secondary text by colour. (3) Find the rule that
wins before measuring: an icon strokes in `currentColor`, so its colour comes from the most specific
rule touching the `<svg>` or its parent. (4) The web is light-only, like the map and the mobile app:
there is no dark-mode token set.

Any new text colour is computed against paper or sign green. Mobile copies the values in
`apps/mobile/src/theme.ts`.

## External hosts: only two remain

Convex (`*.convex.cloud`) and the two public OSRM routers. Everything else is self-hosted: PMTiles
tiles, sprite, interface font, and map labels have no remote source: the style declares no `glyphs`,
so MapLibre rasterises them on the device (TinySDF) instead of fetching PBFs from
`demotiles.maplibre.org`. Accepted consequence: label font is the system font, not Noto Sans, so
labels render slightly differently from device to device, on purpose.

The CSP of `index.html` is the reference list: adding a host is justified in the same review as the
code that calls it, and removing one is verified on the device, not by grep: attach a
`securitypolicyviolation` listener on `document` and run a full navigation. `server.arcgisonline.com`
left that way: zero consumers in `src/`, `public/`, the style JSON and `vite.config.ts`, then zero
violations measured on the A16 with tiles, sprite, labels, Convex and OSRM.

## Village data

`VILLAGE_CENTER`, `VILLAGE_EXIT` and `VILLAGE_BOUNDS` (`packages/shared/src/village.ts`) are
hard-coded coordinates, not read from Convex. `packages/shared/src/blocks.ts` holds the label points
(`blockLabels`, one centroid per named block) that feed the single `block-labels` layer: no outline is
drawn. Blocks `9 10 13 17 35 37 43 47` (when last checked) are numbered zones without lots: they have
a label but no Convex block. The block and lot lists come from Convex: two sources of truth for
village geometry, kept in sync by hand.
