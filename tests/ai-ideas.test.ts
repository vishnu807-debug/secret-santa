import { describe, expect, it } from "vitest";
import { buildAnonymousProfile, scrub } from "@/lib/ai-ideas";

describe("More ideas – anonymisation", () => {
  it("sends only interests, age range, budget and avoid-list – no names, emails or phone numbers", () => {
    const p = buildAnonymousProfile(
      { interests: ["coffee", "mail me at jane@acme.com"], ageRange: "30s", avoid: "nuts; call +971 50 123 4567" },
      { min: 50, max: 150 },
    );
    expect(Object.keys(p).sort()).toEqual(["ageRange", "avoid", "budgetAED", "interests"]);
    const text = JSON.stringify(p);
    expect(text).not.toContain("@");
    expect(text).not.toMatch(/\d{3} \d{4}/);
    expect(p.budgetAED).toBe("50-150");
  });

  it("hides 'prefer not to say' age", () => {
    expect(buildAnonymousProfile({ interests: [], ageRange: "UNDISCLOSED", avoid: "" }, { min: 1, max: 2 }).ageRange).toBe("not given");
  });

  it("scrubs URLs", () => {
    expect(scrub("see https://example.com/me")).toBe("see");
  });
});
