export const GENDERS = ["MALE", "FEMALE", "UNDISCLOSED"] as const;
export type Gender = (typeof GENDERS)[number];
export const GENDER_LABELS: Record<Gender, string> = {
  MALE: "Male",
  FEMALE: "Female",
  UNDISCLOSED: "Prefer not to say",
};

export const AGE_RANGES = ["20s", "30s", "40s", "50s+", "UNDISCLOSED"] as const;
export type AgeRange = (typeof AGE_RANGES)[number];
export const AGE_LABELS: Record<AgeRange, string> = {
  "20s": "20s",
  "30s": "30s",
  "40s": "40s",
  "50s+": "50s+",
  UNDISCLOSED: "Prefer not to say",
};

export const EVENT_STATUS = {
  SETUP: "SETUP",
  DRAWING: "DRAWING",
  BLOCKED: "BLOCKED",
  DRAWN: "DRAWN",
  FINAL: "FINAL",
} as const;

export const MAGIC_LINK_TTL_MS = 15 * 60 * 1000;
export const MAGIC_LINK_MAX_PER_WINDOW = 3; // per email, per 15 minutes
export const EMPLOYEE_SESSION_DAYS = 30;
export const MANAGER_SESSION_HOURS = 12;
export const MIN_PARTICIPANTS = 3;

/** Accepts the many ways people type gender in a spreadsheet. Returns null for blank, undefined for invalid. */
export function normalizeGender(raw: string | null | undefined): Gender | null | undefined {
  const v = (raw ?? "").trim().toLowerCase();
  if (!v) return null;
  if (["male", "m", "man"].includes(v)) return "MALE";
  if (["female", "f", "woman"].includes(v)) return "FEMALE";
  if (["prefer not to say", "undisclosed", "n/a", "na", "-", "other", "x"].includes(v)) return "UNDISCLOSED";
  return undefined;
}

/** Returns null for blank, undefined for invalid. */
export function normalizeAgeRange(raw: string | null | undefined): AgeRange | null | undefined {
  const v = (raw ?? "").trim().toLowerCase().replace(/\s+/g, "");
  if (!v) return null;
  if (["20s", "20", "20-29", "twenties"].includes(v)) return "20s";
  if (["30s", "30", "30-39", "thirties"].includes(v)) return "30s";
  if (["40s", "40", "40-49", "forties"].includes(v)) return "40s";
  if (["50s+", "50s", "50+", "50", "60s", "60+", "fifties"].includes(v)) return "50s+";
  if (["prefernottosay", "undisclosed", "n/a", "na", "-"].includes(v)) return "UNDISCLOSED";
  return undefined;
}
