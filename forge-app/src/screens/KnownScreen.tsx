import { useCallback, useState, useSyncExternalStore } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../types/navigation";
import { inviteCode } from "../ai/InviteCode";
import Button from "../components/ui/Button";
import Heading from "../components/ui/Heading";
import { Colors } from "../constants/colors";
import { Type, typed } from "../constants/typography";
import { useForge } from "../context/ForgeContext";
import { forgeDate } from "../day/ForgeDay";
import { clearsOn, describeMemory, groupMemories, MAX_NOTE, shortDate, type ToldMemory } from "../mentor/ToldMemory";
import { editTold, forgetAllTold, forgetTold, keepOffer, loadTold } from "../mentor/ToldMemoryStore";
import { confirmReset } from "../utils/confirmReset";
import { openPrivacyPolicy } from "../utils/privacy";

type Nav = NativeStackNavigationProp<RootStackParamList, "Known">;

function LinkButton({ label, about, onPress }: { label: string; about?: string; onPress: () => void }) {
  return (
    <Pressable style={styles.link} onPress={onPress} accessibilityRole="button" accessibilityLabel={about ? `${label}: ${about}` : label}>
      <Text style={[Type.small, styles.linkText]}>{label}</Text>
    </Pressable>
  );
}

/** Everything Forge remembers being told, for the user to read, fix or delete. */
export default function KnownScreen() {
  const navigation = useNavigation<Nav>();
  const { reset } = useForge();
  const usesGemini = useSyncExternalStore(inviteCode.subscribe, inviteCode.status) !== "none";
  const [list, setList] = useState<ToldMemory[] | null>(null);
  // Deleted ones keep their place until the page closes, so undo is where the finger is.
  const [deleted, setDeleted] = useState<string[]>([]);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [problem, setProblem] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let left = false;
      loadTold(forgeDate())
        .catch(() => [])
        .then((loaded) => {
          if (!left) setList(loaded);
        });
      return () => {
        left = true;
      };
    }, [])
  );

  // The page only shows a change once it is really saved.
  const attempt = async (save: () => Promise<void>, show: () => void) => {
    try {
      await save();
      setProblem(false);
      show();
    } catch {
      setProblem(true);
    }
  };

  const remove = (m: ToldMemory) => attempt(() => forgetTold(m.id), () => setDeleted((prev) => [...prev, m.id]));
  const restore = (m: ToldMemory) =>
    attempt(async () => void (await keepOffer({ status: "save", memory: m })), () => setDeleted((prev) => prev.filter((id) => id !== m.id)));
  const saveEdit = async () => {
    if (!editing) return;
    await attempt(() => editTold(editing.id, editing.text), () => setEditing(null));
    setList(await loadTold(forgeDate()).then((now) => (list ?? []).map((m) => now.find((n) => n.id === m.id) ?? m)).catch(() => list));
  };
  const forgetEverything = () =>
    Alert.alert("forget everything?", "this deletes everything here. it can't be undone.", [
      { text: "cancel", style: "cancel" },
      {
        text: "forget",
        style: "destructive",
        onPress: () =>
          attempt(forgetAllTold, () => {
            setList([]);
            setDeleted([]);
            setEditing(null);
          }),
      },
    ]);

  const stopGemini = () =>
    Alert.alert("stop using gemini?", "forge will still plan your days. to talk with it again, add your invite code.", [
      { text: "cancel", style: "cancel" },
      { text: "stop", style: "destructive", onPress: () => attempt(() => inviteCode.remove(), () => {}) },
    ]);

  const remaining = (list ?? []).filter((m) => !deleted.includes(m.id)).length;

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <View style={styles.top}>
          <View style={styles.flex}>
            <Heading>what forge knows</Heading>
          </View>
          <Button kind="small" title="done" onPress={() => navigation.goBack()} />
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {problem && <Text style={Type.body}>i couldn't save that. try again?</Text>}
          {list?.length === 0 && (
            <Text style={Type.body}>nothing yet. as we talk, i'll remember what matters, and you'll always see it here.</Text>
          )}

          {groupMemories(list ?? []).map((group) => (
            <View key={group.title} style={styles.group}>
              <Text style={Type.small} accessibilityRole="header">
                {group.title}
              </Text>
              {group.items.map((m) => {
                const clears = clearsOn(m);
                if (deleted.includes(m.id)) {
                  return (
                    <View key={m.id} style={styles.deleted}>
                      <Text style={Type.small}>deleted</Text>
                      <LinkButton label="undo" about={describeMemory(m)} onPress={() => restore(m)} />
                    </View>
                  );
                }
                if (editing?.id === m.id) {
                  return (
                    <View key={m.id} style={styles.item}>
                      <TextInput
                        style={[typed, styles.input]}
                        value={editing.text}
                        onChangeText={(text) => setEditing({ id: m.id, text })}
                        maxLength={MAX_NOTE}
                        multiline
                        autoFocus
                        accessibilityLabel="edit what forge knows"
                      />
                      <View style={styles.actions}>
                        <LinkButton label="save" onPress={saveEdit} />
                        <LinkButton label="cancel" onPress={() => setEditing(null)} />
                      </View>
                    </View>
                  );
                }
                return (
                  <View key={m.id} style={styles.item}>
                    <Text style={Type.body}>{describeMemory(m)}</Text>
                    <Text style={Type.small}>
                      {m.edited ? "you changed this" : `you said this on ${shortDate(m.toldOn)}`}
                      {clears ? ` · clears on ${shortDate(clears)}` : ""}
                    </Text>
                    <View style={styles.actions}>
                      <LinkButton label="edit" about={m.note} onPress={() => setEditing({ id: m.id, text: m.note })} />
                      <LinkButton label="delete" about={m.note} onPress={() => remove(m)} />
                    </View>
                  </View>
                );
              })}
            </View>
          ))}

          <Text style={Type.small}>
            these stay on this phone. when you talk to forge, they go to google's gemini so it can use them. they pass through forge's server, which keeps nothing.
          </Text>
          <View>
            <LinkButton label="privacy policy" onPress={openPrivacyPolicy} />
            {usesGemini && <LinkButton label="stop using gemini" onPress={stopGemini} />}
            {remaining > 0 && <LinkButton label="forget everything" onPress={forgetEverything} />}
            <LinkButton label="reset forge" onPress={() => confirmReset(reset)} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  top: { flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: 24, paddingTop: 12 },
  content: { gap: 24, paddingHorizontal: 24, paddingTop: 24, paddingBottom: 48 },
  group: { gap: 10 },
  item: { gap: 2, padding: 20, paddingBottom: 6, borderRadius: 20, backgroundColor: Colors.surface },
  deleted: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 20 },
  actions: { flexDirection: "row", gap: 20 },
  link: { alignSelf: "flex-start", minHeight: 44, minWidth: 44, justifyContent: "center" },
  linkText: { color: Colors.primary },
  input: { paddingVertical: 0 },
});
