import type { ReactNode, Ref } from "react";
import { ScrollView, StyleSheet, Text, View, type ScrollViewProps } from "react-native";
import { Colors } from "../../constants/colors";
import { Type } from "../../constants/typography";
import Heading, { EVEN_LINES } from "./Heading";

type Props = ScrollViewProps & {
  ref?: Ref<ScrollView>;
  /** What it's about, or what came before it. */
  about?: string;
  ask: string;
  /** A sentence more, when the question needs one. */
  more?: string;
  children: ReactNode;
};

/** One question at a time: what it's about, the question, and the answers to tap. */
export default function Question({ about, ask, more, children, ...scroll }: Props) {
  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" {...scroll}>
      <View style={styles.asking}>
        <Heading about={about}>{ask}</Heading>
        {more && <Text {...EVEN_LINES} style={[Type.body, styles.more]}>{more}</Text>}
      </View>
      <View style={styles.answers}>{children}</View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { gap: 32, paddingHorizontal: 24, paddingTop: 40, paddingBottom: 24 },
  asking: { gap: 10 },
  more: { color: Colors.secondary },
  answers: { gap: 10 },
});
