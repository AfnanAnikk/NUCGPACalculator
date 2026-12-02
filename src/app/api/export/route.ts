import crypto from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { DatabaseConfigError, getDb } from "@/lib/db";

interface StudentResultRow {
  roll: string;
  registration: string;
  exam_year: string;
  name: string;
  cgpa: string | number;
  status: string;
}

function isSecretValid(providedKey: string, expectedSecret: string): boolean {
  if (!providedKey || !expectedSecret) return false;
  const a = Buffer.from(providedKey, "utf8");
  const b = Buffer.from(expectedSecret, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function escapeCsvCell(rawValue: string | number, guardFormula = false): string {
  let str = String(rawValue ?? "");
  if (guardFormula && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(request: NextRequest) {
  const providedKey = request.nextUrl.searchParams.get("key") ?? "";
  const expectedSecret = process.env.ADMIN_SECRET ?? "";

  if (!isSecretValid(providedKey, expectedSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const sql = getDb();
    const rows = (await sql`
      SELECT roll, registration, exam_year, name, cgpa, status
      FROM student_results
      ORDER BY cgpa DESC, roll ASC
    `) as StudentResultRow[];

    const header = "Rank,Roll,Registration,Exam Year,Name,CGPA,Status";
    const lines = rows.map((row, idx) => {
      const rank = idx + 1;
      const numericCgpa = Number(row.cgpa);
      const formattedCgpa = Number.isFinite(numericCgpa)
        ? numericCgpa.toFixed(2)
        : String(row.cgpa);

      return [
        escapeCsvCell(rank),
        escapeCsvCell(row.roll),
        escapeCsvCell(row.registration),
        escapeCsvCell(row.exam_year),
        escapeCsvCell(row.name, true),
        escapeCsvCell(formattedCgpa),
        escapeCsvCell(row.status, true),
      ].join(",");
    });

    const csv = [header, ...lines].join("\r\n");

    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="nu_collected_results.csv"',
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    if (err instanceof DatabaseConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    console.error("Failed to export student results:", err);
    return NextResponse.json(
      { error: "Database error while exporting results." },
      { status: 500 },
    );
  }
}
