/** What Forge calls a thing: their own words for it, without the words around them. */
import { describe, expect, it } from "vitest";
import { nameOf } from "../src/brain/pipeline/Naming";

/** The name on the plan, or null when there's nothing to plan. */
const called = (text: string, how: Partial<Parameters<typeof nameOf>[1]> = {}) => {
  const name = nameOf(text, { timed: false, listed: false, ...how });
  return name && (name.label ?? name.title);
};

describe("things Forge knows", () => {
  it.each([
    ["gym", "Gym"],
    ["read ·", "Reading"],
    ["2 hours of dsa", "DSA Practice"],
    ["finish assignment", "Assignment"],
    ["prep for both", "Prep"],
    ["study with breaks", "Study"],
    ["assignment due ·", "Assignment"],
    ["study session", "Study"],
    ["dsa practice", "DSA Practice"],
    ["meeting in office", "Meeting"],
    ["i want to go to the gym", "Gym"],
    ["don't interrupt dinner", "Dinner"],
    ["read a bit", "Reading"],
    ["a bit of dsa", "DSA Practice"],
    ["dsa dsa dsa", "DSA Practice"],
    ["make time for gym", "Gym"],
    ["go for a run", "Run"],
    ["prepare for cat", "CAT Prep"],
    ["work on the presentation", "Presentation"],
    ["stay at office", "Office"],
    ["busy with work", "Work"],
    ["chill with friends", "Friends"],
    ["padhai", "Padhai"],
    ["can't skip gym", "Gym"],
  ])("%s is %s", (text, name) => expect(called(text)).toBe(name));

  it.each([
    ["call mom", "Call mom"],
    ["call mom and dad", "Call mom and dad"],
    ["talk to parents", "Talk to parents"],
    ["study physics ·", "Study physics"],
    ["study physics and chemistry", "Study physics and chemistry"],
    ["revise chapter 4 ·", "Revise chapter 4"],
    ["read chapters 4 to 6", "Read chapters 4 to 6"],
    ["study for cat", "Study for cat"],
    ["dsa graphs please", "Dsa graphs"],
    ["maths class ·", "Maths class"],
    ["finish my physics assignment", "Physics assignment"],
    ["college assignment", "College assignment"],
    ["team meeting ·", "Team meeting"],
    ["work out ·", "Work out"],
    ["gym or run ·", "Gym or run"],
    ["family dinner", "Family dinner"],
    ["cook dinner", "Cook dinner"],
    ["finish 2 assignments", "2 assignments"],
    ["3 mock tests", "3 mock tests"],
    ["dinner with family", "Dinner with family"],
    ["meeting with raj ·", "Meeting with raj"],
    ["cricket with my friends", "Cricket with my friends"],
    ["lunch with rahul and sara ·", "Lunch with rahul and sara"],
    ["revise 5 chapters", "Revise 5 chapters"],
    ["read 20 pages before bed", "Read 20 pages"],
  ])("%s keeps their words: %s", (text, name) => expect(called(text)).toBe(name));

  it.each([
    ["class", "Class"],
    ["school", "School"],
    ["football ·", "Football"],
    ["netflix", "Netflix"],
    ["jogging", "Jogging"],
    ["work", "Work"],
  ])("%s isn't renamed to something they didn't say", (text, name) => expect(called(text)).toBe(name));

  it("knows a thing by what it is, not by what comes first", () => {
    expect(nameOf("college assignment", { timed: false, listed: false })?.title).toBe("Assignment");
    expect(nameOf("office meeting ·", { timed: true, listed: false })?.title).toBe("Meeting");
    expect(nameOf("project work", { timed: false, listed: false })?.title).toBe("Project");
    expect(nameOf("cook dinner", { timed: false, listed: false })?.title).toBe("Dinner");
  });
});

describe("things it doesn't", () => {
  it.each([
    ["buy milk", "Buy milk"],
    ["fix my bike", "Fix my bike"],
    ["submit the report", "Submit the report"],
    ["i need to finish the deck", "Finish the deck"],
    ["i have a haircut", "Haircut"],
    ["there's a party", "Party"],
    ["i have to pick up mom", "Pick up mom"],
    ["remember to water the plants", "Water the plants"],
    ["work on my startup", "Work on my startup"],
    ["solve 20 math problems", "Solve 20 math problems"],
    ["go to the bank", "Go to the bank"],
    ["make sure i send the invoice today", "Send the invoice"],
    ["buy milk, eggs", "Buy milk, eggs"],
    ["pack", "Pack"],
    ["pack for college", "Pack for college"],
    ["get ready for work", "Get ready for work"],
    ["prepare for the interview", "Prepare for the interview"],
    ["buy a gift for dinner", "Buy a gift for dinner"],
    ["submit assignment", "Submit assignment"],
    ["brunch with friends", "Brunch with friends"],
    ["pick up my sister from school", "Pick up my sister from school"],
    ["drop her to dance class", "Drop her to dance class"],
    ["take mom to the dentist", "Take mom to the dentist"],
    ["copy notes from class", "Copy notes from class"],
    ["apply for cat", "Apply for cat"],
  ])("%s", (text, name) => expect(called(text)).toBe(name));

  it("takes a bare word when it has a time, or sits in a list with things it knows", () => {
    expect(called("haircut")).toBeNull();
    expect(called("haircut ·", { timed: true })).toBe("Haircut");
    expect(called("haircut", { listed: true })).toBe("Haircut");
    expect(called("· guitar", { timed: true })).toBe("Guitar");
  });
});

describe("talk", () => {
  it.each([
    "i'm so tired", "tired", "overwhelmed", "busy day", "nothing much today", "long day ahead", "not sure what to do today", "help me plan my day",
    "i have a lot to do", "how are you", "feeling good today", "let's keep it light", "good morning", "i have a headache", "i want to be productive",
    "i need a break", "traffic", "today is packed", "is hectic", "tired from work", "i want to decompress", "i have a lot of work", "ok", "thanks", "hey forge", "i have no idea", "make it a good day", "yes",
    "mom's birthday", "it's my anniversary", "take breaks", "take regular breaks",
  ])("%s is nothing to plan", (text) => {
    expect(called(text)).toBeNull();
    expect(called(text, { listed: true })).toBeNull();
  });

  it.each(["i woke up", "it was over", "i got home"])("%s isn't either, even with a time", (text) => expect(called(`${text} ·`, { timed: true })).toBeNull());
});
