import * as cheerio from "cheerio";
import { normalizeGrade, type NuGrade } from "./nu-grading";

export interface ParsedCourse {
  code: string;
  grade: NuGrade;
}

export interface ParsedNuResult {
  name: string;
  status: string;
  courses: ParsedCourse[];
}

export type NuParseOutcome =
  | { ok: true; data: ParsedNuResult }
  | { ok: false; reason: "not_found" | "parse_error"; message: string };

const NOT_FOUND_PATTERNS = [
  /data\s+not\s+found/i,
  /no\s+result\s+found/i,
  /result\s+not\s+found/i,
  /registra?tion\s+not\s+found/i,
  /wrong\s+registra?tion/i,
  /please\s+input\s+correct\s+data/i,
  /invalid\s+(?:roll|reg|registration|exam)/i,
  /result\s+(?:is\s+)?not\s+published/i,
  /record\s+not\s+found/i,
];

const METADATA_LABEL_PATTERN =
  /^(?:name(?:\s+of\s+(?:the\s+)?student)?|student(?:'?s)?\s*name|examinee\s*name|father(?:'?s)?\s*name|mother(?:'?s)?\s*name|college(?:\s+name|\s+code)?|roll(?:\s*no\.?|\s*number)?|exam\.?\s*roll|reg(?:istration)?(?:\s*no\.?|\s*number)?|session|exam(?:\s*year|\s*name)?|subject(?:\s*name)?|degree|course\s*code|paper\s*code|course\s*title|letter\s*grade|grade\s*point|credit|result|final\s*result|status|total|gpa|cgpa)\b/i;

function normalizeWhitespace(value: string): string {
  return value.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function stripLeadingColon(value: string): string {
  return value.replace(/^[:\-\s]+/, "").trim();
}

function findNextCellValue(cells: string[], index: number): string {
  for (let offset = 1; offset <= 2 && index + offset < cells.length; offset++) {
    const candidate = stripLeadingColon(cells[index + offset]);
    if (candidate.length > 0) {
      return candidate;
    }
  }
  return "";
}

function isNameLabel(label: string): boolean {
  return /^(?:name\s+of\s+(?:the\s+)?student|student(?:'?s)?\s*name|examinee(?:'?s)?\s*name|name)\s*:?$/i.test(
    label,
  );
}

function isStatusLabel(label: string): boolean {
  return /^(?:result|final\s*result|promotion\s*status|exam\s*result|status)\s*:?$/i.test(
    label,
  );
}

function extractInlinePrefixedValue(
  text: string,
  prefixRegex: RegExp,
): string | null {
  const match = text.match(prefixRegex);
  if (!match || !match[1]) return null;
  const cleaned = normalizeWhitespace(match[1]);
  return cleaned || null;
}

function extractCourseCodeFromCell(cell: string): string | null {
  const exact = cell.match(/^(\d{6,7})$/);
  if (exact) return exact[1];

  const prefixed = cell.match(/^(\d{6,7})\s*[-:|/]/);
  if (prefixed) return prefixed[1];

  return null;
}

/**
 * Parses an HTML document returned by result.nu.ac.bd and extracts the student
 * name, promotion/result status, and 6-7 digit course codes with letter grades.
 */
export function parseNuResultHtml(html: string): NuParseOutcome {
  const trimmedHtml = html.trim();
  if (!trimmedHtml) {
    return {
      ok: false,
      reason: "parse_error",
      message: "NU portal returned an empty response.",
    };
  }

  const $ = cheerio.load(trimmedHtml);
  const fullText = normalizeWhitespace($.root().text());

  for (const pattern of NOT_FOUND_PATTERNS) {
    if (pattern.test(fullText)) {
      return {
        ok: false,
        reason: "not_found",
        message:
          "Result not found. Please check your Exam Year, Roll Number, and Registration Number.",
      };
    }
  }

  let name = "";
  let status = "";
  const seenCourses = new Set<string>();
  const courses: ParsedCourse[] = [];

  // Only inspect leaf rows (rows that do not wrap nested tables) to avoid duplicate matches.
  const leafRows = $("tr").filter((_, el) => $(el).find("table").length === 0);

  leafRows.each((_, row) => {
    const cells = $(row)
      .children("th, td")
      .map((__, cell) => normalizeWhitespace($(cell).text()))
      .get()
      .filter((text) => text.length > 0);

    if (cells.length === 0) return;

    // 1. Scan for student metadata pairs across cells (handles 2-col or 4-col key/value rows).
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];

      if (!name && isNameLabel(cell)) {
        const candidate = findNextCellValue(cells, i);
        if (candidate && !isNameLabel(candidate)) {
          name = candidate;
        }
      } else if (!name) {
        const inlineName = extractInlinePrefixedValue(
          cell,
          /^(?:name\s+of\s+(?:the\s+)?student|student(?:'?s)?\s*name|examinee(?:'?s)?\s*name|name)\s*:\s*(.+)$/i,
        );
        if (inlineName) name = inlineName;
      }

      if (!status && isStatusLabel(cell)) {
        const candidate = findNextCellValue(cells, i);
        if (candidate && !isStatusLabel(candidate)) {
          status = candidate;
        }
      } else if (!status) {
        const inlineStatus = extractInlinePrefixedValue(
          cell,
          /^(?:final\s*result|promotion\s*status|result|status)\s*:\s*(.+)$/i,
        );
        if (inlineStatus) status = inlineStatus;
      }
    }

    // 2. Extract course code + grade pairs from non-metadata rows.
    if (cells.length >= 2 && !METADATA_LABEL_PATTERN.test(cells[0])) {
      for (let i = 0; i < cells.length; i++) {
        const code = extractCourseCodeFromCell(cells[i]);
        if (!code || seenCourses.has(code)) continue;

        // Look ahead to the nearest grade cell before any subsequent course code.
        for (let j = i + 1; j < cells.length; j++) {
          if (extractCourseCodeFromCell(cells[j])) break;
          const grade = normalizeGrade(cells[j]);
          if (grade) {
            seenCourses.add(code);
            courses.push({ code, grade });
            i = j;
            break;
          }
        }
      }
    }
  });

  // Check if NU returned the search form itself without a result table.
  const looksLikeSearchForm =
    $('select[name="exm_code"]').length > 0 &&
    $('input[name="roll"]').length > 0;

  if (courses.length === 0) {
    if (looksLikeSearchForm) {
      return {
        ok: false,
        reason: "not_found",
        message:
          "Result not found or NU portal returned the search form. Verify your credentials and try again.",
      };
    }
    return {
      ok: false,
      reason: "parse_error",
      message:
        "Could not parse course grades from the NU result page. The portal format may have changed.",
    };
  }

  if (!name) {
    return {
      ok: false,
      reason: "parse_error",
      message:
        "Could not extract student name from the NU result page. The portal format may have changed.",
    };
  }

  return {
    ok: true,
    data: {
      name,
      status: status || "Published",
      courses,
    },
  };
}
