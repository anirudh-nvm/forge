import type { TodayPlan } from "../types/todayPlan";
import type { EvaluatorRule, LogEntry } from "./types";
import { parseTimeToDecimal as parseTime } from "../utils/timeUtils";
import { BrainLogger } from "./logger/BrainLogger";

type Timed = { title: string; startTime: string; endTime: string };

// Longest stretch we accept for a range that ends "before" it starts,
// e.g. sleep 11:30 PM – 7 AM. Anything longer is a misread range.
const MAX_OVERNIGHT_HOURS = 14;

const SLEEP_TITLE = /\b(sleep|rest|nap|bedtime)\b/i;
const NOT_WORK_TITLE = /\b(sleep|rest|nap|bedtime|wake|breakfast|lunch|dinner|meal|snack)\b/i;

/** Start and end in hours, with overnight ranges carried past 24. */
function span(c: Timed): { start: number; end: number; valid: boolean } {
  const start = parseTime(c.startTime);
  let end = parseTime(c.endTime);
  if (end === start) return { start, end, valid: false };
  if (end < start) {
    end += 24;
    if (end - start > MAX_OVERNIGHT_HOURS) return { start, end, valid: false };
  }
  return { start, end, valid: true };
}

function overlaps(a: Timed, b: Timed): boolean {
  const x = span(a);
  const y = span(b);
  if (!x.valid || !y.valid) return false;
  // An overnight item can meet the next morning's items, so also compare a day apart.
  return [-24, 0, 24].some((shift) => x.start < y.end + shift && y.start + shift < x.end);
}

function noOverlapsRule(plan: TodayPlan): EvaluatorRule {
  const commitments = plan.commitments;
  for (let i = 0; i < commitments.length; i++) {
    for (let j = i + 1; j < commitments.length; j++) {
      if (overlaps(commitments[i], commitments[j])) {
        return {
          name: "No overlapping commitments",
          passed: false,
          reason: `${commitments[i].title} and ${commitments[j].title} overlap`,
        };
      }
    }
  }
  return { name: "No overlapping commitments", passed: true, reason: "" };
}

function noNegativeDurationsRule(plan: TodayPlan): EvaluatorRule {
  for (const commitment of plan.commitments) {
    if (!span(commitment).valid) {
      return {
        name: "No negative durations",
        passed: false,
        reason: `${commitment.title} has invalid time range`,
      };
    }
  }
  return { name: "No negative durations", passed: true, reason: "" };
}

function maxWorkWindowRule(plan: TodayPlan): EvaluatorRule {
  let totalHours = 0;
  for (const commitment of plan.commitments) {
    if (NOT_WORK_TITLE.test(commitment.title)) continue;
    const { start, end, valid } = span(commitment);
    if (valid) totalHours += end - start;
  }

  if (totalHours > 12) {
    return {
      name: "Maximum work window",
      passed: false,
      reason: `Total scheduled hours (${totalHours.toFixed(1)}) exceeds 12 hours`,
    };
  }
  return { name: "Maximum work window", passed: true, reason: "" };
}

function sleepBufferRule(plan: TodayPlan): EvaluatorRule {
  const sleepCommitment = plan.commitments.find((c) => SLEEP_TITLE.test(c.title));

  // Most people don't mention sleep; there is nothing to check then.
  if (!sleepCommitment) {
    return { name: "Sleep buffer", passed: true, reason: "" };
  }

  const { start, end, valid } = span(sleepCommitment);
  if (!valid) return { name: "Sleep buffer", passed: true, reason: "" }; // reported by the duration rule
  const sleepHours = end - start;

  if (sleepHours < 7) {
    return {
      name: "Sleep buffer",
      passed: false,
      reason: `Sleep duration (${sleepHours.toFixed(1)} hours) is less than 7 hours`,
    };
  }
  return { name: "Sleep buffer", passed: true, reason: "" };
}

function emptyScheduleRule(plan: TodayPlan): EvaluatorRule {
  if (plan.commitments.length === 0) {
    return {
      name: "Empty schedule",
      passed: false,
      reason: "No commitments scheduled",
    };
  }
  return { name: "Empty schedule", passed: true, reason: "" };
}

export function evaluatePlan(
  plan: TodayPlan
): {
  isValid: boolean;
  confidence: number;
  reasoning: string[];
  logs: LogEntry[];
} {
  const logs: LogEntry[] = [];

  const rules = [
    noOverlapsRule,
    noNegativeDurationsRule,
    maxWorkWindowRule,
    sleepBufferRule,
    emptyScheduleRule,
  ];

  const results = rules.map((rule) => rule(plan));
  const failedRules = results.filter((r) => !r.passed);

  results.forEach((result) => {
    if (result.passed) {
      logs.push({ module: "Evaluator", message: `✓ ${result.name}` });
    } else {
      logs.push({ module: "Evaluator", message: `✗ ${result.name}: ${result.reason}` });
    }
  });

  const isValid = failedRules.length === 0;
  const confidence = isValid ? 0.85 : 0.3;
  const reasoning = failedRules.map((r) => r.reason);

  BrainLogger.log("Evaluator", {
    isValid,
    confidence,
    failedRules: failedRules.length,
  });

  return { isValid, confidence, reasoning, logs };
}
