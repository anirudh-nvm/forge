import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

export type RootStackParamList = {
  Conversation: undefined;
  Today: undefined;
  Adjustment: undefined;
  Commitment: { commitmentId: string };
  Session: undefined;
  Reflection: undefined;
  WeeklyLetter: undefined;
  Known: undefined;
  OnboardingWelcome: undefined;
  OnboardingName: undefined;
  OnboardingLifeSeason: undefined;
  OnboardingDirection: undefined;
  OnboardingPriorities: undefined;
  OnboardingPersonality: undefined;
  OnboardingReady: undefined;
  OnboardingExplainer: undefined;
};

export type ScreenNavigationProp<T extends keyof RootStackParamList> =
  NativeStackNavigationProp<RootStackParamList, T>;
