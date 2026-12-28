import { StyleSheet, TextInput, type TextInputProps } from "react-native";
import { Colors } from "../../constants/colors";
import { typed } from "../../constants/typography";

/** A line to write on, in the shape of the answers around it. */
export default function Field(props: Omit<TextInputProps, "style">) {
  return <TextInput autoCapitalize="none" returnKeyType="done" placeholderTextColor={Colors.muted} {...props} style={[typed, styles.field, props.editable === false && styles.faint]} />;
}

const styles = StyleSheet.create({
  field: { minHeight: 56, paddingVertical: 14, paddingHorizontal: 20, borderRadius: 20, backgroundColor: Colors.surface },
  faint: { opacity: 0.4 },
});
