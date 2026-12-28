import { useState } from "react";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";
import Button from "../../components/ui/Button";
import Field from "../../components/ui/Field";
import { useOnboarding } from "../../context/OnboardingContext";
import { DIRECTION_SUGGESTIONS, normalizeDirection } from "../../identity/IdentityLink";
import Step from "./Step";

/**
 * Identity before productivity: before choosing what to protect time for,
 * the user says who they are trying to become. Their own words are kept.
 */
export default function OnboardingDirection() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList, "OnboardingDirection">>();
  const { data, updateData } = useOnboarding();
  const [selected, setSelected] = useState<string | null>(null);
  const [ownWords, setOwnWords] = useState("");
  const direction = normalizeDirection(ownWords) || selected;

  const handleContinue = () => {
    if (!direction) return;
    updateData({ direction });
    navigation.navigate("OnboardingPriorities");
  };

  return (
    <Step
      about="step 3 of 5"
      ask="who are you trying to become?"
      more="one line is enough. i'll connect your days to it."
      footer={<Button title="continue" onPress={handleContinue} disabled={!direction} />}
    >
      {DIRECTION_SUGGESTIONS[data.lifeSeason ?? "other"].map((item) => (
        <Button
          key={item}
          kind="answer"
          title={item}
          chosen={selected === item && !ownWords}
          onPress={() => {
            setSelected(item);
            setOwnWords("");
          }}
        />
      ))}
      <Field value={ownWords} onChangeText={setOwnWords} placeholder="or in your words: becoming…" onSubmitEditing={handleContinue} />
    </Step>
  );
}
