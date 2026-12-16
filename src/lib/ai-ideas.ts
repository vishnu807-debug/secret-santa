/**
 * Optional "More ideas" (only when ANTHROPIC_API_KEY is set).
 * PRIVACY: we send ONLY anonymised data – interest tags, age range, budget and the avoid-list.
 * Never names, emails, departments or the free-text wishlist.
 */
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

const IdeasSchema = z.object({
  ideas: z.array(
    z.object({
      name: z.string(),
      category: z.enum(["Practical", "Fun", "Experience", "Food & treats", "Desk & tech", "Wellness"]),
      approxPriceAED: z.number(),
      reason: z.string(),
    }),
  ),
});
export type AiIdea = z.infer<typeof IdeasSchema>["ideas"][number];

/** Remove anything that looks like an email, phone number or URL from free text. */
export function scrub(s: string) {
  return s
    .replace(/[^\s@]+@[^\s@]+/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\+?\d[\d\s-]{6,}\d/g, "")
    .slice(0, 300)
    .trim();
}

export function buildAnonymousProfile(p: { interests: string[]; ageRange: string | null; avoid: string }, budget: { min: number; max: number }) {
  return {
    interests: p.interests.map(scrub).filter(Boolean).slice(0, 15),
    ageRange: p.ageRange && p.ageRange !== "UNDISCLOSED" ? p.ageRange : "not given",
    budgetAED: `${budget.min}-${budget.max}`,
    avoid: scrub(p.avoid) || "nothing specified",
  };
}

export async function getMoreIdeas(profile: ReturnType<typeof buildAnonymousProfile>): Promise<AiIdea[]> {
  const client = new Anthropic(); // reads ANTHROPIC_API_KEY
  const response = await client.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 4000,
    output_config: { effort: "low", format: zodOutputFormat(IdeasSchema) },
    system:
      "You suggest Secret Santa gifts for an office in the UAE. Gifts must be workplace-appropriate: no alcohol, no pork products, nothing overly personal, romantic or religiously sensitive. Every idea must fit within the budget and must avoid everything on the avoid-list (treat allergies strictly). Return exactly 5 varied ideas with a one-sentence reason each.",
    messages: [{ role: "user", content: `Anonymous colleague profile:\n${JSON.stringify(profile, null, 2)}` }],
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) return [];
  return response.parsed_output.ideas
    .filter((i) => {
      const [min, max] = profile.budgetAED.split("-").map(Number);
      return i.approxPriceAED >= min * 0.8 && i.approxPriceAED <= max * 1.1;
    })
    .slice(0, 5);
}
