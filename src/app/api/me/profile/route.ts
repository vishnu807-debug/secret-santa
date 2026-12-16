import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireEmployee } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { AGE_RANGES, GENDERS } from "@/lib/constants";

const Body = z.object({
  gender: z.enum(GENDERS).nullable(),
  ageRange: z.enum(AGE_RANGES).nullable(),
  interests: z.array(z.string().trim().min(1).max(40)).max(20),
  wishlist: z.string().max(1000),
  avoid: z.string().max(1000),
});

export const PUT = handle(async (req: Request) => {
  const s = await requireEmployee(req);
  const data = Body.parse(await readJson(req));
  const interests = [...new Set(data.interests.map((i) => i.toLowerCase()))];
  const completed = interests.length > 0 || data.wishlist.trim().length > 0;
  const me = await prisma.employee.findUniqueOrThrow({ where: { id: s.employeeId } });
  await prisma.employee.update({
    where: { id: s.employeeId },
    data: {
      gender: data.gender,
      ageRange: data.ageRange,
      interests: JSON.stringify(interests),
      wishlist: data.wishlist.trim(),
      avoid: data.avoid.trim(),
      profileCompletedAt: completed ? (me.profileCompletedAt ?? new Date()) : null,
    },
  });
  return json({ ok: true });
});
