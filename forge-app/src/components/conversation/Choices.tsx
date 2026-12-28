import { StyleSheet, useWindowDimensions, View } from "react-native";
import Button from "../ui/Button";
import FadeInView from "../ui/FadeInView";

/** Up to this many letters of the usual size, two answers fit side by side. */
const SHORT = 12;

/** The answers to what Forge just asked, one tap each. */
export default function Choices({ choices }: { choices: { label: string; choose: () => void }[] }) {
  const { fontScale } = useWindowDimensions();
  const sideBySide = choices.every(({ label }) => label.length * fontScale <= SHORT);
  return (
    <FadeInView duration={250} style={styles.choices}>
      {choices.map(({ label, choose }) => (
        <View key={label} style={sideBySide ? styles.half : styles.whole}>
          <Button kind="answer" title={label} onPress={choose} />
        </View>
      ))}
    </FadeInView>
  );
}

const styles = StyleSheet.create({
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 24, paddingBottom: 16 },
  half: { flexGrow: 1, flexBasis: "45%" },
  whole: { width: "100%" },
});
