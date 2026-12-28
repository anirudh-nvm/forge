import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";
import ChatCard from "../components/conversation/ChatCard";
import ChatThread from "../components/conversation/ChatThread";
import Choices from "../components/conversation/Choices";
import Composer from "../components/conversation/Composer";
import Button from "../components/ui/Button";
import Heading from "../components/ui/Heading";
import Hello from "../components/ui/Hello";
import { Colors } from "../constants/colors";
import { LARGEST, Type } from "../constants/typography";
import { useForge } from "../context/ForgeContext";
import { carryOverText, stillCarried } from "../day/CarryOver";
import { whyNothing } from "../day/NothingPlanned";
import { useArrival } from "../hooks/useArrival";
import { useCalendarOffer } from "../hooks/useCalendarOffer";
import { useCanAttach } from "../hooks/useCanAttach";
import { said, useMentorChat } from "../hooks/useMentorChat";
import type { Attachment } from "../media/Attachments";
import { careFirst } from "../mentor/NoAnswer";
import { soundsLikeDanger } from "../mentor/ToldMemory";
import { StorageEngine } from "../storage/StorageEngine";

type Nav = NativeStackNavigationProp<RootStackParamList, "Conversation">;

/** Long enough to read "here's how it fits" before the day opens. */
const BEFORE_TODAY_MS = 900;

/** The conversation that opens a day: a few questions, then their day in their own words. */
export default function ConversationScreen() {
  const navigation = useNavigation<Nav>();
  const { generateTodayPlan, personality } = useForge();
  const canAttach = useCanAttach();
  const chat = useMentorChat();
  const { messages, say, day, unheard } = chat;
  const { asking, ready, stopAsking, energy, startAt, carried, noticed, olderSelf } = useArrival(say);
  const useCalendar = useCalendarOffer(startAt, (text) => say({ role: "forge", text }));
  const [planning, setPlanning] = useState(false);
  const [planned, setPlanned] = useState(false);
  /** What they've said when it held nothing to plan. The next thing they say is added to it. */
  const [unplanned, setUnplanned] = useState<string | null>(null);
  /** Once they're talking, the conversation gets the room. */
  const [talking, setTalking] = useState(false);
  const busy = planning || chat.thinking;

  const planDay = async (text: string, agreed = false) => {
    // Checked against everything said so far, so nothing they mention again is planned twice.
    const owed = carryOverText(stillCarried(carried, text));
    setPlanning(true);
    const plan = await generateTodayPlan([owed, text].filter(Boolean).join("\n"), { startAt: startAt ?? undefined, agreed }).catch(() => null);
    setPlanning(false);
    if (!plan) {
      say({ role: "forge", text: "i couldn't put that together. try once more?" });
      return;
    }
    if (plan.commitments.length === 0) {
      say({ role: "forge", text: whyNothing(plan) });
      setUnplanned(text);
      return;
    }
    StorageEngine.clearCarryOver().catch(() => {});
    setPlanned(true);
    say({ role: "forge", text: "alright. here's how it fits." });
    // Today opens on the draft, where nothing starts until they say it looks good.
    setTimeout(() => navigation.reset({ index: 0, routes: [{ name: "Today" }] }), BEFORE_TODAY_MS);
  };

  const handleSend = async (attachments: Attachment[]) => {
    const typed = chat.input.trim();
    if (busy || (!typed && attachments.length === 0)) return;
    const earlier = said(messages);
    const worried = [typed, ...earlier].some(soundsLikeDanger);
    if (asking?.answer && !worried) {
      chat.setInput("");
      asking.answer(typed);
      return;
    }
    // Whatever was being asked can wait for another day.
    if (asking) stopAsking();
    setTalking(true);

    if (unplanned !== null && attachments.length === 0 && !worried) {
      chat.setInput("");
      say({ role: "user", text: typed });
      await planDay(`${unplanned}\n${typed}`);
      return;
    }

    const daySoFar = day || (unplanned ?? "");
    const outcome = await chat.send(attachments, { daySoFar, energy, personality, now: startAt ?? new Date() });
    if (outcome !== "unavailable") return;
    // Nobody in danger is handed a schedule.
    const care = careFirst(typed, earlier);
    if (care) say({ role: "forge", text: care });
    // Words alone don't need the mentor: the planner on the phone reads them.
    else await planDay([daySoFar, typed].filter(Boolean).join("\n"));
  };

  const openKnown = () => navigation.navigate("Known");

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <View style={styles.top}>
          <Hello>
            <Pressable onPress={openKnown} hitSlop={14} accessibilityRole="button">
              <Text style={Type.small} maxFontSizeMultiplier={LARGEST}>
                what forge knows
              </Text>
            </Pressable>
          </Hello>
          <Heading>what does today look like?</Heading>
        </View>

        <ChatThread messages={messages} thinking={busy} onAnswer={chat.answer} onOpenKnown={openKnown} />

        {ready && !talking && (noticed.length > 0 || olderSelf) && (
          <ChatCard>
            {noticed.length > 0 && (
              <>
                <Text style={Type.small}>what i've noticed</Text>
                {noticed.map((line) => (
                  <Text key={line} style={Type.body}>{line}</Text>
                ))}
              </>
            )}
            {olderSelf && <Text style={Type.body}>{olderSelf}</Text>}
          </ChatCard>
        )}

        {asking && <Choices key={asking.choices[0].label} choices={asking.choices} />}

        {unheard && !busy && (
          <ChatCard button={{ title: "send again", onPress: () => handleSend([...(chat.attachment ? [chat.attachment] : []), unheard]) }}>
            <Text style={Type.body}>your voice note is still here.</Text>
          </ChatCard>
        )}

        {ready && day !== "" && !busy && !planned && unplanned === null && (
          <ChatCard button={{ title: "plan this", onPress: () => planDay(day, true) }}>
            <Text style={Type.small}>today, as i understand it</Text>
            <Text style={Type.body}>{day}</Text>
          </ChatCard>
        )}

        {ready && !talking && useCalendar && (
          <View style={styles.offer}>
            <Button kind="quiet" title="use my calendar" onPress={useCalendar} />
          </View>
        )}

        {(ready || asking?.answer) && !planned && (
          <View style={styles.footer}>
            <Composer
              value={chat.input}
              onChangeText={chat.setInput}
              attachment={chat.attachment}
              onAttachmentChange={chat.setAttachment}
              onSend={handleSend}
              busy={busy}
              canAttach={canAttach && ready}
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
  offer: { paddingHorizontal: 24 },
  footer: { paddingHorizontal: 16, paddingBottom: 12 },
});
