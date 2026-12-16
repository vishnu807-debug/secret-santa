import { describe, expect, it, beforeEach } from "vitest";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import {
  commitImport,
  parseUploadFile,
  templateCsv,
  templateXlsx,
  validateRows,
  type ImportRow,
} from "@/lib/import";
import { createTestEvent, resetDb } from "./helpers";

function row(n: number, p: Partial<ImportRow>): ImportRow {
  return {
    rowNumber: n,
    name: "Person " + n,
    email: `p${n}@acme.com`,
    department: "Sales",
    employeeCode: "",
    managerEmail: "",
    gender: "",
    ageRange: "",
    ...p,
  };
}

const enc = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;

describe("upload validation", () => {
  it("accepts a valid row", () => {
    const [r] = validateRows([row(2, {})], new Set());
    expect(r.errors).toEqual([]);
    expect(r.willUpdate).toBe(false);
  });

  it("flags missing required fields", () => {
    const [r] = validateRows([row(2, { name: "", email: "", department: " " })], new Set());
    expect(r.errors).toContain("Employee Name is required");
    expect(r.errors).toContain("Email is required");
    expect(r.errors).toContain("Department is required");
  });

  it("flags invalid email formats", () => {
    for (const bad of ["no-at-sign", "a@b", "two@@x.com", "sp ace@x.com", "x@y.c"]) {
      const [r] = validateRows([row(2, { email: bad })], new Set());
      expect(r.errors.join()).toMatch(/Invalid email/);
    }
  });

  it("flags duplicates within the file (case-insensitive), keeping the first", () => {
    const out = validateRows(
      [row(2, { email: "dup@acme.com" }), row(3, { email: "DUP@acme.com" })],
      new Set(),
    );
    expect(out[0].errors).toEqual([]);
    expect(out[1].errors[0]).toMatch(/Duplicate email – already used on row 2/);
  });

  it("marks emails already in the system as updates, not errors", () => {
    const [r] = validateRows([row(2, { email: "old@acme.com" })], new Set(["old@acme.com"]));
    expect(r.errors).toEqual([]);
    expect(r.willUpdate).toBe(true);
  });

  it("checks manager emails against the file and the system", () => {
    const out = validateRows(
      [
        row(2, { email: "boss@acme.com" }),
        row(3, { managerEmail: "boss@acme.com" }), // in file
        row(4, { managerEmail: "legacy@acme.com" }), // in system
        row(5, { managerEmail: "ghost@acme.com" }), // nowhere
        row(6, { email: "self@acme.com", managerEmail: "self@acme.com" }),
      ],
      new Set(["legacy@acme.com"]),
    );
    expect(out[1].errors).toEqual([]);
    expect(out[2].errors).toEqual([]);
    expect(out[3].errors[0]).toMatch(/doesn't match any employee/);
    expect(out[4].errors[0]).toMatch(/own email/);
  });

  it("validates optional gender / age range values", () => {
    const out = validateRows(
      [
        row(2, { gender: "f", ageRange: "30s" }),
        row(3, { gender: "Prefer not to say", ageRange: "50+" }),
        row(4, { gender: "robot", ageRange: "teen" }),
      ],
      new Set(),
    );
    expect(out[0].errors).toEqual([]);
    expect(out[1].errors).toEqual([]);
    expect(out[2].errors).toHaveLength(2);
  });
});

describe("file parsing", () => {
  it("parses the CSV template (with BOM and flexible headers)", async () => {
    const rows = await parseUploadFile(enc("﻿" + templateCsv()), "t.csv");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: "Jane Doe", email: "jane.doe@company.com", department: "Finance" });
  });

  it("parses the XLSX template", async () => {
    const buf = await templateXlsx();
    const rows = await parseUploadFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, "t.xlsx");
    expect(rows[0]).toMatchObject({ name: "Jane Doe", gender: "Female", ageRange: "30s" });
  });

  it("reads hyperlink-style email cells in Excel", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("x");
    ws.addRow(["Employee Name*", "Email*", "Department*"]);
    ws.addRow(["Al", { text: "al@acme.com", hyperlink: "mailto:al@acme.com" }, "IT"]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const rows = await parseUploadFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, "x.xlsx");
    expect(rows[0].email).toBe("al@acme.com");
  });

  it("rejects files without required columns", async () => {
    await expect(parseUploadFile(enc("Foo,Bar\n1,2\n"), "x.csv")).rejects.toThrow(/Could not find/);
  });

  it("rejects other file types", async () => {
    await expect(parseUploadFile(enc("hello"), "x.pdf")).rejects.toThrow(/csv or .xlsx/);
  });
});

describe("import into the database", () => {
  beforeEach(resetDb);

  it("adds, updates by email, skips invalid rows and auto-creates departments", async () => {
    const ev = await createTestEvent();
    const first = await commitImport(
      ev.id,
      [
        row(2, { email: "a@acme.com", department: "Sales", gender: "Male" }),
        row(3, { email: "b@acme.com", department: "Finance" }),
        row(4, { email: "bad", department: "Finance" }),
      ],
      "manager:test",
    );
    expect(first.added).toBe(2);
    expect(first.updated).toBe(0);
    expect(first.skipped).toHaveLength(1);
    expect(await prisma.department.count({ where: { eventId: ev.id } })).toBe(2);

    // Employee changes their own gender; a re-upload must not overwrite it
    await prisma.employee.update({ where: { eventId_email: { eventId: ev.id, email: "a@acme.com" } }, data: { gender: "UNDISCLOSED" } });

    const second = await commitImport(
      ev.id,
      [
        row(2, { name: "Alice Renamed", email: "A@ACME.com", department: "sales", gender: "Female" }),
        row(3, { email: "c@acme.com", department: "Marketing", managerEmail: "a@acme.com" }),
      ],
      "manager:test",
    );
    expect(second.added).toBe(1);
    expect(second.updated).toBe(1);
    const a = await prisma.employee.findUniqueOrThrow({ where: { eventId_email: { eventId: ev.id, email: "a@acme.com" } } });
    expect(a.name).toBe("Alice Renamed");
    expect(a.gender).toBe("UNDISCLOSED");
    expect(await prisma.employee.count({ where: { eventId: ev.id } })).toBe(3);
    // "sales" matched the existing "Sales" department instead of creating a new one
    expect(await prisma.department.count({ where: { eventId: ev.id } })).toBe(3);
    expect(await prisma.auditLog.count({ where: { eventId: ev.id, action: "IMPORT" } })).toBe(2);
  });
});
