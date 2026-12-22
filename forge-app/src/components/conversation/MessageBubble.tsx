import { Image, StyleSheet, Text, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { Colors } from "../../constants/colors";
import { FontFamily, Typography } from "../../constants/typography";
import FadeInView from "../ui/FadeInView";
import type { Attachment } from "../../media/Attachments";
import type { MemoryNotice } from "../../mentor/MemoryNotice";

export type ChatMessage = {
  id?: string;
  role: "user" | "forge";
  text: string;
  attachments?: Attachment[];
  /** What Forge remembered, or wants to, from this exchange. */
  notice?: MemoryNotice;
};

export function AttachmentThumb({ attachment, size }: { attachment: Attachment; size: number }) {
  if (attachment.kind === "image") {
    return (
      <Image
        source={{ uri: attachment.uri }}
        style={{ width: size, height: size, borderRadius: 14 }}
        accessibilityLabel="photo"
      />
    );
  }
  return (
    <View style={[styles.video, { width: size, height: size }]} accessible accessibilityLabel="video">
      <SymbolView name={{ ios: "video.fill", android: "videocam", web: "videocam" }} tintColor={Colors.primary} size={22} />
    </View>
  );
}

export default function MessageBubble({ message }: { message: ChatMessage }) {
  const mine = message.role === "user";
  const visuals = message.attachments?.filter((a) => a.kind !== "audio") ?? [];
  const spoken = message.attachments?.some((a) => a.kind === "audio");
  const text = message.text || (spoken ? "voice note" : "");

  return (
    <FadeInView duration={250} style={mine ? styles.mineWrap : styles.forgeWrap}>
      {visuals.map((a) => (
        <AttachmentThumb key={a.id} attachment={a} size={160} />
      ))}
      {text ? (
        <View style={[styles.bubble, mine ? styles.mine : styles.forge]}>
          {spoken && (
            <SymbolView name={{ ios: "waveform", android: "graphic_eq", web: "graphic_eq" }} tintColor={Colors.secondary} size={16} />
          )}
          <Text style={[styles.text, { color: mine ? Colors.primary : "#C9C4BD" }]}>{text}</Text>
        </View>
      ) : null}
    </FadeInView>
  );
}

const styles = StyleSheet.create({
  mineWrap: { alignSelf: "flex-end", alignItems: "flex-end", maxWidth: "80%", marginBottom: 8, gap: 6 },
  forgeWrap: { alignSelf: "flex-start", maxWidth: "85%", marginBottom: 8 },
  bubble: { flexDirection: "row", gap: 8, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 16 },
  mine: { backgroundColor: "#262523", borderBottomRightRadius: 4 },
  forge: { backgroundColor: "#1E1E1E", borderWidth: 1, borderColor: Colors.divider, borderBottomLeftRadius: 4 },
  text: { flexShrink: 1, fontSize: Typography.body, lineHeight: Typography.body * 1.4, fontFamily: FontFamily.regular },
  video: { borderRadius: 14, backgroundColor: Colors.surface, alignItems: "center", justifyContent: "center" },
});
