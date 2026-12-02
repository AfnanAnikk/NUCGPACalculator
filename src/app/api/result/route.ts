import { NextResponse } from "next/server";
import { DatabaseConfigError, getDb } from "@/lib/db";
import { calculateCgpa } from "@/lib/nu-grading";
import { parseNuResultHtml } from "@/lib/nu-parser";

/**
 * NU Result Portal configuration.
 * Adjust the URL or form field names here (or via env vars) if result.nu.ac.bd changes them.
 */
const NU_PORTAL_CONFIG = {
  targetUrl:
    process.env.NU_RESULT_URL || "http://result.nu.ac.bd/result_show.php",
  fields: {
    roll: process.env.NU_FIELD_ROLL || "roll_number",
    reg: process.env.NU_FIELD_REG || "reg_no",
    examYear: process.env.NU_FIELD_EXAM_YEAR || "exm_year",
  },
  // Live result.nu.ac.bd currently expects `roll`, `reg`, `exm_year`, and `exm_code`;
  // used automatically as a fallback if the primary field names return HTTP 5xx.
  livePortalFallbackFields: {
    roll: "roll",
    reg: "reg",
    examYear: "exm_year",
    extra: {
      exm_code: process.env.NU_EXAM_CODE || "2201",
    },
  },
  timeoutMs: 15_000,
} as const;

interface ResultRequestBody {
  examYear?: unknown;
  roll?: unknown;
  reg?: unknown;
}

const REDIRECT_NOT_FOUND_PATTERN =
  /(?:wrong|not[\s+_-]*found|invalid|correct[\s+_-]*data)/i;

async function postToNuPortal(
  url: string,
  params: URLSearchParams,
): Promise<Response> {
  return fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent":
        "Mozilla/5.0 (compatible; NUCGPACalculator/1.0; +https://vercel.app)",
      Referer: "http://result.nu.ac.bd/",
    },
    body: params.toString(),
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(NU_PORTAL_CONFIG.timeoutMs),
  });
}

function buildPortalParams(
  fieldMap: {
    roll: string;
    reg: string;
    examYear: string;
    extra?: Record<string, string>;
  },
  values: { roll: string; reg: string; examYear: string },
): URLSearchParams {
  const params = new URLSearchParams();
  params.set(fieldMap.roll, values.roll);
  params.set(fieldMap.reg, values.reg);
  params.set(fieldMap.examYear, values.examYear);

  if (fieldMap.extra) {
    for (const [key, value] of Object.entries(fieldMap.extra)) {
      params.set(key, value);
    }
  }
  return params;
}

async function fetchNuResultPage(values: {
  roll: string;
  reg: string;
  examYear: string;
}): Promise<
  | { ok: true; html: string }
  | { ok: false; status: 404 | 502; error: string }
> {
  try {
    let response = await postToNuPortal(
      NU_PORTAL_CONFIG.targetUrl,
      buildPortalParams(NU_PORTAL_CONFIG.fields, values),
    );

    if (response.status >= 500) {
      response = await postToNuPortal(
        NU_PORTAL_CONFIG.targetUrl,
        buildPortalParams(NU_PORTAL_CONFIG.livePortalFallbackFields, values),
      );
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location") ?? "";
      const bodyText = await response.text();

      if (REDIRECT_NOT_FOUND_PATTERN.test(location)) {
        return {
          ok: false,
          status: 404,
          error:
            "Result not found. Please check your Exam Year, Roll Number, and Registration Number.",
        };
      }

      const preliminaryParse = parseNuResultHtml(bodyText);
      if (
        preliminaryParse.ok ||
        (!preliminaryParse.ok && preliminaryParse.reason === "not_found")
      ) {
        return { ok: true, html: bodyText };
      }

      if (location) {
        const redirectUrl = new URL(
          location,
          NU_PORTAL_CONFIG.targetUrl,
        ).toString();
        const followed = await fetch(redirectUrl, {
          cache: "no-store",
          signal: AbortSignal.timeout(NU_PORTAL_CONFIG.timeoutMs),
        });
        if (!followed.ok) {
          return {
            ok: false,
            status: 502,
            error: `NU server returned status ${followed.status}. Please try again later.`,
          };
        }
        return { ok: true, html: await followed.text() };
      }

      return { ok: true, html: bodyText };
    }

    if (!response.ok) {
      return {
        ok: false,
        status: 502,
        error: `NU result server returned status ${response.status}. Please try again later.`,
      };
    }

    const html = await response.text();
    return { ok: true, html };
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    return {
      ok: false,
      status: 502,
      error: isTimeout
        ? "NU result server timed out. Please try again in a moment."
        : "Failed to connect to the NU result server. Please try again later.",
    };
  }
}

export async function POST(request: Request) {
  let body: ResultRequestBody;
  try {
    body = (await request.json()) as ResultRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const examYear = typeof body.examYear === "string" ? body.examYear.trim() : "";
  const roll = typeof body.roll === "string" ? body.roll.trim() : "";
  const reg = typeof body.reg === "string" ? body.reg.trim() : "";

  if (!/^\d{4}$/.test(examYear)) {
    return NextResponse.json(
      { error: "Please enter a valid 4-digit Exam Year." },
      { status: 400 },
    );
  }
  if (!/^\d{1,32}$/.test(roll)) {
    return NextResponse.json(
      { error: "Please enter a valid numeric Roll Number." },
      { status: 400 },
    );
  }
  if (!/^\d{1,32}$/.test(reg)) {
    return NextResponse.json(
      { error: "Please enter a valid numeric Registration Number." },
      { status: 400 },
    );
  }

  const fetched = await fetchNuResultPage({ examYear, roll, reg });
  if (!fetched.ok) {
    return NextResponse.json(
      { error: fetched.error },
      { status: fetched.status },
    );
  }

  const parsed = parseNuResultHtml(fetched.html);
  if (!parsed.ok) {
    const status = parsed.reason === "not_found" ? 404 : 422;
    return NextResponse.json({ error: parsed.message }, { status });
  }

  const summary = calculateCgpa(parsed.data.courses);

  try {
    const sql = getDb();
    await sql`
      INSERT INTO student_results (
        roll,
        registration,
        exam_year,
        name,
        status,
        cgpa,
        grades,
        updated_at
      )
      VALUES (
        ${roll},
        ${reg},
        ${examYear},
        ${parsed.data.name},
        ${parsed.data.status},
        ${summary.cgpa.toFixed(2)},
        ${JSON.stringify(summary.courses)}::jsonb,
        NOW()
      )
      ON CONFLICT (roll, registration, exam_year)
      DO UPDATE SET
        name = EXCLUDED.name,
        status = EXCLUDED.status,
        cgpa = EXCLUDED.cgpa,
        grades = EXCLUDED.grades,
        updated_at = NOW()
    `;
  } catch (err) {
    if (err instanceof DatabaseConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    console.error("Failed to upsert student result:", err);
    return NextResponse.json(
      { error: "Database error while saving student result." },
      { status: 500 },
    );
  }

  return NextResponse.json({
    name: parsed.data.name,
    roll,
    registration: reg,
    examYear,
    status: parsed.data.status,
    cgpa: summary.cgpa,
    totalCredits: summary.totalCredits,
    courses: summary.courses,
  });
}
