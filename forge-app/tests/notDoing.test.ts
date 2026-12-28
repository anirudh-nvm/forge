/** Which things a sentence says are off the table, or done already. */
import { describe, expect, it } from "vitest";
import { extractEntities } from "../src/brain/pipeline/EntityExtractor";
import { isOff } from "../src/brain/pipeline/NotDoing";

const off = (sentence: string) => {
  const [first] = extractEntities(sentence);
  return isOff(sentence.slice(0, first.start), sentence.slice(first.end));
};

describe("off the table", () => {
  it.each([
    "no gym today", "no gym", "skip the gym", "skipping gym today", "without gym", "not doing laundry today", "not going to college today",
    "dont need college today", "don't have college today", "do not plan gym", "can't make the gym", "won't have time for gym", "no time for gym",
    "no need to study", "i cancelled the meeting", "forget the gym", "drop gym", "neither gym", "haven't got college today", "too tired for gym",
    "gym is closed today", "college is cancelled", "class got called off", "meeting got canceled", "college is off", "gym isn't happening", "gym is not on today",
    "aaj college nahi hai", "gym nahi jana", "day off from work", "holiday from college", "on leave from work", "gym can wait", "meeting got postponed",
  ])("%s", (sentence) => expect(off(sentence)).toBe(true));
});

describe("done already", () => {
  it.each([
    "i already did gym", "finished gym", "just finished my assignment", "done with college", "just got back from college", "back from the gym", "did gym in the morning",
    "had lunch", "had a meeting at 9", "i've done dsa", "went to the gym", "completed my assignment", "gym done", "college is over", "gym is done", "assignment finished",
    "i missed gym yesterday", "gym ho gaya", "college was tiring", "classes were long",
  ])("%s", (sentence) => expect(off(sentence)).toBe(true));
});

describe("still on", () => {
  it.each([
    "gym", "gym at 6", "i want to go to the gym", "can't skip gym today", "don't forget gym", "don't let me miss dsa", "i don't want to skip gym", "never miss gym",
    "no plans except gym", "no excuses gym at 5", "not sure about gym", "need to get my assignment done", "want to get gym done by 7", "haven't done dsa yet",
    "didn't finish my assignment", "not done with my assignment", "had to do laundry", "finish assignment", "don't interrupt dinner", "gym off at 6",
    "college is over at 4", "gym can't wait", "gym no matter what", "meeting postponed to 5", "gym today not tomorrow", "nothing but gym", "meeting was moved to 5", "leave for college at 9",
  ])("%s", (sentence) => expect(off(sentence)).toBe(false));
});
