import { describe, expect, it } from "vitest";
import {
  findInsertion,
  makeRuleChecker,
  planRemoval,
  runDraw,
  secureShuffle,
  NO_RULES,
  type DrawParticipant,
  type DrawRules,
} from "@/lib/draw";

const RUNS = 1000;
const SIZES = [3, 4, 10, 57, 200];

function people(n: number, depts: number, managers = false): DrawParticipant[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    name: `Person ${i}`,
    email: `p${i}@acme.com`,
    departmentId: `d${i % depts}`,
    departmentName: `Dept ${i % depts}`,
    // every 5th person manages the next 4 people
    managerEmail: managers && i % 5 !== 0 ? `p${i - (i % 5)}@acme.com` : null,
  }));
}

/** Rules that are restrictive but still solvable for each size. */
function rulesFor(n: number): { ps: DrawParticipant[]; rules: DrawRules } {
  if (n === 3) {
    // 3 departments of 1; custom rule p0 must not get p1 → only p0→p2→p1→p0 is valid
    return { ps: people(3, 3), rules: { noSameDepartment: true, noManagerReport: false, forbidden: [["p0", "p1"]] } };
  }
  if (n === 4) {
    // 2 departments of 2 → links must alternate departments; plus one custom rule
    return { ps: people(4, 2), rules: { noSameDepartment: true, noManagerReport: false, forbidden: [["p0", "p1"]] } };
  }
  const ps = people(n, n >= 57 ? 5 : 3, true);
  const forbidden: Array<[string, string]> = [];
  for (let i = 0; i + 4 < n; i += 7) forbidden.push([`p${i}`, `p${i + 4}`], [`p${i + 4}`, `p${i}`]);
  return { ps, rules: { noSameDepartment: true, noManagerReport: true, forbidden } };
}

/** Assert every guarantee the draw promises. */
function assertValidLoop(ps: DrawParticipant[], rules: DrawRules, result: ReturnType<typeof runDraw>) {
  if (!result.ok) throw new Error("draw failed: " + result.message);
  const n = ps.length;
  const giverCount = new Map<string, number>();
  const receiverCount = new Map<string, number>();
  const next = new Map<string, string>();
  for (const { giverId, receiverId } of result.pairs) {
    giverCount.set(giverId, (giverCount.get(giverId) ?? 0) + 1);
    receiverCount.set(receiverId, (receiverCount.get(receiverId) ?? 0) + 1);
    next.set(giverId, receiverId);
  }
  expect(result.pairs).toHaveLength(n);
  for (const p of ps) {
    // gives exactly one, receives exactly one (nobody picked twice)
    expect(giverCount.get(p.id)).toBe(1);
    expect(receiverCount.get(p.id)).toBe(1);
    // nobody gets themselves
    expect(next.get(p.id)).not.toBe(p.id);
    // no A↔B pairs
    expect(next.get(next.get(p.id)!)).not.toBe(p.id);
  }
  // ONE single loop that visits everybody
  const seen = new Set<string>();
  let cur = ps[0].id;
  for (let i = 0; i < n; i++) {
    seen.add(cur);
    cur = next.get(cur)!;
  }
  expect(cur).toBe(ps[0].id);
  expect(seen.size).toBe(n);
  // every exclusion rule respected
  const byId = new Map(ps.map((p) => [p.id, p]));
  const allowed = makeRuleChecker(ps, rules);
  for (const { giverId, receiverId } of result.pairs) {
    expect(allowed(byId.get(giverId)!, byId.get(receiverId)!)).toBe(true);
  }
}

describe("draw algorithm — no exclusions", () => {
  for (const n of SIZES) {
    it(`${RUNS} draws with ${n} people form one valid loop`, () => {
      const ps = people(n, 3);
      for (let run = 0; run < RUNS; run++) assertValidLoop(ps, NO_RULES, runDraw(ps, NO_RULES));
    });
  }
});

describe("draw algorithm — with exclusions", () => {
  for (const n of SIZES) {
    it(`${RUNS} draws with ${n} people respect same-department, manager↔report and custom rules`, () => {
      const { ps, rules } = rulesFor(n);
      for (let run = 0; run < RUNS; run++) assertValidLoop(ps, rules, runDraw(ps, rules));
    });
  }
});

describe("draw algorithm — randomness", () => {
  it("produces every possible loop for 4 people, roughly equally often", () => {
    const ps = people(4, 4);
    const counts = new Map<string, number>();
    for (let i = 0; i < 6000; i++) {
      const r = runDraw(ps);
      if (!r.ok) throw new Error();
      // canonical form: follow the loop from p0
      const next = new Map(r.pairs.map((p) => [p.giverId, p.receiverId]));
      let key = "p0";
      let cur = "p0";
      for (let k = 0; k < 3; k++) key += ">" + (cur = next.get(cur)!);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(6); // (4-1)! distinct loops
    for (const c of counts.values()) expect(c).toBeGreaterThan(700); // expected ≈ 1000 each
  });

  it("secureShuffle keeps all elements", () => {
    const a = Array.from({ length: 100 }, (_, i) => i);
    expect(secureShuffle(a).sort((x, y) => x - y)).toEqual(a);
  });
});

describe("draw algorithm — refuses impossible draws", () => {
  it("needs at least 3 participants", () => {
    for (const n of [0, 1, 2]) {
      const r = runDraw(people(n, 1));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.code).toBe("TOO_FEW");
    }
  });

  it("names the department rule when one department is more than half", () => {
    const ps = people(10, 1).map((p, i) => (i < 6 ? p : { ...p, departmentId: "x" + i }));
    const r = runDraw(ps, { ...NO_RULES, noSameDepartment: true });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/No same-department matches.*Dept 0.*6 of 10/);
  });

  it("names the person who cannot give to anyone", () => {
    const ps = people(3, 3);
    const r = runDraw(ps, { ...NO_RULES, forbidden: [["p0", "p1"], ["p0", "p2"]] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/Person 0 cannot give to anyone/);
  });

  it("identifies the blocking rule when only the combination fails", () => {
    // 4 people in 2 departments: the department rule allows only 2 loops,
    // and each custom rule kills one of them. Each rule alone is fine.
    const ps = people(4, 2);
    const r = runDraw(ps, { noSameDepartment: true, noManagerReport: false, forbidden: [["p0", "p1"], ["p3", "p2"]] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/Blocking rules: "No same-department matches" or "Custom "must not get" pairs"/);
  });
});

describe("late changes", () => {
  it("inserts a newcomer so that only one existing link changes", () => {
    for (let run = 0; run < 200; run++) {
      const ps = people(10, 3);
      const r = runDraw(ps);
      if (!r.ok) throw new Error();
      const newcomer: DrawParticipant = { id: "new", name: "New", email: "new@acme.com", departmentId: "d0", managerEmail: null };
      const byId = new Map(ps.map((p) => [p.id, p]));
      const rules = { ...NO_RULES, noSameDepartment: true };
      // start from a loop that satisfies the department rule
      const valid = runDraw(ps, rules);
      if (!valid.ok) throw new Error();
      const link = findInsertion(valid.pairs, newcomer, byId, rules)!;
      expect(link).not.toBeNull();
      const newPairs = valid.pairs
        .filter((p) => p.giverId !== link.giverId)
        .concat([
          { giverId: link.giverId, receiverId: "new" },
          { giverId: "new", receiverId: link.receiverId },
        ]);
      const all = [...ps, newcomer];
      assertValidLoop(all, rules, { ok: true, order: [], pairs: newPairs });
      const changed = valid.pairs.filter((p) => !newPairs.some((q) => q.giverId === p.giverId && q.receiverId === p.receiverId));
      expect(changed).toHaveLength(1);
    }
  });

  it("returns null when no position satisfies the rules", () => {
    const ps = people(4, 1); // everyone in d0
    const r = runDraw(ps);
    if (!r.ok) throw new Error();
    const newcomer: DrawParticipant = { id: "new", name: "New", email: "n@acme.com", departmentId: "d0", managerEmail: null };
    expect(findInsertion(r.pairs, newcomer, new Map(ps.map((p) => [p.id, p])), { ...NO_RULES, noSameDepartment: true })).toBeNull();
  });

  it("removes a person by linking their Santa to their giftee", () => {
    const ps = people(6, 3);
    const r = runDraw(ps);
    if (!r.ok) throw new Error();
    const byId = new Map(ps.map((p) => [p.id, p]));
    const plan = planRemoval(r.pairs, "p3", byId, NO_RULES);
    expect(r.pairs.find((p) => p.giverId === plan.santaId)!.receiverId).toBe("p3");
    expect(r.pairs.find((p) => p.giverId === "p3")!.receiverId).toBe(plan.gifteeId);
    expect(plan.problem).toBeNull();
    const newPairs = r.pairs
      .filter((p) => p.giverId !== "p3" && p.receiverId !== "p3")
      .concat([{ giverId: plan.santaId, receiverId: plan.gifteeId }]);
    assertValidLoop(ps.filter((p) => p.id !== "p3"), NO_RULES, { ok: true, order: [], pairs: newPairs });
  });

  it("reports a rule problem on removal and refuses to drop below 3", () => {
    const ps = people(4, 2);
    const rules = { ...NO_RULES, noSameDepartment: true };
    const r = runDraw(ps, rules); // alternates d0, d1, d0, d1
    if (!r.ok) throw new Error();
    const byId = new Map(ps.map((p) => [p.id, p]));
    const plan = planRemoval(r.pairs, "p0", byId, rules);
    expect(plan.problem).toMatch(/same-department/); // santa and giftee of p0 are both in d1
    const three = runDraw(people(3, 3));
    if (!three.ok) throw new Error();
    expect(() => planRemoval(three.pairs, "p0", new Map(people(3, 3).map((p) => [p.id, p])), NO_RULES)).toThrow(/fewer than 3/);
  });
});
