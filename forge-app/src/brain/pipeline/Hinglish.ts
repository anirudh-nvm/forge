/** The Hindi words people mix in, as English: "college ke baad gym aur dsa" is "after college gym and dsa". Times are asClock's. */
export function inEnglish(text: string): string {
  return text
    .replace(/\baur\b/gi, "and")
    .replace(/\b(?:phir|fir)\b/gi, "then")
    .replace(/\b(subah|dopahar|shaam|raat)\s+(?:ko|mein|me)\b/gi, "$1")
    .replace(/\b(?:us|is)ke\s+baad\b/gi, "after that")
    .replace(/\b(?:us|is)se\s+pehle\b/gi, "before that")
    .replace(/\b([a-z]+)\s+ke\s+baad\b/gi, "after $1")
    .replace(/\b([a-z]+)\s+se\s+pehle\b/gi, "before $1")
    .replace(/\b(?:mujhe|muje|mujhko|hume|humko)\b/gi, "i need")
    .replace(/\b([a-z]+)\s+(?:jana|jaana)\s+(?:hai|he|hoga)\b/gi, "go to $1")
    .replace(/\b([a-z]+)\s+(?:karna|karni|karne)\s+(?:hai|he|hain|hoga|hogi)\b/gi, "do $1")
    .replace(/\s+(?:hai|hain|hoga|hogi)\b/gi, "");
}
