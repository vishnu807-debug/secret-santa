/**
 * Bulk employee upload: read CSV/XLSX → validate row by row → import.
 *
 * Flow used by the manager screen:
 *   1. parseUploadFile()   – turn the uploaded file into plain rows
 *   2. validateRows()      – mark each row valid / invalid (with reasons) / "will update"
 *   3. (manager fixes rows in the preview table; we validate again)
 *   4. commitImport()      – save valid rows, skip invalid ones, return a summary
 */
import ExcelJS from "exceljs";
import Papa from "papaparse";
import { prisma } from "./db";
import { audit } from "./audit";
import { normalizeAgeRange, normalizeGender } from "./constants";

export const TEMPLATE_HEADERS = [
  "Employee Name*",
  "Email*",
  "Department*",
  "Employee ID",
  "Manager Email",
  "Gender",
  "Age Range",
] as const;

export interface ImportRow {
  rowNumber: number; // row number in the original file (header = row 1)
  name: string;
  email: string;
  department: string;
  employeeCode: string;
  managerEmail: string;
  gender: string;
  ageRange: string;
}

export interface ValidatedRow extends ImportRow {
  errors: string[];
  /** true when an employee with this email already exists – the row will update them */
  willUpdate: boolean;
}

const FIELD_ALIASES: Record<keyof Omit<ImportRow, "rowNumber">, string[]> = {
  name: ["employee name", "name", "full name", "employee"],
  email: ["email", "e-mail", "email address", "work email"],
  department: ["department", "dept", "team"],
  employeeCode: ["employee id", "employee code", "staff id", "id"],
  managerEmail: ["manager email", "manager e-mail", "line manager email", "manager"],
  gender: ["gender", "sex"],
  ageRange: ["age range", "age", "age group"],
};

function normalizeHeader(h: string) {
  return h.replace(/\*/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

function mapHeaders(headers: string[]): Partial<Record<keyof Omit<ImportRow, "rowNumber">, number>> {
  const map: Partial<Record<keyof Omit<ImportRow, "rowNumber">, number>> = {};
  headers.forEach((raw, idx) => {
    const h = normalizeHeader(raw ?? "");
    for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
      const key = field as keyof typeof FIELD_ALIASES;
      if (map[key] === undefined && aliases.includes(h)) map[key] = idx;
    }
  });
  return map;
}

function rowsFromMatrix(matrix: string[][]): ImportRow[] {
  if (matrix.length === 0) throw new Error("The file is empty.");
  const headerMap = mapHeaders(matrix[0]);
  const missing = (["name", "email", "department"] as const).filter((f) => headerMap[f] === undefined);
  if (missing.length) {
    throw new Error(
      `Could not find the column(s): ${missing
        .map((m) => ({ name: "Employee Name", email: "Email", department: "Department" })[m])
        .join(", ")}. Please use the template.`,
    );
  }
  const get = (r: string[], f: keyof typeof FIELD_ALIASES) =>
    headerMap[f] === undefined ? "" : String(r[headerMap[f]!] ?? "").trim();

  const rows: ImportRow[] = [];
  matrix.slice(1).forEach((r, i) => {
    if (r.every((c) => String(c ?? "").trim() === "")) return; // skip blank lines
    rows.push({
      rowNumber: i + 2,
      name: get(r, "name"),
      email: get(r, "email"),
      department: get(r, "department"),
      employeeCode: get(r, "employeeCode"),
      managerEmail: get(r, "managerEmail"),
      gender: get(r, "gender"),
      ageRange: get(r, "ageRange"),
    });
  });
  return rows;
}

function cellToString(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return String(v);
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    if ("text" in v && typeof v.text === "string") return v.text; // hyperlinks (emails!)
    if ("richText" in v) return v.richText.map((t) => t.text).join("");
    if ("result" in v && v.result !== undefined) return String(v.result); // formulas
  }
  return String(v);
}

export const MAX_UPLOAD_ROWS = 2000;

export async function parseUploadFile(data: ArrayBuffer, filename: string): Promise<ImportRow[]> {
  const lower = filename.toLowerCase();
  let matrix: string[][];
  if (lower.endsWith(".xlsx")) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(data);
    const ws = wb.worksheets[0];
    if (!ws) throw new Error("The Excel file has no sheets.");
    matrix = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const values: string[] = [];
      for (let c = 1; c <= Math.max(row.cellCount, TEMPLATE_HEADERS.length); c++) {
        values.push(cellToString(row.getCell(c).value));
      }
      matrix.push(values);
    });
  } else if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    const text = new TextDecoder("utf-8").decode(data).replace(/^﻿/, "");
    const parsed = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" });
    matrix = parsed.data;
  } else {
    throw new Error("Please upload a .csv or .xlsx file.");
  }
  const rows = rowsFromMatrix(matrix);
  if (rows.length > MAX_UPLOAD_ROWS) throw new Error(`Too many rows (max ${MAX_UPLOAD_ROWS}).`);
  return rows;
}

// A practical (not RFC-perfect) email check: something@something.tld, no spaces.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function isValidEmail(email: string) {
  return EMAIL_RE.test(email);
}

/**
 * Validate rows. `existingEmails` = emails already saved for this event (lower-case).
 * Pure function: easy to unit-test.
 */
export function validateRows(rows: ImportRow[], existingEmails: Set<string>): ValidatedRow[] {
  const seen = new Map<string, number>(); // email -> first rowNumber
  const fileEmails = new Set(
    rows.map((r) => r.email.trim().toLowerCase()).filter((e) => e && isValidEmail(e)),
  );

  return rows.map((r) => {
    const errors: string[] = [];
    const email = r.email.trim().toLowerCase();
    const managerEmail = r.managerEmail.trim().toLowerCase();

    if (!r.name.trim()) errors.push("Employee Name is required");
    if (!email) errors.push("Email is required");
    else if (!isValidEmail(email)) errors.push(`Invalid email format: "${r.email}"`);
    if (!r.department.trim()) errors.push("Department is required");

    if (email) {
      const firstRow = seen.get(email);
      if (firstRow !== undefined) errors.push(`Duplicate email – already used on row ${firstRow}`);
      else seen.set(email, r.rowNumber);
    }

    if (managerEmail) {
      if (!isValidEmail(managerEmail)) errors.push(`Invalid manager email format: "${r.managerEmail}"`);
      else if (managerEmail === email) errors.push("Manager Email cannot be the employee's own email");
      else if (!fileEmails.has(managerEmail) && !existingEmails.has(managerEmail))
        errors.push(`Manager email "${r.managerEmail}" doesn't match any employee`);
    }

    if (normalizeGender(r.gender) === undefined)
      errors.push(`Gender must be Male, Female or Prefer not to say (got "${r.gender}")`);
    if (normalizeAgeRange(r.ageRange) === undefined)
      errors.push(`Age Range must be 20s, 30s, 40s, 50s+ or Prefer not to say (got "${r.ageRange}")`);

    return { ...r, errors, willUpdate: !!email && existingEmails.has(email) };
  });
}

export async function getExistingEmails(eventId: string) {
  const list = await prisma.employee.findMany({ where: { eventId }, select: { email: true } });
  return new Set(list.map((e) => e.email));
}

export interface ImportSummary {
  added: number;
  updated: number;
  skipped: ValidatedRow[];
  newEmployeeIds: string[];
}

/** Save valid rows (insert or update by email). Invalid rows are skipped and returned. */
export async function commitImport(eventId: string, rows: ImportRow[], actor: string): Promise<ImportSummary> {
  const validated = validateRows(rows, await getExistingEmails(eventId));
  const valid = validated.filter((r) => r.errors.length === 0);
  const skipped = validated.filter((r) => r.errors.length > 0);

  let added = 0;
  let updated = 0;
  const newEmployeeIds: string[] = [];

  await prisma.$transaction(async (tx) => {
    // Departments: re-use existing names case-insensitively, create new ones.
    const depts = await tx.department.findMany({ where: { eventId } });
    const deptByKey = new Map(depts.map((d) => [d.name.toLowerCase(), d]));
    for (const r of valid) {
      const name = r.department.trim().replace(/\s+/g, " ");
      if (!deptByKey.has(name.toLowerCase())) {
        const d = await tx.department.create({ data: { eventId, name } });
        deptByKey.set(name.toLowerCase(), d);
      }
    }

    for (const r of valid) {
      const email = r.email.trim().toLowerCase();
      const dept = deptByKey.get(r.department.trim().replace(/\s+/g, " ").toLowerCase())!;
      const gender = normalizeGender(r.gender) ?? null;
      const ageRange = normalizeAgeRange(r.ageRange) ?? null;
      const base = {
        name: r.name.trim(),
        departmentId: dept.id,
        employeeCode: r.employeeCode.trim() || null,
        managerEmail: r.managerEmail.trim().toLowerCase() || null,
      };
      const existing = await tx.employee.findUnique({ where: { eventId_email: { eventId, email } } });
      if (existing) {
        await tx.employee.update({
          where: { id: existing.id },
          // Gender/age from the file only fill in blanks – never overwrite what the employee chose.
          data: {
            ...base,
            gender: existing.gender ?? gender,
            ageRange: existing.ageRange ?? ageRange,
          },
        });
        updated++;
      } else {
        const created = await tx.employee.create({ data: { eventId, email, ...base, gender, ageRange } });
        newEmployeeIds.push(created.id);
        added++;
      }
    }

    await audit(
      eventId,
      actor,
      "IMPORT",
      { added, updated, skipped: skipped.length, totalRows: rows.length },
      tx,
    );
  });

  return { added, updated, skipped, newEmployeeIds };
}

// ---------- Templates & reports ----------

export function templateCsv(): string {
  const example = ["Jane Doe", "jane.doe@company.com", "Finance", "E1001", "boss@company.com", "Female", "30s"];
  return [TEMPLATE_HEADERS.join(","), example.join(",")].join("\r\n") + "\r\n";
}

export async function templateXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Employees");
  ws.addRow([...TEMPLATE_HEADERS]);
  ws.addRow(["Jane Doe", "jane.doe@company.com", "Finance", "E1001", "boss@company.com", "Female", "30s"]);
  ws.getRow(1).font = { bold: true };
  ws.columns.forEach((c) => (c.width = 24));
  const notes = wb.addWorksheet("How to fill");
  [
    ["Columns marked * are required."],
    ["Gender (optional): Male, Female, Prefer not to say"],
    ["Age Range (optional): 20s, 30s, 40s, 50s+, Prefer not to say"],
    ["Manager Email (optional) must be the email of another employee in the file or already uploaded."],
    ["Re-uploading the same email updates that employee instead of creating a duplicate."],
  ].forEach((r) => notes.addRow(r));
  notes.getColumn(1).width = 100;
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** CSV-escape one value. Also neutralises spreadsheet formula injection (=, +, -, @). */
export function csvCell(v: string | number): string {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
