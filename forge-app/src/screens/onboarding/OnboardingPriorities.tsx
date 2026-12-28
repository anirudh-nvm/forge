import { useState } from "react";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";
import Button from "../../components/ui/Button";
import Field from "../../components/ui/Field";
import { useOnboarding } from "../../context/OnboardingContext";
import Step from "./Step";

const HOW_MANY = 2;

const AREAS = [
  { key: "health", label: "my health" },
  { key: "studies", label: "my studies" },
  { key: "work", label: "my work" },
  { key: "finances", label: "my finances" },
  { key: "relationships", label: "my relationships" },
  { key: "building", label: "building something" },
  { key: "promises", label: "keeping promises to myself" },
];

export default function OnboardingPriorities() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList, "OnboardingPriorities">>();
  const { updateData } = useOnboarding();
  const [chosen, setChosen] = useState<string[]>([]);
  /** Something of their own is one of the two for as long as it's written there. */
  const [ownWords, setOwnWords] = useState("");
  const priorities = [...chosen, ownWords.trim()].filter(Boolean);
  const enough = priorities.length === HOW_MANY;

  const handleContinue = () => {
    if (!enough) return;
    updateData({ priorities });
    navigation.navigate("OnboardingPersonality");
  };

  return (
    <Step
      about="step 4 of 5"
      ask="what would you like me to protect time for?"
      more="choose two. i'll use these when planning your day."
      footer={<Button title="continue" onPress={handleContinue} disabled={!enough} />}
    >
      {AREAS.map(({ key, label }) => {
        const isChosen = chosen.includes(key);
        return (
          <Button
            key={key}
            kind="answer"
            title={label}
            chosen={isChosen}
            disabled={enough && !isChosen}
            onPress={() => setChosen(isChosen ? chosen.filter((k) => k !== key) : [...chosen, key])}
          />
        );
      })}
      <Field
        value={ownWords}
        onChangeText={(text) => setOwnWords(text.toLowerCase())}
        placeholder="or something of your own"
        editable={!enough || ownWords !== ""}
        onSubmitEditing={handleContinue}
      />
    </Step>
  );
}
