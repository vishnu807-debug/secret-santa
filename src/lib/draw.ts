/**
 * The Secret Santa draw — pure logic, no database. (Fully unit-tested in tests/draw.test.ts.)
 *
 * We build ONE single loop (a "Hamiltonian cycle"):  A → B → C → … → A
 * where "A → B" means "A is Secret Santa for B". A single loop of 3+ people guarantees:
 *   • everyone gives exactly one gift and receives exactly one gift
 *   • nobody gets themselves
 *   • nobody is picked twice
 *   • no two people gift each other (no A↔B pairs)
 *
 * All randomness comes from Node's cryptographically secure generator (crypto.randomInt).
 *
 * Exclusion rules are checked for every link in the loop. If a random shuffle breaks
 * a rule we (1) reshuffle, then (2) repair the loop with random swaps, and for small
 * groups (3) try an exhaustive search — all with hard caps on the number of attempts.
 * If no valid loop is found we report which rule is blocking.
 */
import { randomInt } from "node:crypto";

export interface DrawParticipant {
  id: string;
  name: string;
  email: string;
  departmentId: string;
  departmentName?: string;
  managerEmail: string | null;
}

export interface DrawRules {
  noSameDepartment: boolean;
  noManagerReport: boolean;
  /** Custom rules: [giverId, receiverId] = "giver must not get receiver" */
  forbidden: Array<[string, string]>;
}

export const NO_RULES: DrawRules = { noSameDepartment: false, noManagerReport: false, forbidden: [] };

export type DrawResult =
  | { ok: true; order: string[]; pairs: Array<{ giverId: string; receiverId: string }> }
  | { ok: false; code: "TOO_FEW" | "IMPOSSIBLE"; message: string };

export const MIN_PARTICIPANTS = 3;
const SHUFFLE_ATTEMPTS = 500;
const REPAIR_RESTARTS = 30;
const EXHAUSTIVE_MAX_N = 12;
const EXHAUSTIVE_MAX_STEPS = 2_000_000;

/** Fisher–Yates shuffle using a cryptographically secure random source. */
export function secureShuffle<T>(input: readonly T[]): T[] {
  const a = [...input];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Returns a function telling whether `giver → receiver` is allowed by the rules. */
export function makeRuleChecker(participants: DrawParticipant[], rules: DrawRules) {
  const forbidden = new Set(rules.forbidden.map(([g, r]) => `${g}>${r}`));
  return (g: DrawParticipant, r: DrawParticipant): boolean => {
    if (g.id === r.id) return false;
    if (rules.noSameDepartment && g.departmentId === r.departmentId) return false;
    if (rules.noManagerReport) {
      const ge = g.email.toLowerCase();
      const re = r.email.toLowerCase();
      if (g.managerEmail?.toLowerCase() === re || r.managerEmail?.toLowerCase() === ge) return false;
    }
    if (forbidden.has(`${g.id}>${r.id}`)) return false;
    return true;
  };
}

/** Explain why a specific link breaks the rules (used in messages to the manager). */
export function explainLink(g: DrawParticipant, r: DrawParticipant, rules: DrawRules): string | null {
  if (g.id === r.id) return "a person cannot be their own Secret Santa";
  if (rules.noSameDepartment && g.departmentId === r.departmentId) return "No same-department matches";
  if (rules.noManagerReport) {
    if (g.managerEmail?.toLowerCase() === r.email.toLowerCase() || r.managerEmail?.toLowerCase() === g.email.toLowerCase())
      return "No manager ↔ direct-report matches";
  }
  if (rules.forbidden.some(([a, b]) => a === g.id && b === r.id)) return `Custom rule: ${g.name} must not get ${r.name}`;
  return null;
}

function toResult(order: DrawParticipant[]): DrawResult {
  const pairs = order.map((p, i) => ({ giverId: p.id, receiverId: order[(i + 1) % order.length].id }));
  return { ok: true, order: order.map((p) => p.id), pairs };
}

function countBad(order: DrawParticipant[], allowed: (g: DrawParticipant, r: DrawParticipant) => boolean) {
  let bad = 0;
  for (let i = 0; i < order.length; i++) if (!allowed(order[i], order[(i + 1) % order.length])) bad++;
  return bad;
}

/** Local repair: swap people around until no link breaks a rule (or we give up). */
function repairSearch(
  participants: DrawParticipant[],
  allowed: (g: DrawParticipant, r: DrawParticipant) => boolean,
): DrawParticipant[] | null {
  const n = participants.length;
  const maxIter = Math.min(400_000, 200 * n * n);
  for (let restart = 0; restart < REPAIR_RESTARTS; restart++) {
    const order = secureShuffle(participants);
    const edgeOk = (i: number) => allowed(order[((i % n) + n) % n], order[(((i + 1) % n) + n) % n]);
    let bad = countBad(order, allowed);
    for (let it = 0; it < maxIter && bad > 0; it++) {
      // pick a random broken link (i → i+1) and move a random person into position i+1
      let i = randomInt(n);
      for (let k = 0; k < n && edgeOk(i); k++) i = (i + 1) % n;
      const p = (i + 1) % n;
      const j = randomInt(n);
      if (j === p) continue;
      const touched = [...new Set([p - 1, p, j - 1, j].map((x) => (x + n) % n))];
      const before = touched.reduce((s, e) => s + (edgeOk(e) ? 0 : 1), 0);
      [order[p], order[j]] = [order[j], order[p]];
      const after = touched.reduce((s, e) => s + (edgeOk(e) ? 0 : 1), 0);
      // accept improvements and sideways moves; occasionally accept a worse move to escape dead-ends
      if (after <= before || randomInt(1000) < 5) bad += after - before;
      else [order[p], order[j]] = [order[j], order[p]];
    }
    if (bad === 0 && countBad(order, allowed) === 0) return order;
  }
  return null;
}

/** Exhaustive randomized backtracking (only for small groups, capped). */
function exhaustiveSearch(
  participants: DrawParticipant[],
  allowed: (g: DrawParticipant, r: DrawParticipant) => boolean,
): DrawParticipant[] | null {
  const n = participants.length;
  const shuffled = secureShuffle(participants);
  const start = shuffled[0];
  const path: DrawParticipant[] = [start];
  const used = new Set([start.id]);
  let steps = 0;
  const dfs = (): boolean => {
    if (++steps > EXHAUSTIVE_MAX_STEPS) return false;
    if (path.length === n) return allowed(path[n - 1], start);
    for (const next of secureShuffle(shuffled)) {
      if (used.has(next.id) || !allowed(path[path.length - 1], next)) continue;
      used.add(next.id);
      path.push(next);
      if (dfs()) return true;
      path.pop();
      used.delete(next.id);
    }
    return false;
  };
  return dfs() ? path : null;
}

function solve(participants: DrawParticipant[], rules: DrawRules): DrawParticipant[] | null {
  const allowed = makeRuleChecker(participants, rules);
  // 1. plain reshuffles – fast when the rules are loose
  for (let a = 0; a < SHUFFLE_ATTEMPTS; a++) {
    const order = secureShuffle(participants);
    if (countBad(order, allowed) === 0) return order;
  }
  // 2. repair search
  const repaired = repairSearch(participants, allowed);
  if (repaired) return repaired;
  // 3. exhaustive search for small groups
  if (participants.length <= EXHAUSTIVE_MAX_N) return exhaustiveSearch(participants, allowed);
  return null;
}

/** Quick checks that can prove a draw is impossible and name the cause. */
function obviousBlocker(participants: DrawParticipant[], rules: DrawRules): string | null {
  const n = participants.length;
  if (rules.noSameDepartment) {
    const counts = new Map<string, { name: string; count: number }>();
    for (const p of participants) {
      const c = counts.get(p.departmentId) ?? { name: p.departmentName ?? p.departmentId, count: 0 };
      c.count++;
      counts.set(p.departmentId, c);
    }
    for (const { name, count } of counts.values()) {
      if (count > n / 2)
        return `Rule "No same-department matches" is blocking the draw: department "${name}" has ${count} of ${n} participants. In a single loop at most half of the people can come from one department. Turn the rule off, or add participants from other departments.`;
    }
  }
  const allowed = makeRuleChecker(participants, rules);
  for (const p of participants) {
    if (!participants.some((r) => allowed(p, r)))
      return `${p.name} cannot give to anyone under the current rules (${describeActiveRules(rules)}). Relax one of these rules.`;
    if (!participants.some((g) => allowed(g, p)))
      return `Nobody can give to ${p.name} under the current rules (${describeActiveRules(rules)}). Relax one of these rules.`;
  }
  return null;
}

function describeActiveRules(rules: DrawRules) {
  const out: string[] = [];
  if (rules.noSameDepartment) out.push("No same-department matches");
  if (rules.noManagerReport) out.push("No manager ↔ direct-report matches");
  if (rules.forbidden.length) out.push(`${rules.forbidden.length} custom "must not get" rule(s)`);
  return out.join(", ") || "no rules";
}

/** Run the draw. Returns a valid single loop, or a clear explanation of why it is impossible. */
export function runDraw(participants: DrawParticipant[], rules: DrawRules = NO_RULES): DrawResult {
  if (participants.length < MIN_PARTICIPANTS) {
    return {
      ok: false,
      code: "TOO_FEW",
      message: `At least ${MIN_PARTICIPANTS} participants are needed for the draw; only ${participants.length} joined.`,
    };
  }
  if (new Set(participants.map((p) => p.id)).size !== participants.length) {
    throw new Error("Duplicate participant ids passed to runDraw");
  }

  const blocker = obviousBlocker(participants, rules);
  if (blocker) return { ok: false, code: "IMPOSSIBLE", message: blocker };

  const order = solve(participants, rules);
  if (order) return toResult(order);

  // Find which rule is to blame by switching rules off one at a time.
  const candidates: Array<[string, DrawRules]> = [];
  if (rules.noSameDepartment) candidates.push(["No same-department matches", { ...rules, noSameDepartment: false }]);
  if (rules.noManagerReport) candidates.push(["No manager ↔ direct-report matches", { ...rules, noManagerReport: false }]);
  if (rules.forbidden.length) candidates.push(['Custom "must not get" pairs', { ...rules, forbidden: [] }]);
  const culprits = candidates.filter(([, r]) => solve(participants, r) !== null).map(([name]) => name);
  const message = culprits.length
    ? `No valid assignment exists with the current rules. Blocking rule${culprits.length > 1 ? "s" : ""}: ${culprits
        .map((c) => `"${c}"`)
        .join(" or ")} — switching ${culprits.length > 1 ? "one of these" : "it"} off would allow the draw.`
    : `No valid assignment exists with the current combination of rules (${describeActiveRules(rules)}). Relax some rules and try again.`;
  return { ok: false, code: "IMPOSSIBLE", message };
}

// ---------------------------------------------------------------------------
// Late changes after the draw
// ---------------------------------------------------------------------------

/**
 * Insert a new person into the loop: pick a random link X → Y where X → New and New → Y
 * are both allowed, and turn it into X → New → Y. Only X's giftee changes.
 * Returns null if no link works (the manager must then confirm a full redraw).
 */
export function findInsertion(
  links: Array<{ giverId: string; receiverId: string }>,
  newcomer: DrawParticipant,
  byId: Map<string, DrawParticipant>,
  rules: DrawRules,
): { giverId: string; receiverId: string } | null {
  const allowed = makeRuleChecker([...byId.values(), newcomer], rules);
  const options = links.filter((l) => {
    const x = byId.get(l.giverId);
    const y = byId.get(l.receiverId);
    return x && y && allowed(x, newcomer) && allowed(newcomer, y);
  });
  if (options.length === 0) return null;
  return options[randomInt(options.length)];
}

/**
 * Remove a person: X → Removed → Y becomes X → Y. Only X's giftee changes.
 * `problem` is set when the new link breaks a rule (manager must confirm a full redraw).
 */
export function planRemoval(
  links: Array<{ giverId: string; receiverId: string }>,
  removedId: string,
  byId: Map<string, DrawParticipant>,
  rules: DrawRules,
): { santaId: string; gifteeId: string; problem: string | null } {
  if (links.length - 1 < MIN_PARTICIPANTS) {
    throw new Error(`Removing this person would leave fewer than ${MIN_PARTICIPANTS} participants in the loop.`);
  }
  const intoRemoved = links.find((l) => l.receiverId === removedId);
  const fromRemoved = links.find((l) => l.giverId === removedId);
  if (!intoRemoved || !fromRemoved) throw new Error("That person is not part of the draw.");
  const x = byId.get(intoRemoved.giverId)!;
  const y = byId.get(fromRemoved.receiverId)!;
  return { santaId: x.id, gifteeId: y.id, problem: explainLink(x, y, rules) };
}
