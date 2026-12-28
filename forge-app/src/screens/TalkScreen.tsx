import { useEffect, useMemo } from "react";
import { Alert, Keyboard, KeyboardAvoidingView, Platform, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation, usePreventRemove } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";
import ChangeCard from "../components/conversation/ChangeCard";
import ChatCard from "../components/conversation/ChatCard";
import ChatThread from "../components/conversation/ChatThread";
import Composer from "../components/conversation/Composer";
import Button from "../components/ui/Button";
import Heading from "../components/ui/Heading";
import Hello from "../components/ui/Hello";
import { Colors } from "../constants/colors";
import { LARGEST, Type } from "../constants/typography";
import { useForge } from "../context/ForgeContext";
import { activeSessionId } from "../day/ApplyChanges";
import { dayAhead } from "../day/DayAhead";
import { placeChanges } from "../day/PlaceChanges";
import { useCanAttach } from "../hooks/useCanAttach";
import { said, useMentorChat } from "../hooks/useMentorChat";
import { useMinute } from "../hooks/useMinute";
import type { Attachment } from "../media/Attachments";
import { answerOffline, type PlannedDay } from "../mentor/MentorChanges";
import { soundsLikeDanger } from "../mentor/ToldMemory";
import type { MissReason } from "../types/commitment";
import { dayMinutesNow } from "../utils/timeUtils";

type Nav = NativeStackNavigationProp<RootStackParamList, "Talk">;

/** Talking to Forge once the day is planned. Today only changes when they tap "update today". */
export default function TalkScreen() {
  const navigation = useNavigation<Nav>();
  const { todayPlan, currentSession, personality, applyChanges } = useForge();
  const canAttach = useCanAttach();
  const chat = useMentorChat();
  const { changes, setChanges, say, unheard } = chat;
  const clock = useMinute();

  const now = dayMinutesNow(clock);
  const activeId = activeSessionId(currentSession, clock);
  const placed = useMemo(
    () => (todayPlan && changes.length > 0 ? placeChanges(todayPlan, changes, now, activeId) : null),
    [todayPlan, changes, now, activeId]
  );
  /** The day can wait while they are saying something like that. */
  const last = [...chat.messages].reverse().find((m) => m.role === "user");
  const dayCanWait = !!last && soundsLikeDanger(last.text);
  const showCard = !!placed && !chat.thinking && !dayCanWait && (placed.rows.length > 0 || !!placed.question);
  const unsaved = !!placed && placed.rows.length > 0 && !dayCanWait;

  usePreventRemove(unsaved, ({ data }) => {
    Alert.alert("leave without updating today?", undefined, [
      { text: "stay", style: "cancel" },
      { text: "leave", style: "destructive", onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  const handleSend = async (attachments: Attachment[]) => {
    const typed = chat.input.trim();
    if (!todayPlan || chat.thinking || (!typed && attachments.length === 0)) return;
    const at = new Date();
    const planned: PlannedDay = { plan: todayPlan, now: dayMinutesNow(at), activeId: activeSessionId(currentSession, at), soFar: changes };
    const outcome = await chat.send(attachments, { daySoFar: "", personality, now: at, planned });
    if (outcome === "unavailable") {
      const offline = answerOffline(typed, planned, said(chat.messages));
      setChanges(offline.changes);
      say({ role: "forge", text: offline.reply });
    }
  };

  const handleReason = (id: string, reason: MissReason | "mistake") =>
    setChanges((prev) =>
      prev.map((c) => (c.type === "drop" && c.id === id ? { ...c, ...(reason === "mistake" ? { mistake: true } : { reason }) } : c))
    );

  const handleUpdate = () => {
    if (!placed) return;
    const result = applyChanges(changes, placed);
    if (!result.ok && result.placed.rows.length > 0) {
      say({ role: "forge", text: "your day moved on while we talked. have another look." });
      return;
    }
    setChanges([]);
    say({ role: "forge", text: result.ok ? "today is updated." : (result.placed.question ?? "that's already how today looks.") });
  };

  const unexplained = placed?.rows.find((r) =>
    r.kind === "let_go" && changes.some((c) => c.type === "drop" && c.id === r.id && !c.reason && !c.tomorrow)
  );
  // The question needs the room the keyboard takes: with it open, the card hides Forge's reply.
  const askingId = showCard ? unexplained?.id : undefined;
  useEffect(() => {
    if (askingId) Keyboard.dismiss();
  }, [askingId]);

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <View style={styles.top}>
          <Hello>
            <Button kind="small" title="close" onPress={() => navigation.goBack()} />
          </Hello>
          <Heading>what changed?</Heading>
          <Text style={[Type.small, styles.ahead]} maxFontSizeMultiplier={LARGEST}>
            {todayPlan ? dayAhead(todayPlan, now, activeId) : "there's no plan for today yet."}
          </Text>
        </View>

        <ChatThread messages={chat.messages} thinking={chat.thinking} onAnswer={chat.answer} onOpenKnown={() => navigation.navigate("Known")} />

        {showCard && placed && (
          <ChangeCard
            placed={placed}
            asking={unexplained ? { id: unexplained.id, name: unexplained.name } : null}
            onReason={handleReason}
            onUpdate={handleUpdate}
          />
        )}

        {unheard && !chat.thinking && (
          <ChatCard button={{ title: "send again", onPress: () => handleSend([...(chat.attachment ? [chat.attachment] : []), unheard]) }}>
            <Text style={Type.body}>your voice note is still here.</Text>
          </ChatCard>
        )}

        {todayPlan && (
          <View style={styles.footer}>
            <Composer
              value={chat.input}
              onChangeText={chat.setInput}
              attachment={chat.attachment}
              onAttachmentChange={chat.setAttachment}
              onSend={handleSend}
              busy={chat.thinking}
              canAttach={canAttach}
              typeOnlyHint="what should change?"
            />
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  top: { paddingHorizontal: 24, paddingBottom: 8 },
  ahead: { marginTop: 6 },
  footer: { paddingHorizontal: 16, paddingBottom: 12 },
});
