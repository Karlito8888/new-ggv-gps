import { useState } from "react";
import { Linking, ScrollView, StyleSheet, Text } from "react-native";
import Constants from "expo-constants";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COPY, inline } from "@ggv/shared";
import type { LocationStatus } from "../useDeviceLocation";
import { theme } from "../theme";
import { Body, Button, Diamond, Eyebrow, Modal, Title } from "../ui";

/** `onContinue` leaves for Welcome, with the location granted or without it. */
export function GpsPermission({
  isMapReady,
  start,
  onContinue,
}: {
  isMapReady: boolean;
  start: () => Promise<LocationStatus>;
  onContinue: () => void;
}) {
  const [status, setStatus] = useState<LocationStatus>("idle");
  const insets = useSafeAreaInsets();

  const enable = async () => {
    setStatus("requesting");
    const result = await start();
    setStatus(result);
    if (result === "granted") onContinue();
  };

  // Both statuses are fixed only in the system Settings.
  const toSettings = status === "blocked" || status === "approximate";
  const label = !isMapReady
    ? COPY.gps.wait.en
    : status === "requesting"
      ? COPY.gps.requesting.en
      : toSettings
        ? COPY.gps.openSettings.en
        : COPY.gps.enable.en;

  return (
    // With the refusal buttons the card outgrows a short screen: it stays below the logo and
    // scrolls instead of running off it.
    <ScrollView
      style={styles.overlay}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: insets.top + theme.logoGap + theme.logoHeight + 12,
          paddingBottom: insets.bottom + 10,
        },
      ]}
    >
      <Modal>
        <Diamond name="gps" searching={status === "requesting"} />
        <Eyebrow />
        <Title en={COPY.gps.title.en} tl={COPY.gps.title.tl} />
        <Body en={COPY.gps.description.en} tl={COPY.gps.description.tl} />
        {status === "approximate" ? (
          <Text style={styles.error}>{inline(COPY.gps.precise)}</Text>
        ) : status === "denied" || status === "blocked" ? (
          <Text style={styles.error}>{inline(COPY.gps.retry)}</Text>
        ) : null}
        <Button
          label={label}
          disabled={!isMapReady || status === "requesting"}
          // Back from Settings, the next tap must ask again: neither status is terminal.
          onPress={
            toSettings
              ? () => {
                  setStatus("idle");
                  Linking.openSettings();
                }
              : enable
          }
        />
        {/* Apple 5.1.1(iv): an alternative for whoever refuses or keeps location approximate. */}
        {toSettings || status === "denied" ? (
          <Button label={COPY.gps.skip.en} secondary onPress={onContinue} />
        ) : null}
        <Text style={styles.version}>v{Constants.expoConfig?.version}</Text>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, backgroundImage: theme.fade },
  content: { flexGrow: 1, justifyContent: "flex-end", paddingHorizontal: 10 },
  error: { marginTop: 12, fontSize: 14, color: theme.text, textAlign: "left" },
  version: {
    marginTop: 14,
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.9,
    color: theme.muted,
    textAlign: "center",
  },
});
