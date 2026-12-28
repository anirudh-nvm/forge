import { Pressable, StyleSheet, Text } from "react-native";
import { Colors } from "../../constants/colors";
import { Type } from "../../constants/typography";
import { noticeText, type MemoryNotice, type NoticeAction } from "../../mentor/MemoryNotice";
import FadeInView from "../ui/FadeInView";

type Props = {
  notice: MemoryNotice;
  onAction: (action: NoticeAction) => void;
  onOpen: () => void;
};

export default function MemoryLine({ notice, onAction, onOpen }: Props) {
  const line = noticeText(notice);
  if (!line) return null;
  const opens = notice.state === "saved" || notice.state === "full";

  return (
    <FadeInView duration={250} style={styles.row}>
      <Pressable
        style={styles.words}
        onPress={onOpen}
        disabled={!opens}
        accessibilityRole={opens ? "button" : "text"}
        accessibilityHint={opens ? "opens what forge knows" : undefined}
      >
        <Text style={Type.small}>{line.text}</Text>
      </Pressable>
      {line.actions.map((action) => (
        <Pressable key={action} style={styles.action} onPress={() => onAction(action)} accessibilityRole="button">
          <Text style={[Type.small, styles.actionText]}>{action}</Text>
        </Pressable>
      ))}
    </FadeInView>
  );
}

const styles = StyleSheet.create({
  row: { alignSelf: "flex-start", maxWidth: "95%", flexDirection: "row", alignItems: "center", marginTop: -6, marginBottom: 6, paddingLeft: 14 },
  words: { flexShrink: 1, minHeight: 44, justifyContent: "center" },
  action: { minWidth: 44, minHeight: 44, paddingHorizontal: 10, alignItems: "center", justifyContent: "center" },
  actionText: { color: Colors.primary },
});
