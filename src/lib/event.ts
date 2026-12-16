import { prisma } from "./db";

/**
 * The app runs one Secret Santa round at a time: the most recently created event.
 * (Older events stay in the database for history.)
 */
export async function getCurrentEvent() {
  return prisma.event.findFirst({ orderBy: { createdAt: "desc" } });
}

export function isDrawn(status: string) {
  return status === "DRAWN" || status === "FINAL";
}
