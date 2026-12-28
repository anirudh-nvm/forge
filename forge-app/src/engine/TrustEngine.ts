import type { SessionOutcome, TrustEvent, TrustScore } from "../types/todayPlan";

const TRUST_RULES: Record<SessionOutcome, { protected: number; unprotected: number }> = {
  completed: { protected: 6, unprotected: 3 },
  mostlyCompleted: { protected: 2, unprotected: 1 },
  notCompleted: { protected: -2, unprotected: -1 },
  skipped: { protected: -4, unprotected: -2 },
};

export function calculateTrustChange(
  outcome: SessionOutcome,
  isProtected: boolean
): number {
  const rules = TRUST_RULES[outcome];
  return isProtected ? rules.protected : rules.unprotected;
}

export function updateTrustScore(
  currentScore: TrustScore,
  sessionId: string,
  outcome: SessionOutcome,
  isProtected: boolean
): TrustScore {
  const trustChange = calculateTrustChange(outcome, isProtected);

  const event: TrustEvent = {
    sessionId,
    outcome,
    isProtected,
    trustChange,
    timestamp: new Date(),
  };

  const newCurrent = Math.max(0, Math.min(100, currentScore.current + trustChange));

  return {
    current: newCurrent,
    history: [...currentScore.history, event],
  };
}
