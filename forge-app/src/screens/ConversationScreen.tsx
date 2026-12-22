import { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";
import { Colors } from "../constants/colors";
import { FontFamily, Typography } from "../constants/typography";
import FadeInView from "../components/ui/FadeInView";
import Composer from "../components/conversation/Composer";
import MessageBubble, { type ChatMessage } from "../components/conversation/MessageBubble";
import TypingIndicator from "../components/conversation/TypingIndicator";
import { useConversation } from "../ai/ConversationProvider";
import type { MentorTurnResult } from "../ai/services/MentorConversationService";
import { loadMentorEvidence } from "../mentor/MentorEvidence";
import type { MentorPersonality } from "../onboarding/OnboardingTypes";
import type { MediaPart } from "../ai/types/AIResponse";
import {
  AttachmentTooLargeError,
  MAX_VIDEO_SECONDS,
  discardVoiceNote,
  readAttachments,
  type Attachment,
} from "../media/Attachments";
import ChatMemorySurface, { type MemoryInsight } from "../components/intelligence/ChatMemorySurface";
import ChatPredictionSurface from "../components/intelligence/ChatPredictionSurface";
import HigherSelfSurface from "../components/intelligence/HigherSelfSurface";
import { useForge } from "../context/ForgeContext";
import { getPersonalizedGreeting } from "../utils/greeting";
import { resetForge } from "../engine/ResetEngine";
import type { EnergyLevel, ReferenceContext } from "../types/companion";
import {
  createThread,
  saveThread,
  updateThreadEnergy,
  updateThreadStatus,
  getYesterdayThread,
  getReferenceContext,
  getEnergyResponse,
} from "../ai/ConversationThreadEngine";
import { buildChatMemoryContext } from "../ai/ChatMemoryContext";
import { buildPredictionContext } from "../ai/PredictionContext";
import { buildHigherSelfChatContext } from "../ai/HigherSelfContext";
import type { Prediction } from "../memory/PredictionEngine";
import type { HigherSelfMessage } from "../memory/HigherSelf";
import { carryOverQuestion, carryOverText, stillCarried, type CarriedPromise } from "../day/CarryOver";
import { StorageEngine } from "../storage/StorageEngine";
import { DIRECTION_SUGGESTIONS, normalizeDirection } from "../identity/IdentityLink";
import {
  acceptProposal,
  declineProposal,
  loadLearningPrompt,
  resolveExperiment,
  type LearningPrompt,
} from "../learning/LearningFlow";
import { DEFAULT_WAKE_MINUTES, forgeDate, formatWake, isBeforeWake, wakeTimeOn } from "../day/ForgeDay";

// After "not now", don't ask who they're becoming again for a week.
const DIRECTION_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

function learningChoiceLabels(prompt: LearningPrompt): [string, string] {
  return prompt.kind === "proposal" ? ["try it", "not now"] : ["keep it", "go back"];
}

type Nav = NativeStackNavigationProp<RootStackParamList, "Conversation">;

type ArrivalPhase =
  | "greeting"
  | "energy_ask"
  | "energy_ack"
  | "yesterday_ref"
  | "late_ask"
  | "wake_ask"
  | "direction_ask"
  | "carry_ask"
  | "learn_ask"
  | "planning_ask"
  | "planning_complete";

const WAKE_OPTIONS = [6 * 60, 7 * 60, 8 * 60, 9 * 60, 10 * 60];

const ENERGY_OPTIONS: { label: string; level: EnergyLevel }[] = [
  { label: "tired", level: "tired" },
  { label: "okay", level: "neutral" },
  { label: "good", level: "good" },
  { label: "energized", level: "energized" },
];

export default function ConversationScreen() {
  const navigation = useNavigation<Nav>();
  const { generateTodayPlan, startNextDayEarly, userName, lifeDirection, setLifeDirection, priorities } = useForge();
  const { converse, canAttach } = useConversation();
  const [phase, setPhase] = useState<ArrivalPhase>("greeting");
  const [inputText, setInputText] = useState("");
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  // Today as understood so far. Nothing is planned until the user says so.
  const [day, setDay] = useState("");
  // A voice note that didn't get through, kept so it needn't be said twice.
  const [unheard, setUnheard] = useState<Attachment | null>(null);
  const [mentorHasSpoken, setMentorHasSpoken] = useState(false);
  const [energy, setEnergy] = useState<EnergyLevel | undefined>(undefined);
  const [personality, setPersonality] = useState<MentorPersonality>("mentor");
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [isClarifying, setIsClarifying] = useState(false);
  const [pendingContext, setPendingContext] = useState("");
  const [isUpdating, setIsUpdating] = useState(false);
  const [referenceContext, setReferenceContext] = useState<ReferenceContext | null>(null);
  const [memoryInsights, setMemoryInsights] = useState<MemoryInsight[]>([]);
  const [activePredictions, setActivePredictions] = useState<Prediction[]>([]);
  const [higherSelfMessage, setHigherSelfMessage] = useState<HigherSelfMessage | null>(null);
  // Yesterday's unkept promises, offered back once; only planned if the user says so.
  const [carried, setCarried] = useState<CarriedPromise[]>([]);
  // The carried promises the user said yes to; the text is built at send time.
  const [carryAccepted, setCarryAccepted] = useState<CarriedPromise[]>([]);
  const carryText = carryAccepted.length > 0 ? carryOverText(carryAccepted) : "";
  const [directionSuggestions, setDirectionSuggestions] = useState<string[]>(DIRECTION_SUGGESTIONS.other);
  const [directionSnoozed, setDirectionSnoozed] = useState(false);
  // At most one thing Forge learned from past days, offered as a choice.
  const [learning, setLearning] = useState<LearningPrompt | null>(null);
  // Late at night: when the user usually wakes, and where planning starts if they plan for after sleep.
  const [wakeMinutes, setWakeMinutes] = useState<number | null>(null);
  const [startAt, setStartAt] = useState<Date | null>(null);
  // Questions are asked in a chain within one handler; refs let a later
  // question see what an earlier step just reloaded.
  const carriedRef = useRef<CarriedPromise[]>([]);
  const learningRef = useRef<LearningPrompt | null>(null);
  const startAtRef = useRef<Date | null>(null);
  const scrollViewRef = useRef<ScrollView>(null);

  useEffect(() => {
    (async () => {
      const thread = createThread();
      await saveThread(thread);

      const owed = await StorageEngine.loadCarryOver().catch(() => [] as CarriedPromise[]);
      setCarried(owed);
      carriedRef.current = owed;
      setWakeMinutes(await StorageEngine.loadWakeMinutes().catch(() => null));
      const chosen = await StorageEngine.loadPersonality().catch(() => null);
      if (chosen) setPersonality(chosen);
      const profile = await StorageEngine.loadUserProfile().catch(() => null);
      if (profile?.lifeSeason) setDirectionSuggestions(DIRECTION_SUGGESTIONS[profile.lifeSeason]);
      const skippedAt = await StorageEngine.loadDirectionSkippedAt().catch(() => null);
      setDirectionSnoozed(!!skippedAt && Date.now() - Date.parse(skippedAt) < DIRECTION_SNOOZE_MS);
      const prompt = await loadLearningPrompt(forgeDate()).catch(() => null);
      setLearning(prompt);
      learningRef.current = prompt;

      const yesterday = await getYesterdayThread();
      const refContext = getReferenceContext(yesterday);
      setReferenceContext(refContext);

      // Load memory insights for chat surface
      const chatMemory = await buildChatMemoryContext().catch(() => null);
      if (chatMemory && chatMemory.insights.length > 0) {
        setMemoryInsights(chatMemory.insights);
      }

      // Load predictions for chat surface
      const predContext = await buildPredictionContext("").catch(() => null);
      if (predContext && predContext.predictions.length > 0) {
        setActivePredictions(predContext.predictions);
      }

      // Load Higher Self message
      const hsContext = await buildHigherSelfChatContext().catch(() => null);
      if (hsContext && hsContext.message) {
        setHigherSelfMessage(hsContext.message);
      }
    })();
  }, []);

  useEffect(() => {
    if (phase !== "greeting") return;

    const timer = setTimeout(() => {
      setPhase("energy_ask");
      const question = referenceContext?.question ?? "how are you feeling today?";
      setChatHistory([{ role: "forge", text: question }]);
    }, 1200);

    return () => clearTimeout(timer);
  }, [phase, referenceContext]);

  useEffect(() => {
    if (
      phase === "energy_ack" ||
      phase === "yesterday_ref" ||
      phase === "planning_ask" ||
      phase === "planning_complete"
    ) {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }
  }, [phase, chatHistory]);

  const handleEnergySelect = async (level: EnergyLevel, label: string) => {
    setEnergy(level);
    await updateThreadEnergy({
      level,
      source: "self_report",
      confidence: 1.0,
    });

    setChatHistory((prev) => [...prev, { role: "user", text: label }]);

    const response = getEnergyResponse(level);
    setPhase("energy_ack");
    setChatHistory((prev) => [...prev, { role: "forge", text: response }]);

    setTimeout(() => {
      if (referenceContext?.shouldReferenceYesterday && referenceContext.yesterdayMessage) {
        setPhase("yesterday_ref");
        setChatHistory((prev) => [
          ...prev,
          { role: "forge", text: referenceContext.yesterdayMessage! },
        ]);

        setTimeout(askAboutLateNight, 2000);
      } else {
        askAboutLateNight();
      }
    }, 1200);
  };

  const askPlanning = (text = startAtRef.current ? "walk me through the day, from when you wake up." : "walk me through today.") => {
    setPhase("planning_ask");
    setChatHistory((prev) => [...prev, { role: "forge", text }]);
  };

  // Asked once, for anyone who hasn't said who they're becoming (onboarding
  // asks it now, but earlier users never answered it).
  const askAboutDirection = () => {
    if (lifeDirection || directionSnoozed) {
      askAboutCarried();
      return;
    }
    setPhase("direction_ask");
    setChatHistory((prev) => [
      ...prev,
      { role: "forge", text: "one question before we plan: who are you trying to become right now? one line is enough." },
    ]);
  };

  const handleDirection = async (text: string | null) => {
    const direction = text ? normalizeDirection(text) : "";
    setInputText("");
    if (direction) {
      await setLifeDirection(direction);
      setChatHistory((prev) => [
        ...prev,
        { role: "user", text: direction },
        { role: "forge", text: `got it. i'll connect your days to becoming ${direction}.` },
      ]);
    } else {
      await StorageEngine.saveDirectionSkippedAt(new Date().toISOString()).catch(() => {});
      setChatHistory((prev) => [...prev, { role: "user", text: "not now" }]);
    }
    askAboutCarried();
  };

  const askAboutCarried = () => {
    const carried = carriedRef.current;
    if (carried.length === 0) {
      askAboutLearning();
      return;
    }
    setPhase("carry_ask");
    setChatHistory((prev) => [...prev, { role: "forge", text: carryOverQuestion(carried) }]);
  };

  const handleCarryChoice = async (carry: boolean) => {
    await StorageEngine.clearCarryOver().catch(() => {});
    if (carry) setCarryAccepted(carried);
    setChatHistory((prev) => [
      ...prev,
      { role: "user", text: carry ? "carry it over" : "let it go" },
      { role: "forge", text: carry ? "okay, it's on today's list." : "okay, letting it go." },
    ]);
    askAboutLearning(carry ? "walk me through the rest of today." : undefined);
  };

  const askAboutLearning = (planningText?: string) => {
    const learning = learningRef.current;
    if (!learning) {
      askPlanning(planningText);
      return;
    }
    setPhase("learn_ask");
    setChatHistory((prev) => [...prev, { role: "forge", text: learning.question }]);
  };

  const handleLearningChoice = (yes: boolean) => {
    if (!learning) return;
    let reply: string;
    if (learning.kind === "proposal") {
      const name = learning.insight.title.toLowerCase();
      if (yes) {
        acceptProposal(learning.insight);
        reply = `okay. for the next week i'll plan ${name} in the ${learning.insight.to} when i can.`;
      } else {
        declineProposal(learning.insight);
        reply = "okay. i won't bring it up for a while.";
      }
    } else {
      resolveExperiment(learning.experiment, learning.result, yes);
      const name = learning.experiment.commitmentTitle.toLowerCase();
      reply = yes
        ? `done. ${name} stays in the ${learning.experiment.window ?? "same slot"}.`
        : `okay. ${name} goes back to wherever it fits best.`;
    }
    setLearning(null);
    learningRef.current = null;
    setChatHistory((prev) => [
      ...prev,
      { role: "user", text: learningChoiceLabels(learning)[yes ? 0 : 1] },
      { role: "forge", text: reply },
    ]);
    askPlanning(carryText ? "walk me through the rest of today." : undefined);
  };

  // After midnight and before the user usually wakes, planning is probably
  // for after they sleep. Ask, rather than fill the hours they'll be asleep.
  const askAboutLateNight = () => {
    const now = new Date();
    if (!isBeforeWake(now, wakeMinutes ?? DEFAULT_WAKE_MINUTES)) {
      askAboutDirection();
      return;
    }
    setPhase("late_ask");
    setChatHistory((prev) => [
      ...prev,
      { role: "forge", text: `it's ${formatWake(now.getHours() * 60 + now.getMinutes())}. planning for after you sleep?` },
    ]);
  };

  const handleLateChoice = (afterSleep: boolean) => {
    setChatHistory((prev) => [...prev, { role: "user", text: afterSleep ? "after I sleep" : "I'm still going" }]);
    if (!afterSleep) {
      setChatHistory((prev) => [...prev, { role: "forge", text: "okay, the rest of tonight then." }]);
      askAboutDirection();
      return;
    }
    if (wakeMinutes === null) {
      setPhase("wake_ask");
      setChatHistory((prev) => [...prev, { role: "forge", text: "what time do you usually wake up?" }]);
      return;
    }
    beginAfterSleep(wakeMinutes);
  };

  const handleWakeChoice = async (minutes: number) => {
    setChatHistory((prev) => [...prev, { role: "user", text: formatWake(minutes) }]);
    setWakeMinutes(minutes);
    await StorageEngine.saveWakeMinutes(minutes).catch(() => {});
    beginAfterSleep(minutes);
  };

  // Close the day that's ending (saved, unkept promises offered back), then
  // plan the new one from wake-up time.
  const beginAfterSleep = async (wake: number) => {
    const now = new Date();
    await startNextDayEarly();
    const start = wakeTimeOn(now, wake);
    setStartAt(start);
    startAtRef.current = start;
    const owed = await StorageEngine.loadCarryOver().catch(() => [] as CarriedPromise[]);
    setCarried(owed);
    carriedRef.current = owed;
    const prompt = await loadLearningPrompt(forgeDate()).catch(() => null);
    setLearning(prompt);
    learningRef.current = prompt;
    setChatHistory((prev) => [...prev, { role: "forge", text: `okay. we'll start at ${formatWake(wake)}.` }]);
    askAboutDirection();
  };

  const say = (text: string) => setChatHistory((prev) => [...prev, { role: "forge", text }]);

  const planDay = async (text: string) => {
    // Checked against everything said so far, so a follow-up message can't re-add it.
    const stillOwed = stillCarried(carryAccepted, text);
    const fullContext = [stillOwed.length > 0 ? carryOverText(stillOwed) : "", text].filter(Boolean).join("\n");

    setIsUpdating(true);
    try {
      const result = await generateTodayPlan(fullContext, startAt ? { startAt } : undefined);
      const hasCommitments = result.todayPlan.commitments.length > 0;

      // Nothing to plan yet: ask, instead of opening an empty day.
      if (!hasCommitments) {
        say(result.todayPlan.greeting);
        setPendingContext(text);
        setIsClarifying(true);
        return;
      }
      await updateThreadStatus("planning");
      setIsClarifying(false);
      setPhase("planning_complete");
      say("alright. here's how it fits.");
      // Today opens on the draft, where nothing starts until they say it looks good.
      setTimeout(() => navigation.navigate("Today"), 900);
    } catch {
      say("i couldn't put that together. try once more?");
    } finally {
      setIsUpdating(false);
    }
  };

  const handleSend = async (attachments: Attachment[]) => {
    if (isUpdating) return;
    const typed = inputText.trim();
    if (phase === "direction_ask") {
      if (typed) await handleDirection(typed);
      return;
    }
    if (!typed && attachments.length === 0) return;

    const history = chatHistory;
    const mine: ChatMessage = { role: "user", text: typed, attachments };
    setInputText("");
    setAttachment(null);
    setChatHistory([...history, mine]);

    if (isClarifying && attachments.length === 0) {
      await planDay(`${pendingContext}\n${typed}`);
      return;
    }

    // Couldn't take the attachment in: put everything back so nothing is lost.
    const giveBack = (reason: string) => {
      setChatHistory([...history, { role: "forge", text: reason }]);
      setInputText(typed);
      setAttachment(attachments.find((a) => a.kind !== "audio") ?? null);
      setUnheard(attachments.find((a) => a.kind === "audio") ?? null);
    };
    setUnheard(null);

    setIsUpdating(true);
    let result: MentorTurnResult;
    try {
      const media: MediaPart[] = await readAttachments(attachments);
      result = await converse({
        text: typed,
        media,
        history,
        daySoFar: day || (isClarifying ? pendingContext : ""),
        memories: [],
        direction: lifeDirection,
        declined: [],
        today: forgeDate(),
        evidence: await loadMentorEvidence(lifeDirection, priorities).catch(() => []),
        name: userName || undefined,
        energy,
        personality,
        now: startAt ?? new Date(),
      });
    } catch (e) {
      giveBack(
        e instanceof AttachmentTooLargeError
          ? `that's too big for me to take in. try something under ${MAX_VIDEO_SECONDS} seconds.`
          : "i couldn't open that. try again?"
      );
      return;
    } finally {
      setIsUpdating(false);
    }

    if (!result.ok) {
      // Words alone don't need the mentor: the planner on the phone reads them.
      if (attachments.length === 0) await planDay([day, typed].filter(Boolean).join("\n"));
      else giveBack("i couldn't take that in just now. it's still here, so try again in a moment, or type it.");
      return;
    }

    const { heard, reply, day: understood } = result.turn;
    attachments.forEach(discardVoiceNote);
    setChatHistory([
      ...history,
      { ...mine, text: [typed, heard].filter(Boolean).join("\n") },
      { role: "forge", text: reply },
    ]);
    setDay(understood);
    setMentorHasSpoken(true);
  };

  // Once they're talking, the conversation gets the room.
  const talking = day !== "" || isUpdating || chatHistory[chatHistory.length - 1]?.role === "user" || mentorHasSpoken;

  const handleReset = () => {
    Alert.alert("reset forge?", "this clears everything and starts fresh.", [
      { text: "cancel", style: "cancel" },
      {
        text: "reset",
        style: "destructive",
        onPress: async () => {
          await resetForge();
          navigation.reset({
            index: 0,
            routes: [{ name: "OnboardingWelcome" }],
          });
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View style={styles.resetRow}>
          <Pressable onPress={handleReset}>
            <Text style={styles.resetText}>reset forge</Text>
          </Pressable>
        </View>

        <View style={chatHistory.length > 0 ? styles.contentCompact : styles.content}>
          <FadeInView delay={200}>
            <Text style={chatHistory.length > 0 ? styles.greetingCompact : styles.greeting}>{getPersonalizedGreeting(userName)}</Text>
          </FadeInView>
        </View>

        {chatHistory.length > 0 && (
          <ScrollView
            ref={scrollViewRef}
            style={styles.chatContainer}
            contentContainerStyle={styles.chatContent}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
          >
            {chatHistory.map((msg, i) => (
              <MessageBubble key={i} message={msg} />
            ))}
            {isUpdating && <TypingIndicator label="forge is thinking" />}
          </ScrollView>
        )}

        {/* Memory Surface - shows relevant patterns during chat */}
        {memoryInsights.length > 0 && phase === "planning_ask" && !talking && (
          <FadeInView delay={500}>
            <ChatMemorySurface insights={memoryInsights} />
          </FadeInView>
        )}

        {/* Prediction Surface - shows relevant predictions during chat */}
        {activePredictions.length > 0 && phase === "planning_ask" && !talking && (
          <FadeInView delay={700}>
            <ChatPredictionSurface predictions={activePredictions} />
          </FadeInView>
        )}

        {/* Higher Self Surface - shows identity growth insights */}
        {higherSelfMessage && phase === "planning_ask" && !talking && (
          <FadeInView delay={900}>
            <HigherSelfSurface message={higherSelfMessage} />
          </FadeInView>
        )}

        {phase === "energy_ask" && (
          <FadeInView delay={200} style={styles.energyContainer}>
            <View style={styles.energyRow}>
              {ENERGY_OPTIONS.map((opt) => (
                <Pressable
                  key={opt.level}
                  style={styles.energyButton}
                  onPress={() => handleEnergySelect(opt.level, opt.label)}
                >
                  <Text style={styles.energyText}>{opt.label}</Text>
                </Pressable>
              ))}
            </View>
          </FadeInView>
        )}

        {phase === "direction_ask" && (
          <FadeInView delay={200} style={styles.energyContainer}>
            <View style={styles.energyRow}>
              {directionSuggestions.map((d) => (
                <Pressable key={d} style={styles.energyButton} onPress={() => handleDirection(d)}>
                  <Text style={styles.energyText}>{d}</Text>
                </Pressable>
              ))}
              <Pressable style={styles.energyButton} onPress={() => handleDirection(null)}>
                <Text style={styles.energyText}>not now</Text>
              </Pressable>
            </View>
          </FadeInView>
        )}

        {phase === "late_ask" && (
          <FadeInView delay={200} style={styles.energyContainer}>
            <View style={styles.energyRow}>
              <Pressable style={styles.energyButton} onPress={() => handleLateChoice(true)}>
                <Text style={styles.energyText}>after I sleep</Text>
              </Pressable>
              <Pressable style={styles.energyButton} onPress={() => handleLateChoice(false)}>
                <Text style={styles.energyText}>I'm still going</Text>
              </Pressable>
            </View>
          </FadeInView>
        )}

        {phase === "wake_ask" && (
          <FadeInView delay={200} style={styles.energyContainer}>
            <View style={styles.energyRow}>
              {WAKE_OPTIONS.map((minutes) => (
                <Pressable key={minutes} style={styles.energyButton} onPress={() => handleWakeChoice(minutes)}>
                  <Text style={styles.energyText}>{formatWake(minutes)}</Text>
                </Pressable>
              ))}
            </View>
          </FadeInView>
        )}

        {phase === "carry_ask" && (
          <FadeInView delay={200} style={styles.energyContainer}>
            <View style={styles.energyRow}>
              <Pressable style={styles.energyButton} onPress={() => handleCarryChoice(true)}>
                <Text style={styles.energyText}>carry it over</Text>
              </Pressable>
              <Pressable style={styles.energyButton} onPress={() => handleCarryChoice(false)}>
                <Text style={styles.energyText}>let it go</Text>
              </Pressable>
            </View>
          </FadeInView>
        )}

        {phase === "learn_ask" && learning && (
          <FadeInView delay={200} style={styles.energyContainer}>
            <View style={styles.energyRow}>
              {learningChoiceLabels(learning).map((label, i) => (
                <Pressable key={label} style={styles.energyButton} onPress={() => handleLearningChoice(i === 0)}>
                  <Text style={styles.energyText}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </FadeInView>
        )}

        {unheard && !isUpdating && (
          <View style={styles.dayCard}>
            <Text style={styles.dayText}>your voice note is still here.</Text>
            <Pressable accessibilityRole="button" style={styles.planButton} onPress={() => handleSend([...(attachment ? [attachment] : []), unheard])}>
              <Text style={styles.planText}>send again</Text>
            </Pressable>
          </View>
        )}

        {day !== "" && !isUpdating && !isClarifying && phase === "planning_ask" && (
          <FadeInView duration={250} style={styles.dayCard}>
            <Text style={styles.dayLabel}>today, as i understand it</Text>
            <Text style={styles.dayText}>{day}</Text>
            <Pressable accessibilityRole="button" style={styles.planButton} onPress={() => planDay(day)}>
              <Text style={styles.planText}>plan this</Text>
            </Pressable>
          </FadeInView>
        )}

        {(phase === "planning_ask" || phase === "direction_ask") && (
          <FadeInView delay={200} style={styles.footer}>
            <Composer
              value={inputText}
              onChangeText={setInputText}
              attachment={attachment}
              onAttachmentChange={setAttachment}
              onSend={handleSend}
              busy={isUpdating}
              canAttach={canAttach && phase === "planning_ask"}
            />
          </FadeInView>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  flex: {
    flex: 1,
  },
  resetRow: {
    paddingTop: 24,
    paddingRight: 24,
    alignItems: "flex-end",
  },
  resetText: {
    fontSize: Typography.footnote,
    fontFamily: FontFamily.regular,
    color: Colors.muted,
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 48,
    justifyContent: "center",
  },
  chatContainer: {
    flex: 1,
  },
  chatContent: {
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 12,
    justifyContent: "center",
  },
  contentCompact: {
    paddingHorizontal: 24,
    paddingTop: 8,
  },
  greetingCompact: {
    fontSize: Typography.headline,
    fontFamily: FontFamily.semibold,
    color: Colors.primary,
  },
  greeting: {
    fontSize: Math.round(Typography.hero * 1.1),
    fontFamily: FontFamily.semibold,
    color: Colors.primary,
    letterSpacing: -0.5,
    marginBottom: 24,
  },
  energyContainer: {
    paddingHorizontal: 24,
    paddingBottom: 16,
  },
  energyRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 8,
  },
  energyButton: {
    flexGrow: 1,
    minHeight: 44,
    justifyContent: "center",
    backgroundColor: Colors.surface,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 14,
    alignItems: "center",
  },
  energyText: {
    fontSize: Typography.callout,
    fontFamily: FontFamily.regular,
    color: Colors.primary,
  },
  dayCard: {
    marginHorizontal: 24,
    marginBottom: 12,
    padding: 16,
    gap: 8,
    borderRadius: 20,
    backgroundColor: Colors.surface,
  },
  dayLabel: {
    fontSize: Typography.footnote,
    fontFamily: FontFamily.regular,
    color: Colors.secondary,
  },
  dayText: {
    fontSize: Typography.body,
    lineHeight: Typography.body * 1.4,
    fontFamily: FontFamily.regular,
    color: Colors.primary,
  },
  planButton: {
    minHeight: 44,
    marginTop: 4,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.primary,
  },
  planText: {
    fontSize: Typography.callout,
    fontFamily: FontFamily.medium,
    color: Colors.background,
  },
  footer: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
});
