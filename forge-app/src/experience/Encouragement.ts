/** A line under a promise that hasn't begun: why it's worth keeping. */
import { baseTitle } from "../learning/TimingLearning";
import type { Commitment } from "../types/commitment";

const PREP = [
  "every minute of prep brings you closer. this is the work nobody sees but everybody respects.",
  "you're building something rare: the ability to perform when it matters most.",
  "consistency beats talent. this study block is your edge.",
];

const LINES: Record<string, string[]> = {
  College: [
    "this is your time to grow. every lecture moves you closer to where you're headed.",
    "showing up matters more than you think. this is how futures are built.",
    "you chose this path. this block is proof you're serious about it.",
  ],
  Gym: [
    "your body carries everything else you do. this hour is an investment in all of it.",
    "you don't have to be perfect today. you just have to show up.",
    "this is the kind of discipline that compounds. future you is grateful.",
  ],
  Meeting: [
    "relationships are built on moments like these. showing up says more than words.",
    "this connection matters. you're making time for what counts.",
    "being present for someone is one of the most valuable things you can do.",
  ],
  "Competitive Exam": PREP,
  "CAT Prep": PREP,
  "Exam Prep": PREP,
  Office: [
    "deep work blocks like this are where career growth actually happens.",
    "you're not just clocking in. you're building something that matters to you.",
    "focus now, freedom later. this is the trade that pays off.",
  ],
  "DSA Practice": [
    "problem-solving is a muscle. every session makes you sharper.",
    "this is the grind that separates good from great. keep going.",
    "you're training your mind to see patterns others miss.",
  ],
  Coding: [
    "every line of code is a step forward. this is how builders build.",
    "flow state is where the best work happens. protect this time.",
    "you're solving problems most people won't even attempt.",
  ],
};

const ANYTHING = [
  "this time was chosen with intention.",
  "you told me this matters. i made sure the day agrees with you.",
  "this block exists because you said yes to it. honor that.",
  "not every hour needs to be optimized. some just need to be yours.",
  "you're doing the work. this is just me making sure the day doesn't get in the way.",
];

/** The same line all day, and another one tomorrow. */
export function encouragement(c: Pick<Commitment, "id" | "title">, date: string): string {
  const lines = LINES[baseTitle(c.title)] ?? ANYTHING;
  const turn = [...`${c.id}${date}`].reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
  return lines[turn % lines.length];
}
