/**
 * National University (NU) 4.00 grading scale and Honours 1st Year credit map.
 */

export const NU_GRADE_SCALE = {
  "A+": 4.0,
  A: 3.75,
  "A-": 3.5,
  "B+": 3.25,
  B: 3.0,
  "B-": 2.75,
  "C+": 2.5,
  C: 2.25,
  D: 2.0,
  F: 0.0,
  Fail: 0.0,
  Absent: 0.0,
} as const;

export type NuGrade = keyof typeof NU_GRADE_SCALE;

/**
 * Course credits for Honours 1st Year (36 total credits).
 * Unlisted course codes default to DEFAULT_COURSE_CREDITS (4).
 */
export const NU_COURSE_CREDITS: Readonly<Record<string, number>> = {
  "8211571": 4,
  "8212857": 4,
  "8212858": 2,
  "8213051": 4,
  "8213053": 4,
  "8213055": 4,
  "8213056": 4,
  "8213157": 4,
  "8213158": 2,
  "8216651": 3,
  "8216652": 1,
};

export const DEFAULT_COURSE_CREDITS = 4;

export interface CourseGradeInput {
  code: string;
  grade: string;
}

export interface GradedCourse {
  code: string;
  credits: number;
  grade: NuGrade;
  gradePoint: number;
}

export interface CgpaSummary {
  courses: GradedCourse[];
  totalCredits: number;
  cgpa: number;
}

const GRADE_ALIASES: Readonly<Record<string, NuGrade>> = {
  "A+": "A+",
  A: "A",
  "A-": "A-",
  "B+": "B+",
  B: "B",
  "B-": "B-",
  "C+": "C+",
  C: "C",
  D: "D",
  F: "F",
  FAIL: "Fail",
  FAILED: "Fail",
  ABSENT: "Absent",
  ABS: "Absent",
};

/**
 * Normalizes a raw letter grade string from the NU HTML into a canonical NuGrade,
 * or returns null if the string is not a recognized grade.
 */
export function normalizeGrade(rawGrade: string): NuGrade | null {
  const cleaned = rawGrade.trim().replace(/\s+/g, "").toUpperCase();
  return GRADE_ALIASES[cleaned] ?? null;
}

/**
 * Returns the 4.00-scale grade point for a given grade string.
 */
export function getGradePoint(grade: string): number {
  const normalized = normalizeGrade(grade);
  return normalized ? NU_GRADE_SCALE[normalized] : 0;
}

/**
 * Returns true if the grade represents a non-passing outcome (F, Fail, or Absent).
 */
export function isFailingGrade(grade: string): boolean {
  const normalized = normalizeGrade(grade);
  return (
    normalized === "F" || normalized === "Fail" || normalized === "Absent"
  );
}

/**
 * Returns the credit value for a course code, defaulting to 4 if unlisted.
 */
export function getCourseCredits(courseCode: string): number {
  const trimmed = courseCode.trim();
  return NU_COURSE_CREDITS[trimmed] ?? DEFAULT_COURSE_CREDITS;
}

/**
 * Computes credit-weighted CGPA = sum(gradePoint * credits) / sum(credits),
 * rounded to 2 decimal places using exact scaled-integer arithmetic.
 */
export function calculateCgpa(items: CourseGradeInput[]): CgpaSummary {
  const courses: GradedCourse[] = items.map((item) => {
    const code = item.code.trim();
    const normalized = normalizeGrade(item.grade) ?? "F";
    const credits = getCourseCredits(code);
    const gradePoint = NU_GRADE_SCALE[normalized];
    return {
      code,
      credits,
      grade: normalized,
      gradePoint,
    };
  });

  const totalCredits = courses.reduce((sum, c) => sum + c.credits, 0);
  if (totalCredits === 0) {
    return { courses, totalCredits: 0, cgpa: 0 };
  }

  // Multiply grade points by 100 (all NU points are multiples of 0.25) to avoid float drift.
  const scaledWeightedPoints = courses.reduce(
    (sum, c) => sum + Math.round(c.gradePoint * 100) * c.credits,
    0,
  );
  const cgpa = Math.round(scaledWeightedPoints / totalCredits) / 100;

  return {
    courses,
    totalCredits,
    cgpa,
  };
}
