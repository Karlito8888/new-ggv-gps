# Mobile app (`apps/mobile`): specifics

Read when touching map assets, the Welcome selectors, location permissions or legal surfaces, the
emulator or Metro setup, release builds, or EAS Update.

## Map assets and snapshot

- Map assets ship in the app and are copied once to `Paths.document/map-<version>/` by
  `src/map/mapAssets.ts` (MapLibre Native reads `file://`, not bundle assets; `asset://` is broken for
  `.pmtiles` on Android, maplibre-native#4360). Tileset and sprite JSONs are relative requires into
  `apps/web/public`. Sprite PNGs and glyph PBFs are copies under `apps/mobile/assets/map/`.
- The sprite PNGs are named `.sprite` (`vp run check:sprites` compares them with the web files),
  because Metro treats a `.png` as an image: an Android release build packs it as a drawable,
  `Asset.localUri` is then a resource name that `File.copy` rejects (`URI is not absolute`), and
  `light@2x.png` would read as a density variant.
- Bump `MAP_ASSETS_VERSION` when they change; rename the tileset `require` together with
  `TILESET_FILE`.
- Village snapshot (`assets/data/village-snapshot.json`): blocks and lots with coordinates, so Welcome
  works offline. Regenerate with `vp run snapshot:lots` (reads the same two public Convex queries as
  web). OSRM stays online; offline falls back to the direct line.

## Block and lot selectors (`src/select/`)

They are the web `<select>` of `WelcomeOverlay`: a caption (`SelectField.tsx`, hidden from screen
readers) above the platform's native picker through `@expo/ui`: Material 3
`ExposedDropdownMenuBox` with a read-only `TextField` on Android (`Select.android.tsx`), SwiftUI
`Picker` in menu style on iOS (`Select.ios.tsx`). `Select.d.ts` gives `tsc` the platform-resolved
module. Placeholder and `enabled` conditions copy the web line for line; the placeholder is never an
option (Compose placeholder on Android, a disabled row while empty on iOS). The Android menu takes
the field's width and its height is `min(MENU_HEIGHT 200 dp, rows)`, so Material keeps it below the
field and above the navigation bar. A Compose `Host` follows the device colour scheme unless
`colorScheme="light"`. iOS not yet seen.

## Dev tooling

- Metro in this monorepo serves bundles under `/apps/mobile/...`: fetch the launch URL from the
  manifest (`curl -H "expo-platform: android" localhost:<port>/ | jq .launchAsset.url`), not
  `/index.bundle`. Use a dedicated port (`expo start --dev-client --port 8082`): other projects on
  this machine hold 8081, and a dev client pointed at the wrong Metro loads the wrong app.
- A local `./gradlew assembleRelease` can ship a stale JS bundle: after an edit in
  `packages/shared/src/routing.ts`, the APK still carried the bundle generated before the edit
  (`index.android.bundle` older than the edit, new string absent); why Gradle judged it up to date
  was not established. After any `packages/shared` change, run
  `./gradlew :app:createBundleReleaseJsAndAssets --rerun` before `assembleRelease`, then check a known
  string with `unzip -p <apk> assets/index.android.bundle | strings | grep`.
- Android emulator (`ggv-phone`, created with `avdmanager`): start it with `-gpu host`. With
  `swiftshader_indirect` MapLibre Native draws no symbol layer at all (no labels, no route arrows).
  Scripted GPS: `adb -s emulator-5554 emu geo fix <lng> <lat>` once per second. Airplane mode:
  `adb shell cmd connectivity airplane-mode enable`. The first location request shows Google's
  "Location Accuracy" dialog. A debug dev-client build holds a screen wake lock by itself, and
  `stay_on_while_plugged_in` defaults to on: judge keep-awake on a release build with
  `settings put global stay_on_while_plugged_in 0`.

## Location permission and legal surfaces

- `expo-location` is requested in foreground only (no background keys): the plugin's default "Always"
  purpose strings are set to `false`, so the only iOS location key is
  `NSLocationWhenInUseUsageDescription`. `NSMotionUsageDescription` stays set: App Store Connect
  rejected build 5 without it (ITMS-90683), because the library references the motion API even though
  the app never calls it.
- Approximate location (iOS "Precise: Off", Android "Approximate") is refused with a Settings button:
  `useDeviceLocation` returns `"approximate"`. After a refusal or an approximate grant, "Continue
  without GPS" leads to Welcome anyway (Apple 5.1.2(i): the app may not require location services to
  be used); navigation then frames the destination and its top pill offers to turn GPS on.
  `useDeviceLocation().active` tells the two apart.
- `android.blockedPermissions` removes the prebuild template's `SYSTEM_ALERT_WINDOW` and storage
  permissions. Test the approximate path on a device with
  `pm revoke <pkg> android.permission.ACCESS_FINE_LOCATION` while coarse stays granted.
- Legal surfaces, on both clients, stay in two places:
  1. A quiet note under Welcome's Navigate button, the tap that sends the position to the routing
     server (`useRouting` needs a destination): the routing-server disclosure (Apple 5.1.2(i), before
     the sharing; Play's "user-initiated action" basis for declaring no sharing; iOS also says it in
     the location purpose string) ending on the privacy policy link (Apple 5.1.1(i), Play User Data).
     The GPS screen carries no legal text. Welcome also shows "© OpenStreetMap" on its own paper chip
     just above the card: ink on paper, so its contrast does not depend on the map under it.
  2. The info button at the end of the navigation strip (`useCreditsBubble`, `@ggv/shared`): its
     bubble opens by itself for five seconds when navigation starts, with "© OpenStreetMap" and "Fix
     the map" (OSMF attribution guideline, which allows that collapse; FOSSGIS routing terms), and a tap
     reopens it with the privacy link too. The map's own attribution button is off on both
     (`attribution={false}`, `attributionControl: false`): the native dialog showed only the tileset's
     attribution, without the links (A16, 2026-11-12).

## Sentry and EAS Update

- Sentry project `myggv-gps` (org `charles-bourgault`, region `de`); events are sent from release
  builds only.
- EAS Update (`expo-updates`, from 1.1.0): the runtime version is the app `version` (`appVersion`
  policy), and each build profile has its own channel (`development`, `preview`, `production`,
  `eas.json`). Builds before 1.1.0 have no update client. A native change (new native module, config
  plugin, SDK bump) needs a `version` bump and new builds, never an update. An update that changes a
  map file also bumps `MAP_ASSETS_VERSION`; copying a map file shipped by an update rather than the
  build is untested.
- Publish from `apps/mobile`, naming the variant (without `APP_VARIANT` the config resolves to the
  development app), then upload the update's source maps (`SENTRY_AUTH_TOKEN` in the environment) and
  delete `dist/`:

  ```bash
  APP_VARIANT=preview eas update --channel preview --environment preview --message "..."
  SENTRY_URL=https://de.sentry.io/ vpx @sentry/expo-upload-sourcemaps dist
  ```

- A release build downloads the update on one launch and runs it on the next (two relaunches). In
  `adb logcat -s dev.expo.updates`, the first launch logs "Update available" and the second "No
  update available": each check sends the running update's id (`Expo-Current-Update-ID`, `expo-updates`
  `FileDownloader.kt`), so a build still on its embedded bundle would be offered the update again.
