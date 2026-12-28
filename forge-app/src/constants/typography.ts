import { Dimensions, StyleSheet } from "react-native";
import { Colors } from "./colors";

/*
 * Instrument Sans, as on forge's site and in its reels. The files are built
 * into the app (app.json), and each weight goes by the name of its file. Asked
 * for one it doesn't have, a phone quietly uses its own letters instead.
 */
const REGULAR = "InstrumentSans-Regular";
const MEDIUM = "InstrumentSans-Medium";
const SEMIBOLD = "InstrumentSans-SemiBold";

const { width, height } = Dimensions.get("window");
/** Slightly smaller words on a small phone, but never hard to read. */
const scale = Math.min(1.15, Math.max(0.9, Math.min(width / 390, height / 844)));

const words = (fontFamily: string, size: number, lineHeight: number, color = Colors.primary) => ({
  fontFamily,
  color,
  fontSize: Math.round(size * scale),
  lineHeight: Math.round(lineHeight * scale),
  // The larger the words, the closer their letters.
  letterSpacing: -size * scale * (size > 18 ? 0.024 : 0.01),
});

/** The few ways Forge's words look. */
export const Type = StyleSheet.create({
  /** What a screen is about, or asks. */
  title: words(SEMIBOLD, 29, 35),
  /** What a promise is called. */
  name: words(SEMIBOLD, 20, 26),
  /** What a button says. */
  label: words(SEMIBOLD, 17, 23),
  body: words(MEDIUM, 17, 25),
  small: words(MEDIUM, 15, 21, Colors.muted),
  timer: { ...words(REGULAR, 80, 92), fontVariant: ["tabular-nums"] },
});

/** Words that are large already, or share their line, stop growing before a word no longer fits. */
export const LARGEST = 1.4;

/** Words being typed: a set line height would push them off centre. */
export const typed = { ...Type.body, lineHeight: undefined };
