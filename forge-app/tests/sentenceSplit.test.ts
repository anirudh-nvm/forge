/** One part for each thing they mention, with everything they said about it. */
import { describe, expect, it } from "vitest";
import { splitSentences } from "../src/brain/pipeline/SentenceSplitter";

const parts = (text: string) => splitSentences(text).flat();

describe("one part for each thing", () => {
  it.each([
    ["college, gym, dsa", ["college", "gym", "dsa"]],
    ["cat prep, gym", ["cat prep", "gym"]],
    ["groceries at 5 gym at 7", ["groceries at 5", "gym at 7"]],
    ["gym 6 dsa 8 dinner 9", ["gym 6", "dsa 8", "dinner 9"]],
    ["6pm gym 8pm dsa", ["6pm gym", "8pm dsa"]],
    ["1 hour gym 2 hours dsa", ["1 hour gym", "2 hours dsa"]],
    ["college 9 to 5 gym at 6 2 hours of dsa", ["college 9 to 5", "gym at 6", "2 hours of dsa"]],
    ["lunch 1 to 2 gym at 5", ["lunch 1 to 2", "gym at 5"]],
    ["read 30 min no gym", ["read 30 min", "no gym"]],
    ["haircut at 5 gym at 7", ["haircut at 5", "gym at 7"]],
    ["haircut at 5 party at 8", ["haircut at 5", "party at 8"]],
    ["gym at 6 and 2 hours of dsa", ["gym at 6", "and 2 hours of dsa"]],
    ["gym and haircut", ["gym", "and haircut"]],
    ["haircut and gym at 6", ["haircut", "and gym at 6"]],
    ["gym and buy milk", ["gym", "and buy milk"]],
    ["gym at 6 i need to finish my assignment", ["gym at 6", "i need to finish my assignment"]],
    ["gym then dsa", ["gym", "then dsa"]],
    ["no college but yes to gym", ["no college", "yes to gym"]],
    ["back from college gym at 6", ["back from college", "gym at 6"]],
    ["1. gym 2. dsa 3. read", ["gym", "dsa", "read"]],
    ["- gym\n- dsa", ["gym", "dsa"]],
    ["gym at 6.30. dsa at 8", ["gym at 6.30", "dsa at 8"]],
    ["college & gym | dsa", ["college", "and gym", "dsa"]],
    ["college gym dsa", ["college", "gym", "dsa"]],
    ["laundry groceries call mom", ["laundry", "groceries", "call mom"]],
  ])("%s", (text, expected) => expect(parts(text)).toEqual(expected));
});

describe("a shopping list", () => {
  it.each([
    ["buy milk, eggs, bread, gym at 6", ["buy milk, eggs, bread", "gym at 6"]],
    ["pick up some fruit, 2 onions and rice", ["pick up some fruit, 2 onions and rice"]],
    ["groceries: milk, eggs", ["groceries, milk, eggs"]],
    ["buy milk, haircut, gym", ["buy milk", "haircut", "gym"]],
    ["gym, milk", ["gym", "milk"]],
  ])("%s", (text, expected) => {
    expect(parts(text)).toEqual(expected);
  });
});

describe("kept whole", () => {
  it.each([
    "groceries after work",
    "gym before my meeting",
    "gym after i finish college",
    "study for cat",
    "meeting in office at 3",
    "call with friend",
    "gym with rahul and amit",
    "dinner with mom and dad at 8",
    "study physics and chemistry",
    "call mom and dad",
    "buy milk and eggs",
    "gym or run at 6",
    "neither gym nor dsa",
    "gym between 5 and 8",
    "gym for 1 hour and 30 minutes",
    "gym at 6 with rahul for 1 hour",
    "project meeting at 3",
    "college assignment",
    "yoga class at 7",
    "study dsa",
    "client call at 4",
    "buy gym shoes",
    "read chapters 4 to 6",
    "2 hours of dsa",
    "dsa for 3 hours split into 3 sessions",
    "dsa split into 3 sessions for 3 hours",
    "run 5 km in the evening",
  ])("%s", (text) => expect(parts(text)).toEqual([text]));
});

it("keeps what belongs to one sentence together", () => {
  expect(splitSentences("college 9 to 4. after college, gym and dsa")).toEqual([["college 9 to 4"], ["after college", "gym", "and dsa"]]);
});
