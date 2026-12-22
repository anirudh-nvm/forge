import { useRef } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import type { NoticeAction } from "../../mentor/MemoryNotice";
import MemoryLine from "./MemoryLine";
import MessageBubble, { type ChatMessage } from "./MessageBubble";
import TypingIndicator from "./TypingIndicator";

type Props = {
  messages: ChatMessage[];
  thinking: boolean;
  onAnswer: (message: ChatMessage, action: NoticeAction) => void;
  onOpenKnown: () => void;
};

/** The conversation itself, the same in every chat with Forge. */
export default function ChatThread({ messages, thinking, onAnswer, onOpenKnown }: Props) {
  const scroll = useRef<ScrollView>(null);
  const toEnd = () => scroll.current?.scrollToEnd({ animated: true });
  return (
    <ScrollView
      ref={scroll}
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
      onContentSizeChange={toEnd}
      // The keyboard or a card took some of the room.
      onLayout={toEnd}
    >
      {messages.map((msg) => (
        <View key={msg.id}>
          <MessageBubble message={msg} />
          {msg.notice && <MemoryLine notice={msg.notice} onAction={(action) => onAnswer(msg, action)} onOpen={onOpenKnown} />}
        </View>
      ))}
      {thinking && <TypingIndicator label="forge is thinking" />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 12, justifyContent: "center" },
});
