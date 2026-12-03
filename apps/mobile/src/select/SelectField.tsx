import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { theme } from "../theme";

export type SelectOption = { label: string; value: string };

export type SelectProps = {
  /** The caption over the field: "Block", "Lot". */
  caption: string;
  value: string;
  /** Shown while nothing is chosen; never a choosable option, like the web `<option value="" disabled>`. */
  placeholder: { en: string; tl: string };
  options: SelectOption[];
  onChange: (value: string) => void;
  enabled: boolean;
};

/**
 * The caption over a native picker, the web `.welcome-plate` caption. Screen readers get the
 * caption from the picker's own label, so this copy is hidden from them.
 */
export function SelectField({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.caption} accessibilityElementsHidden importantForAccessibility="no">
        {caption}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { width: "100%", gap: 6 },
  caption: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 2.2,
    textTransform: "uppercase",
    color: theme.muted,
  },
});
