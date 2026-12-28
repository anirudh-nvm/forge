/** The weekly letter: there when it's written, and gone from the day once it's read. */
import { expect, it } from "vitest";
import { newPhone, openForge, saved, someoneBack } from "../helpers/app";
import { day } from "../helpers/day";

const LETTER = { weekEnding: "2026-12-27", createdAt: "2026-12-28T03:00:00.000Z", text: "ani,\n\nyou kept gym every time.\n\nsee you tomorrow." };

it("opens from the day, says which week it's about, and isn't offered again", async () => {
  await newPhone(new Date(2026, 11, 28, 8));
  someoneBack({ plan: day(["Gym", "6:00 PM", "7:00 PM"]) });
  saved.put("forge:weekly_letters", [LETTER]);
  const app = await openForge();
  await app.tap("a letter from this week");
  await app.waitFor("see you tomorrow.");
  expect(app.lines()).toEqual(["the week to sunday, december 27", "this week's letter", "ani,", "you kept gym every time.", "see you tomorrow.", "close"]);
  await app.tap("close");
  expect(app.open).toEqual(["Today"]);
  expect(app.buttons).not.toContain("a letter from this week");
});
