import { View } from "react-native";
import { Host, Picker, Text } from "@expo/ui/swift-ui";
import {
  accessibilityLabel,
  disabled,
  frame,
  pickerStyle,
  tag,
  tint,
} from "@expo/ui/swift-ui/modifiers";
import { inline } from "@ggv/shared";
import { SelectField, type SelectProps } from "./SelectField";
import { theme } from "../theme";

/** The web `<select>`: a SwiftUI menu picker under the caption. */
export function Select({ caption, value, placeholder, options, onChange, enabled }: SelectProps) {
  const chosen = options.find((o) => o.value === value)?.label;
  return (
    <SelectField caption={caption}>
      <View style={styles.box}>
        <Host matchContents={{ vertical: true }} style={styles.host}>
          <Picker
            label={caption}
            selection={value}
            onSelectionChange={(v) => onChange(String(v))}
            modifiers={[
              pickerStyle("menu"),
              tint(theme.cta),
              frame({ maxWidth: Infinity, minHeight: 44, alignment: "leading" }),
              accessibilityLabel(`${caption}: ${chosen ?? inline(placeholder)}`),
              disabled(!enabled),
            ]}
          >
            {/* The web's `<option value="" disabled>`: shown while empty, never choosable. */}
            {value ? null : (
              <Text modifiers={[tag(""), disabled(true)]}>{inline(placeholder)}</Text>
            )}
            {options.map((o) => (
              <Text key={o.value} modifiers={[tag(o.value)]}>
                {o.label}
              </Text>
            ))}
          </Picker>
        </Host>
      </View>
    </SelectField>
  );
}

const styles = {
  // A field outline, so the menu button reads as one of the two Welcome fields.
  box: {
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: theme.outline,
    borderRadius: theme.radiusSign,
    backgroundColor: theme.surface,
  },
  host: { width: "100%" as const },
};
