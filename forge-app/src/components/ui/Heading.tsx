import { StyleSheet, Text, View } from "react-native";
import { LARGEST, Type } from "../../constants/typography";

type Props = {
  /** The small line above it. */
  about?: string | null;
  children: string;
};

/** No word is left alone on the last line. */
export const EVEN_LINES = { lineBreakStrategyIOS: "push-out", textBreakStrategy: "balanced" } as const;

/** The first thing a screen says: a small line, and under it the thing itself. */
export default function Heading({ about, children }: Props) {
  return (
    <View style={styles.heading}>
      {!!about && <Text {...EVEN_LINES} style={[Type.body, styles.about]}>{about}</Text>}
      <Text {...EVEN_LINES} style={Type.title} accessibilityRole="header" maxFontSizeMultiplier={LARGEST}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 6 },
  about: { color: Type.small.color },
});
