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
    roll: process.env.NU_FIELD_ROLL || "roll",
    reg: process.env.NU_FIELD_REG || "reg",
    examYear: process.env.NU_FIELD_EXAM_YEAR || "exm_year",
    extra: {
      exm_code: process.env.NU_EXAM_CODE || "2201",
    },
  },
  // Fallback field names in case a portal endpoint expects roll_number/reg_no.
  fallbackFields: {
    roll: "roll_number",
    reg: "reg_no",
    examYear: "exm_year",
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
  const origin = new URL(url).origin;
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Origin: origin,
    Referer: `${origin}/`,
  };

  if (process.env.NU_RELAY_SECRET) {
    headers["x-relay-secret"] = process.env.NU_RELAY_SECRET;
  }

  return fetch(url, {
    method: "POST",
    headers,
    body: params.toString(),
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(NU_PORTAL_CONFIG.timeoutMs),
  });
}

function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.name === "TimeoutError" || err.name === "AbortError") return true;
  const cause = (err as { cause?: { code?: string } }).cause;
  return (
    cause?.code === "UND_ERR_CONNECT_TIMEOUT" ||
    cause?.code === "ETIMEDOUT" ||
    cause?.code === "UND_ERR_HEADERS_TIMEOUT"
  );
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

async function postWithUrlAndFieldFallback(values: {
  roll: string;
  reg: string;
  examYear: string;
}): Promise<Response> {
  const urlsToTry = [NU_PORTAL_CONFIG.targetUrl];
  if (NU_PORTAL_CONFIG.targetUrl.startsWith("http://")) {
    urlsToTry.push(NU_PORTAL_CONFIG.targetUrl.replace("http://", "https://"));
  }

  let lastError: unknown;
  for (const url of urlsToTry) {
    try {
      let response = await postToNuPortal(
        url,
        buildPortalParams(NU_PORTAL_CONFIG.fields, values),
      );
      if (response.status >= 500) {
        response = await postToNuPortal(
          url,
          buildPortalParams(NU_PORTAL_CONFIG.fallbackFields, values),
        );
      }
      return response;
    } catch (err) {
      lastError = err;
      console.error(`[NU Portal Fetch Error] (${url}):`, err);
    }
  }
  throw lastError;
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
    const response = await postWithUrlAndFieldFallback(values);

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
    return {
      ok: false,
      status: 502,
      error: isTimeoutError(err)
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
