import { ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";
import { inviteCode } from "../../ai/InviteCode";
import Button from "../../components/ui/Button";
import FadeInView from "../../components/ui/FadeInView";
import { EVEN_LINES } from "../../components/ui/Heading";
import { Colors } from "../../constants/colors";
import { LARGEST, Type } from "../../constants/typography";

/** The first thing Forge ever says. */
export default function OnboardingWelcome() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList, "OnboardingWelcome">>();
  const begin = () =>
    inviteCode.status() === "on" ? navigation.navigate("OnboardingName") : navigation.navigate("OnboardingCode", { from: "welcome" });

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.hello}>
        <FadeInView delay={100}>
          <Text style={[Type.title, styles.words]} maxFontSizeMultiplier={LARGEST}>
            hello.
          </Text>
          <Text style={Type.title} accessibilityRole="header" maxFontSizeMultiplier={LARGEST}>
            i&apos;m forge.
          </Text>
        </FadeInView>
        <FadeInView delay={500}>
          <Text {...EVEN_LINES} style={[Type.body, styles.words]}>
            i&apos;ll help you stay accountable, adapt your plans, and remember why you started. because discipline shouldn&apos;t depend on motivation.
          </Text>
        </FadeInView>
      </ScrollView>
      <FadeInView delay={900} style={styles.footer}>
        <Button title="let's begin" onPress={begin} />
      </FadeInView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  hello: { gap: 24, paddingHorizontal: 24, paddingTop: 40, paddingBottom: 24 },
  words: { color: Colors.secondary },
  footer: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 12 },
});
