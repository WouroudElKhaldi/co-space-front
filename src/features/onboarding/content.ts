import raw from "@/content/owner-tour.json";

export type Option = { value: string; en: string; ar: string };
export type Question = { id: string; type: "single" | "multi" | "number" | "text"; answerKey: string; titleEn: string; titleAr: string; helpEn?: string; helpAr?: string; options?: Option[]; min?: number; max?: number; optional?: boolean };
export type InfoCard = { id: string; titleEn: string; titleAr: string; bodyEn: string; bodyAr: string };
export type Step = { id: string; page: string; anchor: string; section: string; titleEn: string; titleAr: string; bodyEn: string; bodyAr: string; tip?: { en: string; ar: string } };

export const QUESTIONS = raw.questions as Question[];
export const INFO_CARDS = raw.infoCards as InfoCard[];
export const STEPS = raw.steps as Step[];

/** Pick the text for the reader's language. */
export const pick = (locale: string, en: string | undefined, ar: string | undefined) => (locale === "ar" ? ar : en) ?? en ?? "";

export type Onboarding = {
  isOwner: boolean;
  show: boolean;
  done: boolean;
  answers: Record<string, unknown>;
  tour: { status: "new" | "running" | "skipped" | "done"; step: number | null; completedSections: string[] };
};

const post = (url: string, method: string, body: unknown) => fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
export const saveAnswers = (answers: Record<string, unknown>, done?: boolean) => post("/api/v1/me/onboarding", "PATCH", { answers, ...(done ? { done } : {}) });
export const tourAction = (action: "start" | "step" | "section" | "skip" | "finish" | "restart", extra: { step?: number; section?: string } = {}) => post("/api/v1/me/onboarding/tour", "POST", { action, ...extra });
