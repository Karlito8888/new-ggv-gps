import { useEffect, useMemo, useRef, useState } from "react";
import { Image, Linking, Platform, StatusBar, StyleSheet, View } from "react-native";
import Constants from "expo-constants";
import {
  Camera,
  GeoJSONSource,
  Images,
  Layer,
  Map,
  Marker,
  type CameraRef,
  type LayerSpecification,
} from "@maplibre/maplibre-react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeepAwake } from "expo-keep-awake";
import { useAudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";
import { ConvexProvider, ConvexReactClient, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import type { FeatureCollection } from "geojson";
import {
  ARRIVAL_ZONE_PAINT,
  BLOCK_LABEL_LAYOUT,
  BLOCK_LABEL_PAINT,
  COPY,
  MAP_INITIAL_ZOOM,
  NAV_ZOOM,
  ROUTE_ARROW_LAYOUT,
  ROUTE_LINE_LAYOUT,
  ROUTE_LINE_PAINT,
  ROUTE_OUTLINE_LAYOUT,
  ROUTE_OUTLINE_PAINT,
  STORE_URL,
  VILLAGE_BOUNDS,
  VILLAGE_CENTER,
  blockLabelsGeoJSON,
  isBelowVersion,
  useCourseUpCamera,
  useNavigationFlow,
  useRouting,
  type CameraDriver,
  type RouteGeometry,
} from "@ggv/shared";
import basemapLayers from "@ggv/shared/basemap-layers";
import * as Sentry from "@sentry/react-native";
import { APP_CONFIG_URL, CONVEX_URL, SENTRY_DSN } from "./config";
import { ensureMapAssets, type MapAssetUrls } from "./map/mapAssets";
import { buildMobileStyle } from "./map/mobileStyle";
import { useDeviceLocation } from "./useDeviceLocation";
import { villageSnapshot } from "./villageSnapshot";
import { GpsPermission } from "./screens/GpsPermission";
import { Welcome } from "./screens/Welcome";
import { Navigation } from "./screens/Navigation";
import { Arrived } from "./screens/Arrived";
import { ExitComplete } from "./screens/ExitComplete";
import { Body, Button, Diamond, Eyebrow, Modal, Title } from "./ui";
import { theme } from "./theme";

// Events are only sent from release builds; `Sentry.wrap` below adds the touch breadcrumbs.
Sentry.init({ dsn: SENTRY_DSN, enabled: !__DEV__, sendDefaultPii: false });

// `unsavedChangesWarning` registers a `window` listener that does not exist in React Native.
const convex = new ConvexReactClient(CONVEX_URL, { unsavedChangesWarning: false });

const BLOCK_LABELS = blockLabelsGeoJSON();
const EMPTY_FC: FeatureCollection = { type: "FeatureCollection", features: [] };
const ROUTE_ARROW = require("../assets/map/route-arrow.png");
const LOGO = require("../../web/src/assets/img/ggv.png");
const BELL = require("../../web/src/assets/audio/arrival-bell.mp3");
/** The FOSSGIS routing servers' terms: a User-Agent naming the app, not the HTTP library's. */
const OSRM_HEADERS = {
  "User-Agent": `MyGGV-GPS/${Constants.expoConfig?.version} (${Platform.OS}; +https://myggv.com/gps-support)`,
};

/** Keeps the screen on for as long as it is mounted (rendered only while navigating). */
function NavigationKeepAwake() {
  useKeepAwake("navigation");
  return null;
}

function Root({ assets }: { assets: MapAssetUrls }) {
  const style = useMemo(
    () => buildMobileStyle(assets, basemapLayers as unknown as LayerSpecification[]),
    [assets]
  );
  const [mapReady, setMapReady] = useState(false);
  const [routeLine, setRouteLine] = useState<RouteGeometry | null>(null);
  const cameraRef = useRef<CameraRef>(null);
  const insets = useSafeAreaInsets();
  const panListeners = useRef(new Set<() => void>());

  const { userLocation, active: gpsOn, start, stop: stopLocation } = useDeviceLocation();
  /** From the navigation pill, after the user first continued without GPS. */
  const enableGps = async () => {
    const status = await start();
    if (status === "blocked" || status === "approximate") Linking.openSettings();
  };
  const bell = useAudioPlayer(BELL);

  const flow = useNavigationFlow(userLocation, () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    bell.seekTo(0);
    bell.play();
  });
  const { navState, destination, showArrivedModal } = flow;
  const navigating = navState === "navigating";
  // Terminal screen: the GPS watch would only drain the battery under "Safe Travels".
  useEffect(() => {
    if (navState === "exit-complete") stopLocation();
  }, [navState, stopLocation]);

  const { steps, routeSource, routeGeoJSON, isRecalculating } = useRouting(
    mapReady,
    userLocation,
    destination,
    setRouteLine,
    () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),
    OSRM_HEADERS
  );

  const driver = useMemo<CameraDriver | null>(
    () =>
      mapReady
        ? {
            jumpTo: (o) => cameraRef.current?.jumpTo(o),
            easeTo: (o) => cameraRef.current?.easeTo({ ...o, easing: "linear" }),
            onUserPan: (cb) => {
              panListeners.current.add(cb);
              return () => {
                panListeners.current.delete(cb);
              };
            },
          }
        : null,
    [mapReady]
  );
  useCourseUpCamera(driver, navigating, userLocation);
  // Without GPS nothing follows the user: frame the destination instead.
  useEffect(() => {
    if (!driver || !navigating || gpsOn || !destination) return;
    driver.jumpTo({ center: destination.coordinates, bearing: 0, pitch: 0, zoom: NAV_ZOOM });
  }, [driver, navigating, gpsOn, destination]);

  const liveBlocks = useQuery(anyApi.locations.blocks) as string[] | undefined;

  return (
    <View style={styles.root}>
      <Map
        style={styles.root}
        mapStyle={style}
        compass={false}
        logo={false}
        // The credit lives in the navigation strip's ⓘ (Navigation.tsx): the native dialog could
        // show only the tileset's "© OpenStreetMap", without the links the terms require.
        attribution={false}
        touchRotate={false}
        onDidFinishLoadingStyle={() => setMapReady(true)}
        onRegionWillChange={(e) => {
          if (e.nativeEvent.userInteraction) panListeners.current.forEach((cb) => cb());
        }}
      >
        <Camera
          ref={cameraRef}
          initialViewState={{ center: VILLAGE_CENTER, zoom: MAP_INITIAL_ZOOM }}
          maxBounds={[
            VILLAGE_BOUNDS.west,
            VILLAGE_BOUNDS.south,
            VILLAGE_BOUNDS.east,
            VILLAGE_BOUNDS.north,
          ]}
        />
        <Images images={{ "route-arrow": ROUTE_ARROW }} onImageMissing={() => {}} />

        <GeoJSONSource id="block-labels" data={BLOCK_LABELS}>
          <Layer
            id="block-labels"
            type="symbol"
            // Same layout as web; only the font name differs (the on-disk glyph alias).
            layout={{ ...BLOCK_LABEL_LAYOUT, "text-font": ["noto-sans-regular"] }}
            paint={{ ...BLOCK_LABEL_PAINT }}
          />
        </GeoJSONSource>

        <GeoJSONSource id="route" data={routeLine ?? EMPTY_FC}>
          <Layer
            id="route-outline"
            type="line"
            layout={{ ...ROUTE_OUTLINE_LAYOUT }}
            paint={{ ...ROUTE_OUTLINE_PAINT }}
          />
          <Layer
            id="route-line"
            type="line"
            layout={{ ...ROUTE_LINE_LAYOUT }}
            paint={{ ...ROUTE_LINE_PAINT }}
          />
          <Layer id="route-arrows" type="symbol" layout={{ ...ROUTE_ARROW_LAYOUT }} />
        </GeoJSONSource>

        <GeoJSONSource
          id="arrival-zone"
          data={
            destination
              ? {
                  type: "Feature",
                  properties: {},
                  geometry: { type: "Point", coordinates: destination.coordinates },
                }
              : EMPTY_FC
          }
        >
          <Layer id="arrival-zone-circle" type="circle" paint={ARRIVAL_ZONE_PAINT as never} />
        </GeoJSONSource>

        {navigating && userLocation ? (
          <Marker lngLat={[userLocation.longitude, userLocation.latitude]} anchor="center">
            <View style={styles.userDot}>
              <View style={styles.userArrow} />
            </View>
          </Marker>
        ) : null}
        {navigating && destination ? (
          // Tip on the destination: the rotated pin's lower corner meets the box's bottom edge.
          <Marker lngLat={destination.coordinates} anchor="bottom">
            <View style={styles.destBox}>
              <View style={styles.destPin}>
                <View style={styles.destCentre} />
              </View>
            </View>
          </Marker>
        ) : null}
      </Map>

      {navigating ? <NavigationKeepAwake /> : null}
      {/* Paper under the status bar, so the clock never sits on map labels; before the overlays,
          which draw over it. */}
      {navigating ? (
        <View pointerEvents="none" style={[styles.statusFade, { height: insets.top * 2 }]} />
      ) : null}

      {navState === "gps-permission" ? (
        <GpsPermission isMapReady={mapReady} start={start} onContinue={flow.showWelcome} />
      ) : null}
      {navState === "welcome" ? (
        <Welcome
          blocks={liveBlocks ?? villageSnapshot.blocks}
          onSelectDestination={flow.selectDestination}
        />
      ) : null}
      {navigating && !showArrivedModal ? (
        <Navigation
          distanceRemaining={flow.distanceRemaining}
          destination={destination}
          steps={steps}
          routeSource={routeSource}
          routeGeoJSON={routeGeoJSON}
          userLocation={userLocation}
          isRecalculating={isRecalculating}
          onCancel={flow.cancelNavigation}
          gpsOn={gpsOn}
          onEnableGps={enableGps}
        />
      ) : null}
      {navState === "exit-complete" ? <ExitComplete /> : null}
      {showArrivedModal ? (
        <Arrived
          destination={destination}
          onNavigateAgain={flow.navigateAgain}
          onExitVillage={flow.exitVillage}
        />
      ) : null}
      {/* After the overlays, so their paper fade never covers it; the turn sign and the arrival
          card take its place while navigating. */}
      {!navigating ? (
        <View pointerEvents="none" style={[styles.logo, { top: insets.top + theme.logoGap }]}>
          <Image source={LOGO} style={styles.logoImage} resizeMode="contain" />
        </View>
      ) : null}
    </View>
  );
}

function AppContent() {
  const [assets, setAssets] = useState<MapAssetUrls | null>(null);
  // Setting state to a thrown value lets the render below rethrow it to the error boundary.
  const [error, setError] = useState<unknown>(null);
  const [updateRequired, setUpdateRequired] = useState(false);
  useEffect(() => {
    ensureMapAssets().then(setAssets, setError);
    // Offline or unreachable floor: skipped. It must never stand between a user and the map.
    fetch(`${APP_CONFIG_URL}?t=${Date.now()}`)
      .then((response) => response.json())
      .then((floor: { minIos?: string; minAndroid?: string }) => {
        const min = Platform.OS === "ios" ? floor.minIos : floor.minAndroid;
        const version = Constants.expoConfig?.version;
        if (min && version && isBelowVersion(version, min)) setUpdateRequired(true);
      })
      .catch(() => {});
  }, []);
  if (error) throw error;
  if (updateRequired) return <UpdateRequired />;
  if (!assets) return null;

  return (
    <SafeAreaProvider>
      <ConvexProvider client={convex}>
        <Root assets={assets} />
      </ConvexProvider>
    </SafeAreaProvider>
  );
}

function ErrorFallback({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={styles.errorScreen}>
      <Modal>
        <Diamond name="alert" />
        <Eyebrow />
        <Title en={COPY.error.title.en} tl={COPY.error.title.tl} />
        <Body en={COPY.error.unexpected.en} />
        <Body en={COPY.error.reloadPrompt.en} tl={COPY.error.reloadPrompt.tl} />
        <Button label={COPY.error.retry.en} onPress={onRetry} />
      </Modal>
    </View>
  );
}

/** No way past it but the store: a version below the floor has lost its backend contract. */
function UpdateRequired() {
  return (
    <View style={styles.errorScreen}>
      <Modal>
        <Diamond name="alert" />
        <Eyebrow />
        <Title en={COPY.forceUpdate.title.en} tl={COPY.forceUpdate.title.tl} />
        <Body en={COPY.forceUpdate.body.en} tl={COPY.forceUpdate.body.tl} />
        <Button
          label={COPY.forceUpdate.button.en}
          onPress={() => Linking.openURL(Platform.OS === "ios" ? STORE_URL.ios : STORE_URL.android)}
        />
      </Modal>
    </View>
  );
}

function App() {
  return (
    <>
      {/* Every screen is light (paper, light map); Android draws white icons by default. */}
      <StatusBar barStyle="dark-content" />
      <Sentry.ErrorBoundary fallback={({ resetError }) => <ErrorFallback onRetry={resetError} />}>
        <AppContent />
      </Sentry.ErrorBoundary>
    </>
  );
}

export default Sentry.wrap(App);

const styles = StyleSheet.create({
  root: { flex: 1 },
  errorScreen: {
    flex: 1,
    justifyContent: "flex-end",
    padding: 10,
    paddingBottom: 34,
    backgroundColor: theme.map,
  },
  logo: {
    position: "absolute",
    alignSelf: "center",
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.hairline,
    boxShadow: theme.shadow.chip,
  },
  logoImage: { width: 97, height: 32 },
  userDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 4,
  },
  // Up is the direction of travel: the map is course-up.
  userArrow: {
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderBottomWidth: 16,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderBottomColor: ROUTE_LINE_PAINT["line-color"],
  },
  statusFade: { position: "absolute", top: 0, left: 0, right: 0, backgroundImage: theme.fadeTop },
  // The web `.dest-marker-pin`: a sun teardrop in a sign-green rim, point down. The sun alone is
  // 1.0:1 on #ccc land; the green rim carries the contrast (4.8:1 or more on every basemap fill).
  destBox: { width: 42, height: 42, alignItems: "center", justifyContent: "center" },
  destPin: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderBottomLeftRadius: 0,
    backgroundColor: theme.sun,
    borderWidth: 3,
    borderColor: theme.cta,
    alignItems: "center",
    justifyContent: "center",
    transform: [{ rotate: "-45deg" }],
  },
  destCentre: { width: 10, height: 10, borderRadius: 5, backgroundColor: theme.cta },
});
