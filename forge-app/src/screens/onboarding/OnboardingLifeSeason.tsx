import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";
import Button from "../../components/ui/Button";
import { useOnboarding } from "../../context/OnboardingContext";
import type { LifeSeason } from "../../onboarding/OnboardingTypes";
import Step from "./Step";

const SEASONS: { value: LifeSeason; label: string }[] = [
  { value: "student", label: "student" },
  { value: "working_professional", label: "working professional" },
  { value: "building_something", label: "building something" },
  { value: "looking_for_work", label: "looking for work" },
  { value: "taking_a_break", label: "taking a break" },
  { value: "other", label: "other" },
];

export default function OnboardingLifeSeason() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList, "OnboardingLifeSeason">>();
  const { updateData } = useOnboarding();

  const handleSelect = (lifeSeason: LifeSeason) => {
    updateData({ lifeSeason });
    navigation.navigate("OnboardingDirection");
  };

  return (
    <Step about="step 2 of 5" ask="which best describes where you are right now?">
      {SEASONS.map(({ value, label }) => (
        <Button key={value} kind="answer" title={label} onPress={() => handleSelect(value)} />
      ))}
    </Step>
  );
}
