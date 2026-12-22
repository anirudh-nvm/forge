import { useEffect, useMemo, useState } from "react";
import { Alert, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation, usePreventRemove } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";
import { useConversation } from "../ai/ConversationProvider";
import ChangeCard from "../components/conversation/ChangeCard";
import ChatThread from "../components/conversation/ChatThread";
import Composer from "../components/conversation/Composer";
import { Colors } from "../constants/colors";
import { FontFamily, Typography } from "../constants/typography";
import { useForge } from "../context/ForgeContext";
import { activeSessionId } from "../day/ApplyChanges";
import { dayAhead } from "../day/DayAhead";
import { placeChanges } from "../day/PlaceChanges";
import { said, useMentorChat } from "../hooks/useMentorChat";
import type { Attachment } from "../media/Attachments";
import { answerOffline, type PlannedDay } from "../mentor/MentorChanges";
import { soundsLikeDanger } from "../mentor/ToldMemory";
import type { MissReason } from "../types/commitment";
import { dayMinutesNow } from "../utils/timeUtils";

type Nav = NativeStackNavigationProp<RootStackParamList, "Talk">;

const CLOCK_MS = 30 * 1000;
/** The top lines stop growing here, so very large text still leaves room for the conversation. */
const HEADER_SCALE = 1.4;
const OPENING = "want to change or add something today?";

function useClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Talking to Forge once the day is planned. Today only changes when they tap "update today". */
export default function TalkScreen() {
  const navigation = useNavigation<Nav>();
  const { todayPlan, currentSession, personality, applyChanges } = useForge();
  const { canAttach } = useConversation();
  const chat = useMentorChat(OPENING);
  const { changes, setChanges, say, unheard } = chat;
  const clock = useClock();
  const [saving, setSaving] = useState(false);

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
  const unsaved = !!placed && placed.rows.length > 0 && !saving && !dayCanWait;

  usePreventRemove(unsaved, ({ data }) => {
    Alert.alert("leave without updating today?", undefined, [
      { text: "stay", style: "cancel" },
      { text: "leave", style: "destructive", onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  const handleSend = async (attachments: Attachment[]) => {
    const typed = chat.input.trim();
    if (!todayPlan || chat.thinking || saving || (!typed && attachments.length === 0)) return;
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

  const handleUpdate = async () => {
    if (!placed || saving) return;
    setSaving(true);
    try {
      const result = await applyChanges(changes, placed);
      if (result.ok) {
        setChanges([]);
        say({ role: "forge", text: "today is updated." });
      } else if (result.placed.rows.length === 0) {
        setChanges([]);
        say({ role: "forge", text: result.placed.question ?? "that's already how today looks." });
      } else {
        say({ role: "forge", text: "your day moved on while we talked. have another look." });
      }
    } finally {
      setSaving(false);
    }
  };

  const unexplained = placed?.rows.find((r) =>
    r.kind === "let_go" && changes.some((c) => c.type === "drop" && c.id === r.id && !c.reason && !c.tomorrow)
  );
  // The question needs the room the keyboard takes: with it open, the card hides Forge's reply.
  const askingId = showCard ? unexplained?.id : undefined;
  useEffect(() => {
    if (askingId) Keyboard.dismiss();
  }, [askingId]);
  const ahead = todayPlan ? dayAhead(todayPlan, now, activeId) : null;

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <View style={styles.header}>
          <View style={styles.lines}>
            {ahead ? (
              <>
                <Text style={styles.now} accessibilityRole="header" maxFontSizeMultiplier={HEADER_SCALE}>{ahead.now}</Text>
                {ahead.next !== "" && <Text style={styles.next} maxFontSizeMultiplier={HEADER_SCALE}>{ahead.next}</Text>}
              </>
            ) : (
              <Text style={styles.now}>there's no plan for today yet.</Text>
            )}
          </View>
          <Pressable style={styles.close} onPress={() => navigation.goBack()} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.closeText} maxFontSizeMultiplier={HEADER_SCALE}>close</Text>
          </Pressable>
        </View>

        <ChatThread messages={chat.messages} thinking={chat.thinking} onAnswer={chat.answer} onOpenKnown={() => navigation.navigate("Known")} />

        {showCard && placed && (
          <ScrollView style={styles.cardArea} contentContainerStyle={styles.cardContent} keyboardShouldPersistTaps="handled">
            <ChangeCard
              placed={placed}
              asking={unexplained ? { id: unexplained.id, name: unexplained.name } : null}
              onReason={handleReason}
              onUpdate={handleUpdate}
              busy={saving}
            />
          </ScrollView>
        )}

        {unheard && !chat.thinking && (
          <View style={styles.unheard}>
            <Text style={styles.next}>your voice note is still here.</Text>
            <Pressable
              accessibilityRole="button"
              style={styles.again}
              onPress={() => handleSend([...(chat.attachment ? [chat.attachment] : []), unheard])}
            >
              <Text style={styles.againText}>send again</Text>
            </Pressable>
          </View>
        )}

        {todayPlan && (
          <View style={styles.footer}>
            <Composer
              value={chat.input}
              onChangeText={chat.setInput}
              attachment={chat.attachment}
              onAttachmentChange={chat.setAttachment}
              onSend={handleSend}
              busy={chat.thinking || saving}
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
  header: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 16, paddingHorizontal: 24, paddingTop: 24 },
  lines: { flex: 1, gap: 4 },
  now: { fontSize: Typography.headline, fontFamily: FontFamily.semibold, color: Colors.primary },
  next: { fontSize: Typography.footnote, lineHeight: Typography.footnote * 1.5, fontFamily: FontFamily.regular, color: Colors.secondary },
  close: { minHeight: 44, minWidth: 44, alignItems: "flex-end" },
  closeText: { fontSize: Typography.callout, fontFamily: FontFamily.regular, color: Colors.secondary },
  cardArea: { flexGrow: 0, maxHeight: "55%" },
  cardContent: { paddingHorizontal: 24 },
  unheard: { marginHorizontal: 24, marginBottom: 12, padding: 16, gap: 8, borderRadius: 20, backgroundColor: Colors.surface },
  again: { minHeight: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: Colors.primary },
  againText: { fontSize: Typography.callout, fontFamily: FontFamily.medium, color: Colors.background },
  footer: { paddingHorizontal: 16, paddingBottom: 16 },
});
