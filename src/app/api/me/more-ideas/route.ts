import { prisma } from "@/lib/db";
import { requireEmployee, HttpError } from "@/lib/auth";
import { handle, json } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { parseInterests } from "@/lib/employee-view";
import { buildAnonymousProfile, getMoreIdeas } from "@/lib/ai-ideas";

export const POST = handle(async (req: Request) => {
  const s = await requireEmployee(req);
  if (!process.env.ANTHROPIC_API_KEY) throw new HttpError(404, "Not available");
  if (!(await rateLimit(`ideas:${s.employeeId}`, 5, 60 * 60_000))) throw new HttpError(429, "You've asked for lots of ideas – try again in an hour.");
  const me = await prisma.employee.findUniqueOrThrow({
    where: { id: s.employeeId },
    include: { event: true, givingAssignment: { include: { receiver: true } } },
  });
  const r = me.givingAssignment?.receiver;
  if (!r || !["DRAWN", "FINAL"].includes(me.event.status)) throw new HttpError(409, "You don't have a giftee yet.");
  const profile = buildAnonymousProfile(
    { interests: parseInterests(r.interests), ageRange: r.ageRange, avoid: r.avoid },
    { min: me.event.budgetMin, max: me.event.budgetMax },
  );
  try {
    return json({ ideas: await getMoreIdeas(profile) });
  } catch (err) {
    console.error("More ideas failed:", err);
    throw new HttpError(502, "Couldn't get more ideas right now. Please try again later.");
  }
});
