export type TimelineItemKind = "commitment" | "break" | "meal" | "buffer" | "recovery" | "anchor";

export type TimelineItem = {
  id: string;
  kind: TimelineItemKind;
  title: string;
  label?: string;
  startTime: string;
  endTime: string;
  locked: boolean;
  // commitment-only
  completed?: boolean;
  // anchor-only
  anchorType?: "wake" | "breakfast" | "lunch" | "dinner" | "bedtime";
};
