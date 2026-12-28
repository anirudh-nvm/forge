export type RootStackParamList = {
  Conversation: undefined;
  Today: undefined;
  Talk: undefined;
  Commitment: { commitmentId: string };
  Session: undefined;
  Reflection: undefined;
  WeeklyLetter: undefined;
  Known: undefined;
  OnboardingWelcome: undefined;
  OnboardingCode: { from: "welcome" | "today" };
  OnboardingName: undefined;
  OnboardingLifeSeason: undefined;
  OnboardingDirection: undefined;
  OnboardingPriorities: undefined;
  OnboardingPersonality: undefined;
  OnboardingExplainer: undefined;
};
