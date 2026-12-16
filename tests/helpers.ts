import { prisma } from "@/lib/db";

export async function resetDb() {
  await prisma.message.deleteMany();
  await prisma.assignment.deleteMany();
  await prisma.exclusionPair.deleteMany();
  await prisma.magicLink.deleteMany();
  await prisma.session.deleteMany();
  await prisma.employee.deleteMany();
  await prisma.department.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.event.deleteMany();
  await prisma.admin.deleteMany();
  await prisma.rateLimitHit.deleteMany();
}

const DAY = 86_400_000;

export async function createTestEvent(overrides: Partial<Parameters<typeof prisma.event.create>[0]["data"]> = {}) {
  const now = Date.now();
  return prisma.event.create({
    data: {
      name: "Test Santa",
      budgetMin: 50,
      budgetMax: 150,
      joinDeadline: new Date(now + 1 * DAY),
      drawAt: new Date(now + 2 * DAY),
      exchangeDate: new Date(now + 10 * DAY),
      revealDate: new Date(now + 11 * DAY),
      ...overrides,
    },
  });
}

/** Create `n` employees spread over `depts` departments. All have joined. */
export async function createEmployees(eventId: string, n: number, depts = 3) {
  const departments = [];
  for (let d = 0; d < depts; d++) {
    departments.push(await prisma.department.create({ data: { eventId, name: `Dept ${d + 1}` } }));
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push(
      await prisma.employee.create({
        data: {
          eventId,
          name: `Employee ${i + 1}`,
          email: `emp${i + 1}@acme.com`,
          departmentId: departments[i % depts].id,
          joinedAt: new Date(Date.now() - 60_000),
          gender: i % 2 ? "FEMALE" : "MALE",
          ageRange: "30s",
          interests: JSON.stringify(["coffee", "reading"]),
        },
      }),
    );
  }
  return out;
}
