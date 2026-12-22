import { useEffect, useRef, useState } from "react";
import { Alert, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { Colors } from "../../constants/colors";
import { FontFamily, Typography } from "../../constants/typography";
import { chooseFromLibrary, discardVoiceNote, takePhotoOrVideo, voiceNote, type Attachment } from "../../media/Attachments";
import { AttachmentThumb } from "./MessageBubble";

const RECORDING = { ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true };
const MAX_RECORDING_MS = 3 * 60 * 1000;
/** Shorter than this is a mis-tap, not a message. */
const MIN_RECORDING_MS = 600;
const BARS = 24;

type Props = {
  value: string;
  onChangeText: (text: string) => void;
  attachment: Attachment | null;
  onAttachmentChange: (attachment: Attachment | null) => void;
  /** Voice notes are sent as soon as they end, like in any chat. */
  onSend: (attachments: Attachment[]) => void;
  busy: boolean;
  /** False when nothing is connected that can see or listen. */
  canAttach: boolean;
  /** What the empty box says when typing is all there is. */
  typeOnlyHint?: string;
};

function askForSettings(what: string) {
  Alert.alert(`forge can't use your ${what}`, "you can allow it in settings.", [
    { text: "not now", style: "cancel" },
    { text: "open settings", onPress: () => Linking.openSettings() },
  ]);
}

function IconButton({
  icon,
  label,
  onPress,
  disabled,
  filled,
}: {
  icon: SymbolViewProps["name"];
  label: string;
  onPress: () => void;
  disabled?: boolean;
  filled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.icon,
        filled && styles.iconFilled,
        pressed && { transform: [{ scale: 0.94 }] },
        disabled && { opacity: 0.35 },
      ]}
    >
      <SymbolView name={icon} tintColor={filled ? Colors.background : Colors.secondary} size={20} />
    </Pressable>
  );
}

export default function Composer({ value, onChangeText, attachment, onAttachmentChange, onSend, busy, canAttach, typeOnlyHint = "tell me about your day..." }: Props) {
  const recorder = useAudioRecorder(RECORDING);
  const recorderState = useAudioRecorderState(recorder, 250);
  const [recording, setRecording] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [levels, setLevels] = useState<number[]>([]);
  // Starting and stopping take a moment; a second tap must not overlap them.
  const switching = useRef(false);

  const elapsed = recording ? recorderState.durationMillis : 0;

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => {
      // Decibels: about -50 is a quiet room, 0 is the loudest.
      const level = Math.max(0.08, Math.min(1, ((recorder.getStatus().metering ?? -50) + 50) / 50));
      setLevels((prev) => [...prev.slice(1 - BARS), level]);
    }, 100);
    return () => clearInterval(timer);
  }, [recording, recorder]);

  const start = async () => {
    if (switching.current) return;
    switching.current = true;
    try {
      const { granted } = await AudioModule.requestRecordingPermissionsAsync();
      if (!granted) {
        askForSettings("microphone");
        return;
      }
      setMenuOpen(false);
      setLevels([]);
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecording(true);
    } catch {
      Alert.alert("couldn't start recording", "try again in a moment.");
    } finally {
      switching.current = false;
    }
  };

  const stop = async (send: boolean) => {
    if (switching.current) return;
    switching.current = true;
    const length = recorder.getStatus().durationMillis;
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
      if (send && recorder.uri && length >= MIN_RECORDING_MS) {
        onSend([...(attachment ? [attachment] : []), voiceNote(recorder.uri)]);
      } else if (recorder.uri) {
        // Discarded means gone, not left on the phone.
        discardVoiceNote(voiceNote(recorder.uri));
      }
    } catch {
      Alert.alert("that recording didn't save", "try again in a moment.");
    } finally {
      setRecording(false);
      switching.current = false;
    }
  };

  const tooLong = elapsed >= MAX_RECORDING_MS;
  useEffect(() => {
    if (recording && tooLong) stop(true);
    // stop reads the latest recorder state itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording, tooLong]);

  const attach = async (pick: () => Promise<Attachment | null | "denied">) => {
    setMenuOpen(false);
    try {
      const picked = await pick();
      if (picked === "denied") askForSettings("camera");
      else if (picked) onAttachmentChange(picked);
    } catch {
      Alert.alert("couldn't open that", "try another photo or video.");
    }
  };

  if (recording) {
    const seconds = Math.floor(elapsed / 1000);
    return (
      <View>
        <View style={styles.bar}>
          <IconButton icon={{ ios: "xmark", android: "close", web: "close" }} label="discard recording" onPress={() => stop(false)} />
          <Text style={styles.time}>{`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}</Text>
          <View style={styles.wave} accessible accessibilityLabel="recording">
            {levels.map((level, i) => (
              <View key={i} style={[styles.waveBar, { height: 4 + level * 22 }]} />
            ))}
          </View>
          <IconButton filled icon={{ ios: "arrow.up", android: "arrow_upward", web: "arrow_upward" }} label="send voice note" onPress={() => stop(true)} />
        </View>
        <Text style={styles.notice}>your recording goes to google&apos;s gemini so forge can hear it.</Text>
      </View>
    );
  }

  const hasContent = !!value.trim() || !!attachment;

  return (
    <View>
      {menuOpen && (
        <View style={styles.menu}>
          <Pressable accessibilityRole="button" style={styles.menuItem} onPress={() => attach(takePhotoOrVideo)}>
            <Text style={styles.menuText}>take a photo or video</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.menuItem} onPress={() => attach(chooseFromLibrary)}>
            <Text style={styles.menuText}>choose from library</Text>
          </Pressable>
        </View>
      )}

      {attachment && (
        <View style={styles.preview}>
          <AttachmentThumb attachment={attachment} size={64} />
          <Text style={[styles.notice, styles.previewNotice]}>this goes to google&apos;s gemini so forge can see it.</Text>
          <IconButton icon={{ ios: "xmark", android: "close", web: "close" }} label="remove attachment" onPress={() => onAttachmentChange(null)} />
        </View>
      )}

      <View style={styles.bar}>
        {canAttach && (
          <IconButton
            icon={menuOpen ? { ios: "xmark", android: "close", web: "close" } : { ios: "plus", android: "add", web: "add" }}
            label={menuOpen ? "close menu" : "add a photo or video"}
            onPress={() => setMenuOpen((open) => !open)}
            disabled={busy}
          />
        )}
        <TextInput
          style={styles.input}
          placeholder={canAttach ? "talk, type or show me..." : typeOnlyHint}
          placeholderTextColor={Colors.muted}
          value={value}
          onChangeText={(text) => onChangeText(text.toLowerCase())}
          autoCapitalize="none"
          autoCorrect={false}
          multiline
        />
        {hasContent || !canAttach ? (
          <IconButton
            filled
            icon={{ ios: "arrow.up", android: "arrow_upward", web: "arrow_upward" }}
            label="send"
            onPress={() => {
              setMenuOpen(false);
              onSend(attachment ? [attachment] : []);
            }}
            disabled={busy || !hasContent}
          />
        ) : (
          <IconButton icon={{ ios: "mic", android: "mic", web: "mic" }} label="record a voice note" onPress={start} disabled={busy} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 4,
    minHeight: 56,
    padding: 6,
    borderRadius: 28,
    backgroundColor: Colors.surface,
  },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  iconFilled: { backgroundColor: Colors.primary },
  input: {
    flex: 1,
    maxHeight: 120,
    minHeight: 44,
    paddingTop: 12,
    paddingBottom: 12,
    paddingHorizontal: 8,
    fontSize: Typography.body,
    fontFamily: FontFamily.regular,
    color: Colors.primary,
  },
  time: {
    alignSelf: "center",
    minWidth: 38,
    fontSize: Typography.callout,
    fontFamily: FontFamily.regular,
    fontVariant: ["tabular-nums"],
    color: Colors.primary,
  },
  wave: { flex: 1, height: 44, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 3, overflow: "hidden", paddingRight: 8 },
  waveBar: { width: 3, borderRadius: 1.5, backgroundColor: Colors.secondary },
  notice: { marginTop: 8, textAlign: "center", fontSize: Typography.caption, fontFamily: FontFamily.regular, color: Colors.secondary },
  menu: { marginBottom: 8, borderRadius: 20, overflow: "hidden", backgroundColor: Colors.surface },
  menuItem: { minHeight: 48, justifyContent: "center", paddingHorizontal: 20 },
  menuText: { fontSize: Typography.body, fontFamily: FontFamily.regular, color: Colors.primary },
  preview: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 8 },
  previewNotice: { flex: 1, marginTop: 0, textAlign: "left" },
});
