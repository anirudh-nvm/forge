import { useCallback, useEffect, useState } from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import * as LaunchScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { getAIConfig } from "./src/ai/config/env";
import DeveloperAIPanel from "./src/components/dev/DeveloperAIPanel";
import { Colors } from "./src/constants/colors";
import "./src/constants/fonts";
import { AIDevPanelProvider } from "./src/context/AIDevPanelContext";
import { OnboardingProvider } from "./src/context/OnboardingContext";
import { OpenForge } from "./src/context/OpenForge";
import { firstScreen, type Opening } from "./src/engine/LifecycleEngine";
import type { RootStackParamList } from "./src/types/navigation";

import SplashScreen from "./src/screens/SplashScreen";
import ConversationScreen from "./src/screens/ConversationScreen";
import TodayScreen from "./src/screens/TodayScreen";
import TalkScreen from "./src/screens/TalkScreen";
import CommitmentScreen from "./src/screens/CommitmentScreen";
import SessionScreen from "./src/screens/SessionScreen";
import ReflectionScreen from "./src/screens/ReflectionScreen";
import WeeklyLetterScreen from "./src/screens/WeeklyLetterScreen";
import KnownScreen from "./src/screens/KnownScreen";

import OnboardingWelcome from "./src/screens/onboarding/OnboardingWelcome";
import OnboardingCode from "./src/screens/onboarding/OnboardingCode";
import OnboardingName from "./src/screens/onboarding/OnboardingName";
import OnboardingLifeSeason from "./src/screens/onboarding/OnboardingLifeSeason";
import OnboardingDirection from "./src/screens/onboarding/OnboardingDirection";
import OnboardingPriorities from "./src/screens/onboarding/OnboardingPriorities";
import OnboardingPersonality from "./src/screens/onboarding/OnboardingPersonality";
import OnboardingExplainer from "./src/screens/onboarding/OnboardingExplainer";

// The phone's own launch screen stays up until Forge knows what to show.
void LaunchScreen.preventAutoHideAsync().catch(() => {});

const Stack = createNativeStackNavigator<RootStackParamList>();

function Opened({ opening }: { opening: Opening }) {
  // "forge" greets them once a day. After that, opening it goes straight to the day.
  const [greeting, setGreeting] = useState(opening.startsDay);
  const [devPanelOpen, setDevPanelOpen] = useState(false);
  const devPanelEnabled = getAIConfig().devPanel;

  useEffect(() => LaunchScreen.hide(), []);
  const begin = useCallback(() => setGreeting(false), []);

  if (greeting) return <SplashScreen onDone={begin} />;

  return (
    <OnboardingProvider>
      <AIDevPanelProvider enabled={devPanelEnabled} onOpen={() => setDevPanelOpen(true)}>
        <NavigationContainer>
          <Stack.Navigator
            initialRouteName={firstScreen(opening)}
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: Colors.background },
              animation: "fade",
              animationDuration: 300,
            }}
          >
            <Stack.Screen name="OnboardingWelcome" component={OnboardingWelcome} />
            <Stack.Screen name="OnboardingCode" component={OnboardingCode} />
            <Stack.Screen name="OnboardingName" component={OnboardingName} />
            <Stack.Screen name="OnboardingLifeSeason" component={OnboardingLifeSeason} />
            <Stack.Screen name="OnboardingDirection" component={OnboardingDirection} />
            <Stack.Screen name="OnboardingPriorities" component={OnboardingPriorities} />
            <Stack.Screen name="OnboardingPersonality" component={OnboardingPersonality} />
            <Stack.Screen name="OnboardingExplainer" component={OnboardingExplainer} />
            <Stack.Screen name="Today" component={TodayScreen} />
            <Stack.Screen name="Conversation" component={ConversationScreen} />
            <Stack.Screen name="Talk" component={TalkScreen} />
            <Stack.Screen name="Commitment" component={CommitmentScreen} />
            <Stack.Screen name="Session" component={SessionScreen} />
            <Stack.Screen name="Reflection" component={ReflectionScreen} />
            <Stack.Screen name="WeeklyLetter" component={WeeklyLetterScreen} />
            <Stack.Screen name="Known" component={KnownScreen} />
          </Stack.Navigator>
        </NavigationContainer>
        {devPanelEnabled && <DeveloperAIPanel visible={devPanelOpen} onClose={() => setDevPanelOpen(false)} />}
      </AIDevPanelProvider>
    </OnboardingProvider>
  );
}

export default function App() {
  return (
    <>
      <StatusBar style="light" />
      <OpenForge>{(opening) => <Opened opening={opening} />}</OpenForge>
    </>
  );
}
