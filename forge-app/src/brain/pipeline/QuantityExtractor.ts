export interface Quantity {
  value: number;
  unit: string;
  raw: string;
}

const COUNT_UNITS = "questions?|chapters?|assignments?|pages?|problems?|tasks?";
const HOUR_UNITS = "hours?|hrs?|h";
const MINUTE_UNITS = "minutes?|mins?|m";
const UNITS = `${COUNT_UNITS}|${HOUR_UNITS}|${MINUTE_UNITS}`;

// "30 min", "30min", "1.5 hours", "2 hrs", "20 math problems".
// At most one word may sit between the number and the unit. Not global:
// a shared /g regex keeps lastIndex between calls and skips matches.
const QUANTITY_REGEX = new RegExp(
  `(\\d+(?:\\.\\d+)?)\\s*(?:(?!(?:${UNITS})\\b)[a-z]+\\s+)?(${UNITS})\\b`,
  "i"
);
const HOUR_RE = new RegExp(`^(?:${HOUR_UNITS})$`, "i");
const MINUTE_RE = new RegExp(`^(?:${MINUTE_UNITS})$`, "i");

export function extractQuantity(text: string): Quantity | null {
  const match = QUANTITY_REGEX.exec(text);
  if (!match) return null;

  const amount = parseFloat(match[1]);
  const unit = match[2].toLowerCase();

  if (HOUR_RE.test(unit)) {
    return { value: Math.round(amount * 60), unit: "minutes", raw: match[0] };
  }
  if (MINUTE_RE.test(unit)) {
    return { value: Math.round(amount), unit: "minutes", raw: match[0] };
  }
  return { value: Math.round(amount), unit, raw: match[0] };
}
