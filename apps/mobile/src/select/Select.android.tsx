import { useEffect, useState } from "react";
import { View } from "react-native";
import {
  DropdownMenuItem,
  ExposedDropdownMenu,
  ExposedDropdownMenuBox,
  Host,
  RNHostView,
  Text as ComposeText,
  TextField,
  useNativeState,
} from "@expo/ui/jetpack-compose";
import { fillMaxWidth, height, menuAnchor, semantics } from "@expo/ui/jetpack-compose/modifiers";
import { inline } from "@ggv/shared";
import { Icon } from "../Icon";
import { SelectField, type SelectProps } from "./SelectField";
import { theme } from "../theme";

/** Four rows and the top of a fifth (dp): fits under either field, and the cut row says "scroll". */
const MENU_HEIGHT = 200;
/** A Material menu item's height plus the menu's vertical padding (dp), to size a short list. */
const ITEM_HEIGHT = 48;
const MENU_PADDING = 16;

/** The web `<select>`: a Material 3 exposed dropdown under the caption. */
export function Select({ caption, value, placeholder, options, onChange, enabled }: SelectProps) {
  const [open, setOpen] = useState(false);
  const chosen = options.find((o) => o.value === value)?.label ?? "";
  // The read-only field shows the chosen label; it holds its text in native state.
  const text = useNativeState(chosen);
  useEffect(() => text.set(chosen), [text, chosen]);

  return (
    <SelectField caption={caption}>
      {/* The app is light-only; a Compose host follows the device scheme unless told otherwise. */}
      <Host
        matchContents={{ vertical: true }}
        colorScheme="light"
        seedColor={theme.cta}
        style={styles.host}
      >
        <ExposedDropdownMenuBox expanded={open} onExpandedChange={enabled ? setOpen : undefined}>
          <TextField
            value={text}
            readOnly
            singleLine
            enabled={enabled}
            modifiers={[
              menuAnchor("primaryNotEditable", enabled),
              fillMaxWidth(),
              semantics({ contentDescription: `${caption}: ${chosen || inline(placeholder)}` }),
            ]}
          >
            <TextField.Placeholder>
              <ComposeText maxLines={2}>{inline(placeholder)}</ComposeText>
            </TextField.Placeholder>
            <TextField.TrailingIcon>
              <RNHostView matchContents>
                <View pointerEvents="none">
                  <Icon name="chevron" size={20} color={theme.muted} />
                </View>
              </RNHostView>
            </TextField.TrailingIcon>
          </TextField>
          {/* The menu takes the field's width by itself; its height stays capped as before. */}
          <ExposedDropdownMenu
            expanded={open}
            onDismissRequest={() => setOpen(false)}
            containerColor={theme.surface}
            modifiers={[height(Math.min(MENU_HEIGHT, options.length * ITEM_HEIGHT + MENU_PADDING))]}
          >
            {options.map((o) => (
              <DropdownMenuItem
                key={o.value}
                // The current option in brand green, like the highlighted <option> of a select.
                elementColors={{ textColor: o.value === value ? theme.primaryText : theme.text }}
                onClick={() => {
                  setOpen(false);
                  onChange(o.value);
                }}
              >
                <DropdownMenuItem.Text>
                  <ComposeText>{o.label}</ComposeText>
                </DropdownMenuItem.Text>
              </DropdownMenuItem>
            ))}
          </ExposedDropdownMenu>
        </ExposedDropdownMenuBox>
      </Host>
    </SelectField>
  );
}

const styles = { host: { width: "100%" as const } };
