export interface EventDTO {
  id: string;
  name: string;
  budgetMin: number;
  budgetMax: number;
  joinDeadline: string;
  drawAt: string;
  exchangeDate: string;
  revealDate: string;
  status: "SETUP" | "DRAWING" | "BLOCKED" | "DRAWN" | "FINAL";
  drawnAt: string | null;
  lockedAt: string | null;
  drawError: string | null;
  ruleNoSameDepartment: boolean;
  ruleNoManagerReport: boolean;
}

export interface Participant {
  id: string;
  name: string;
  email: string;
  employeeCode: string | null;
  departmentId: string;
  department: string;
  managerEmail: string | null;
  gender: string | null;
  ageRange: string | null;
  stage: "not_invited" | "invited" | "joined" | "profile_completed" | "gift_purchased";
  joinedLate: boolean;
  inDraw: boolean;
}

export type LateChange = { status: "done"; message: string } | { status: "needs_redraw"; message: string; redrawAllowed: boolean };
