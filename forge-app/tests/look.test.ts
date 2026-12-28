/** Forge looks the way its site and reels show it: the same letters, colours and way of saying when. */
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { describe, expect, it } from "vitest";
import "./helpers/phone";
import app from "../app.json";
import { Colors } from "../src/constants/colors";
import { Type } from "../src/constants/typography";
import { whenItIs } from "../src/utils/timeUtils";

/** The name an iPhone knows a font file by. */
function postScriptName(file: string): string {
  const font = readFileSync(file);
  const tables = Array.from({ length: font.readUInt16BE(4) }, (_, i) => 12 + i * 16);
  const names = font.readUInt32BE(tables.find((at) => font.toString("latin1", at, at + 4) === "name")! + 8);
  const words = names + font.readUInt16BE(names + 4);
  for (let i = 0; i < font.readUInt16BE(names + 2); i++) {
    const at = names + 6 + i * 12;
    if (font.readUInt16BE(at) !== 3 || font.readUInt16BE(at + 6) !== 6) continue;
    const start = words + font.readUInt16BE(at + 10);
    return Buffer.from(font.subarray(start, start + font.readUInt16BE(at + 8))).swap16().toString("utf16le");
  }
  throw new Error(`${file} has no name`);
}

describe("the letters", () => {
  const plugin = app.expo.plugins.find((p): p is [string, { fonts: string[] }] => Array.isArray(p) && p[0] === "expo-font");
  const files = plugin?.[1].fonts ?? [];

  it("are built into the app, under the name the app asks for", () => {
    const asked = [...new Set(Object.values(Type).map((style) => style.fontFamily))].sort();
    // An iPhone goes by the name inside the file, Android by the file's own.
    expect(files.map(postScriptName).sort()).toEqual(asked);
    expect(files.map((file) => basename(file, ".ttf")).sort()).toEqual(asked);
  });
});

describe("the colours", () => {
  const light = (hex: string) =>
    [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a: string, b: string) => {
    const [brighter, darker] = [light(a), light(b)].sort((x, y) => y - x);
    return (brighter + 0.05) / (darker + 0.05);
  };

  it.each([
    ["primary", "background"], ["secondary", "background"], ["muted", "background"], ["ember", "background"],
    ["primary", "surface"], ["secondary", "surface"], ["muted", "surface"], ["ember", "surface"],
    ["primary", "mine"], ["background", "primary"],
  ] as const)("can be read: %s on %s", (words, behind) => {
    expect(contrast(Colors[words], Colors[behind])).toBeGreaterThanOrEqual(4.5);
  });
});

describe("when something is", () => {
  it.each([
    ["5:00 PM", "5:40 PM", "5:00 pm, 40 min"],
    ["6:00 PM", "7:00 PM", "6:00 pm, 1 hour"],
    ["3:00 PM", "4:30 PM", "3:00 pm, 1h 30m"],
    ["9:00 AM", "1:00 PM", "9:00 am, 4 hours"],
    ["11:30 PM", "12:15 AM", "11:30 pm, 45 min"],
    ["11:00 PM", "7:00 AM", "11:00 pm, 8 hours"],
  ])("%s to %s is said as %s", (startTime, endTime, said) => {
    expect(whenItIs({ startTime, endTime })).toBe(said);
  });
});
