import { describe, expect, it } from "vitest";
import { catalogue, isAvoided, keywords, suggestGifts, CATEGORIES } from "@/lib/suggestions";

const budget = { min: 50, max: 150 };
const base = { interests: [], wishlist: "", avoid: "", ageRange: null, gender: null };

describe("gift catalogue", () => {
  it("has ~150 well-formed items in the 6 categories", () => {
    expect(catalogue.length).toBeGreaterThanOrEqual(140);
    expect(new Set(catalogue.map((i) => i.id)).size).toBe(catalogue.length);
    for (const it of catalogue) {
      expect(CATEGORIES).toContain(it.category);
      expect(it.priceMin).toBeLessThanOrEqual(it.priceMax);
      expect(["any", "male", "female"]).toContain(it.gender);
      expect(it.ages.length).toBeGreaterThan(0);
    }
    expect(catalogue.filter((i) => i.gender === "any").length / catalogue.length).toBeGreaterThan(0.9);
  });

  it("is UAE-workplace appropriate (no alcohol, no pork)", () => {
    const banned = /\b(wine|beer|whisk(e)?y|vodka|gin|rum|champagne|prosecco|liquor|alcohol(?!-free)|cocktail|pork|bacon|ham|pepperoni|salami|lingerie)\b/i;
    for (const it of catalogue) expect(`${it.name} ${it.tags.join(" ")}`).not.toMatch(banned);
  });
});

describe("suggestions", () => {
  it("returns 6–9 items within budget, grouped by category order", () => {
    const s = suggestGifts(base, budget);
    expect(s.length).toBeGreaterThanOrEqual(6);
    expect(s.length).toBeLessThanOrEqual(9);
    for (const x of s) {
      expect(x.priceMin).toBeGreaterThanOrEqual(budget.min);
      expect(x.priceMax).toBeLessThanOrEqual(budget.max);
    }
    const order = s.map((x) => CATEGORIES.indexOf(x.category as never));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("filters by budget", () => {
    const s = suggestGifts(base, { min: 250, max: 300 });
    for (const x of s) {
      const item = catalogue.find((c) => c.id === x.id)!;
      expect(item.priceMax).toBeGreaterThanOrEqual(250);
    }
  });

  it("ranks interest and wishlist matches first", () => {
    const s = suggestGifts({ ...base, interests: ["Coffee"], wishlist: "a good novel" }, budget);
    expect(s.filter((x) => x.why).length).toBeGreaterThanOrEqual(4);
    expect(s.some((x) => /coffee/i.test(x.name))).toBe(true);
    expect(s.some((x) => /book/i.test(x.name))).toBe(true);
  });

  it("removes anything on the avoid-list (allergies, dislikes, synonyms)", () => {
    const s = suggestGifts({ ...base, interests: ["sweets", "chocolate", "snacks"], avoid: "Peanut allergy! No chocolates please" }, budget, { max: 40 });
    for (const x of s) {
      const item = catalogue.find((c) => c.id === x.id)!;
      expect(item.tags).not.toContain("nuts");
      expect(item.tags).not.toContain("chocolate");
      expect(x.name).not.toMatch(/chocolate|nut/i);
    }
    expect(isAvoided(catalogue.find((c) => /Baklava/.test(c.name))!, "nuts")).toBe(true);
    expect(isAvoided(catalogue.find((c) => /candle/i.test(c.name))!, "perfume")).toBe(true);
  });

  it("uses age before gender, and gender only as a light tie-breaker", () => {
    const male = suggestGifts({ ...base, gender: "MALE", ageRange: "30s" }, budget, { max: 150 });
    const female = suggestGifts({ ...base, gender: "FEMALE", ageRange: "30s" }, budget, { max: 150 });
    // gender-specific items are not excluded – just ranked a little lower for the other gender
    expect(male.some((x) => catalogue.find((c) => c.id === x.id)!.gender === "female")).toBe(true);
    expect(female.some((x) => catalogue.find((c) => c.id === x.id)!.gender === "male")).toBe(true);
    // a single interest match outweighs any age/gender preference
    const s = suggestGifts({ ...base, gender: "MALE", ageRange: "50s+", interests: ["gaming"] }, budget);
    expect(s.filter((x) => x.why?.includes("gaming")).length).toBeGreaterThan(0);
  });

  it("normalises free text into keywords", () => {
    expect(keywords("I love Soccer and novels; allergic to peanuts")).toEqual(expect.arrayContaining(["football", "books", "nuts"]));
  });
});
