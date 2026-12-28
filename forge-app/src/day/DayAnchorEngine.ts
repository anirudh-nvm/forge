export type DayAnchorType = "wake" | "breakfast" | "lunch" | "dinner" | "bedtime";

export const DEFAULT_ANCHOR_TIMES: Record<DayAnchorType, string> = {
  wake: "7:30 AM",
  breakfast: "8:30 AM",
  lunch: "1:00 PM",
  dinner: "8:00 PM",
  bedtime: "11:00 PM",
};

const ANCHOR_TITLE_MAP: Record<string, DayAnchorType> = {
  wake: "wake",
  "wake up": "wake",
  waking: "wake",
  breakfast: "breakfast",
  lunch: "lunch",
  dinner: "dinner",
  bedtime: "bedtime",
  bed: "bedtime",
  sleep: "bedtime",
};

export function detectAnchorType(title: string): DayAnchorType | null {
  const lower = title.toLowerCase().trim();
  return ANCHOR_TITLE_MAP[lower] ?? null;
}
