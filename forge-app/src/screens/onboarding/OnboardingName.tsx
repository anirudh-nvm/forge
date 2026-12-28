import { useState } from "react";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/types/navigation";
import Button from "../../components/ui/Button";
import Field from "../../components/ui/Field";
import { useOnboarding } from "../../context/OnboardingContext";
import Step from "./Step";

export default function OnboardingName() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList, "OnboardingName">>();
  const { updateData } = useOnboarding();
  const [name, setName] = useState("");
  const said = name.trim();

  const handleContinue = () => {
    if (!said) return;
    updateData({ name: said });
    navigation.navigate("OnboardingLifeSeason");
  };

  return (
    <Step about="step 1 of 5" ask="what's your name?" footer={<Button title="continue" onPress={handleContinue} disabled={!said} />}>
      <Field value={name} onChangeText={(text) => setName(text.toLowerCase())} placeholder="your name" autoFocus onSubmitEditing={handleContinue} />
    </Step>
  );
}
