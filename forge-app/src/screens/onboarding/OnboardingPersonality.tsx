import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";
import Button from "../../components/ui/Button";
import { useOnboarding } from "../../context/OnboardingContext";
import type { MentorPersonality } from "../../onboarding/OnboardingTypes";
import Step from "./Step";

const WAYS: { value: MentorPersonality; label: string; more: string }[] = [
  { value: "quiet", label: "quiet", more: "remind me, then get out of my way" },
  { value: "supportive", label: "supportive", more: "encourage me when it matters" },
  { value: "mentor", label: "mentor", more: "keep me connected to what matters" },
];

export default function OnboardingPersonality() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList, "OnboardingPersonality">>();
  const { updateData } = useOnboarding();

  const handleSelect = (personality: MentorPersonality) => {
    updateData({ personality });
    navigation.navigate("OnboardingExplainer");
  };

  return (
    <Step about="step 5 of 5" ask="how should i remind you when a promise is near?">
      {WAYS.map(({ value, label, more }) => (
        <Button key={value} kind="answer" title={label} more={more} onPress={() => handleSelect(value)} />
      ))}
    </Step>
  );
}
