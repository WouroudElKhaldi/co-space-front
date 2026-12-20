import { describe, expect, it } from "vitest";
import tour from "../src/content/owner-tour.json";
import { answersSchema, patchOnboardingBody } from "../src/features/onboarding/service";

describe("owner tour content", () => {
  it("has a unique id, both languages and a known anchor on every step", () => {
    const ids = tour.steps.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(tour.anchors).size).toBe(tour.anchors.length);
    for (const s of tour.steps) {
      expect(tour.anchors, s.id).toContain(s.anchor);
      for (const text of [s.titleEn, s.titleAr, s.bodyEn, s.bodyAr]) expect(text.trim().length, s.id).toBeGreaterThan(2);
      expect(s.titleAr, s.id).toMatch(/[\u0600-\u06FF]/);
      expect(s.bodyAr, s.id).toMatch(/[\u0600-\u06FF]/);
    }
  });

  it("covers every anchor with a step", () => {
    const used = new Set(tour.steps.map((s) => s.anchor));
    expect(tour.anchors.filter((a) => !used.has(a))).toEqual([]);
  });

  it("asks questions the API accepts, with unique option values in both languages", () => {
    const known = Object.keys(answersSchema.shape);
    for (const q of tour.questions) {
      expect(known, q.id).toContain(q.answerKey);
      expect(q.titleAr, q.id).toMatch(/[\u0600-\u06FF]/);
      if ("options" in q) {
        const values = (q.options ?? []).map((o) => o.value);
        expect(new Set(values).size, q.id).toBe(values.length);
        for (const o of q.options ?? []) expect(o.ar, `${q.id}/${o.value}`).toMatch(/[\u0600-\u06FF]/);
      }
    }
    const style = tour.questions.find((q) => q.id === "bookingStyle")!;
    for (const o of style.options ?? []) expect(patchOnboardingBody.safeParse({ answers: { bookingStyle: o.value } }).success).toBe(true);
  });

  it("has info cards in both languages", () => {
    expect(tour.infoCards.length).toBeGreaterThanOrEqual(6);
    for (const c of tour.infoCards) expect(c.bodyAr).toMatch(/[\u0600-\u06FF]/);
  });
});
