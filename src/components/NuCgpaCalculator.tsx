"use client";

import { useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  Download,
  ExternalLink,
  Loader2,
  Printer,
  RotateCcw,
} from "lucide-react";
import { isFailingGrade, type GradedCourse } from "@/lib/nu-grading";

interface ResultResponse {
  name: string;
  roll: string;
  registration: string;
  examYear: string;
  status: string;
  cgpa: number;
  totalCredits: number;
  courses: GradedCourse[];
}

type FieldKey = "examYear" | "roll" | "reg";
type FieldErrors = Partial<Record<FieldKey, string>>;

const DEFAULT_EXAM_YEAR = "2025";

function validateField(field: FieldKey, value: string): string | undefined {
  const trimmed = value.trim();
  if (field === "examYear") {
    if (!trimmed) return "Enter a 4-digit exam year.";
    if (!/^\d{4}$/.test(trimmed)) return "Exam year must be 4 digits.";
    return undefined;
  }
  if (field === "roll") {
    if (!trimmed) return "Enter your roll number.";
    if (!/^\d{1,32}$/.test(trimmed)) return "Roll number must contain digits only.";
    return undefined;
  }
  if (!trimmed) return "Enter your registration number.";
  if (!/^\d{1,32}$/.test(trimmed)) {
    return "Registration number must contain digits only.";
  }
  return undefined;
}

function isPositiveStatus(status: string): boolean {
  const normalized = status.trim().toLowerCase();
  return (
    (normalized.includes("promoted") && !normalized.includes("not promoted")) ||
    normalized.includes("pass")
  );
}

export function NuCgpaCalculator() {
  const [examYear, setExamYear] = useState(DEFAULT_EXAM_YEAR);
  const [roll, setRoll] = useState("");
  const [reg, setReg] = useState("");

  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResultResponse | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");

  const examYearRef = useRef<HTMLInputElement>(null);
  const rollRef = useRef<HTMLInputElement>(null);
  const regRef = useRef<HTMLInputElement>(null);

  const handleFieldChange = (field: FieldKey, value: string) => {
    if (field === "examYear") setExamYear(value);
    if (field === "roll") setRoll(value);
    if (field === "reg") setReg(value);

    // Clear field error immediately as user fixes the value.
    if (fieldErrors[field]) {
      const nextErr = validateField(field, value);
      setFieldErrors((prev) => ({ ...prev, [field]: nextErr }));
    }
    if (error) setError(null);
  };

  const handleFieldBlur = (field: FieldKey, value: string) => {
    // Only validate after interaction if user entered content or previously touched.
    if (!value.trim() && !touched[field]) return;
    setTouched((prev) => ({ ...prev, [field]: true }));
    const err = validateField(field, value);
    setFieldErrors((prev) => ({ ...prev, [field]: err }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const errors: FieldErrors = {
      examYear: validateField("examYear", examYear),
      roll: validateField("roll", roll),
      reg: validateField("reg", reg),
    };
    setTouched({ examYear: true, roll: true, reg: true });
    setFieldErrors(errors);

    if (errors.examYear) {
      examYearRef.current?.focus();
      return;
    }
    if (errors.roll) {
      rollRef.current?.focus();
      return;
    }
    if (errors.reg) {
      regRef.current?.focus();
      return;
    }

    setIsLoading(true);
    setError(null);
    setResult(null);
    setStatusAnnouncement("");

    try {
      const response = await fetch("/api/result", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examYear: examYear.trim(),
          roll: roll.trim(),
          reg: reg.trim(),
        }),
      });

      const payload = (await response.json().catch(() => null)) as
        | (ResultResponse & { error?: string })
        | null;

      if (!response.ok || !payload || payload.error) {
        setError(
          payload?.error ||
            "Unable to fetch your result right now. Please try again.",
        );
        return;
      }

      setResult(payload);
      setStatusAnnouncement(
        `Result loaded for ${payload.name}. CGPA ${payload.cgpa.toFixed(2)}, ${payload.status}.`,
      );
    } catch {
      setError(
        "Network error while contacting the server. Please check your connection and try again.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!result || isGeneratingPdf) return;
    setIsGeneratingPdf(true);
    setError(null);

    try {
      const { downloadResultPdf } = await import("@/lib/result-pdf");
      const filename = downloadResultPdf(result);
      setStatusAnnouncement(`Downloaded ${filename}.`);
    } catch {
      setError("Failed to generate the PDF file. You can still use Print.");
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handlePrint = () => {
    if (!result) return;
    window.print();
  };

  const handleReset = () => {
    setExamYear(DEFAULT_EXAM_YEAR);
    setRoll("");
    setReg("");
    setTouched({});
    setFieldErrors({});
    setError(null);
    setResult(null);
    setStatusAnnouncement("Form cleared.");
    rollRef.current?.focus();
  };

  const inputBaseClass =
    "w-full min-h-[46px] rounded-xl bg-[#1c1c1f] border px-3.5 py-2.5 text-base text-zinc-100 placeholder:text-zinc-500 transition-colors focus:outline-none focus-visible:ring-2";

  const inputStateClass = (hasError: boolean) =>
    hasError
      ? "border-red-500/70 focus:border-red-400 focus-visible:ring-red-400/25"
      : "border-[#2a2a2f] focus:border-cyan-400 focus-visible:ring-cyan-400/25";

  return (
    <section
      aria-labelledby="calculator-title"
      className="nu-print-card w-full max-w-[420px] rounded-2xl bg-[#141416] border border-[#242428] shadow-[0_24px_60px_rgba(0,0,0,0.65)] overflow-hidden"
    >
      {/* Cyan Header Banner */}
      <header className="relative overflow-hidden bg-cyan-500 px-6 py-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-8 -right-6 h-28 w-28 rounded-full bg-cyan-300/35"
        />
        <h1
          id="calculator-title"
          className="relative text-lg font-bold tracking-tight text-zinc-950"
        >
          NU CGPA Calculator
        </h1>
      </header>

      {/* Main Form & Results Area */}
      <div className="p-6 space-y-5">
        <form onSubmit={handleSubmit} noValidate className="space-y-4 print:hidden">
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
              STUDENT INFO
            </p>

            {/* Row 1: 2-column grid */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="examYear"
                  className="block text-xs font-medium text-zinc-400 mb-1.5"
                >
                  Exam Year
                </label>
                <input
                  ref={examYearRef}
                  id="examYear"
                  name="examYear"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="next"
                  required
                  value={examYear}
                  onChange={(e) => handleFieldChange("examYear", e.target.value)}
                  onBlur={(e) => handleFieldBlur("examYear", e.target.value)}
                  placeholder="2025"
                  aria-invalid={fieldErrors.examYear ? "true" : "false"}
                  aria-describedby={
                    fieldErrors.examYear ? "examYear-error" : undefined
                  }
                  className={`${inputBaseClass} ${inputStateClass(Boolean(fieldErrors.examYear))}`}
                />
                {fieldErrors.examYear && (
                  <p
                    id="examYear-error"
                    className="mt-1 text-xs text-red-400"
                  >
                    {fieldErrors.examYear}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="roll"
                  className="block text-xs font-medium text-zinc-400 mb-1.5"
                >
                  Roll Number
                </label>
                <input
                  ref={rollRef}
                  id="roll"
                  name="roll"
                  type="text"
                  inputMode="numeric"
                  maxLength={32}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="next"
                  required
                  value={roll}
                  onChange={(e) => handleFieldChange("roll", e.target.value)}
                  onBlur={(e) => handleFieldBlur("roll", e.target.value)}
                  placeholder="e.g. 1234567"
                  aria-invalid={fieldErrors.roll ? "true" : "false"}
                  aria-describedby={fieldErrors.roll ? "roll-error" : undefined}
                  className={`${inputBaseClass} ${inputStateClass(Boolean(fieldErrors.roll))}`}
                />
                {fieldErrors.roll && (
                  <p id="roll-error" className="mt-1 text-xs text-red-400">
                    {fieldErrors.roll}
                  </p>
                )}
              </div>
            </div>

            {/* Row 2: Full-width Registration Number */}
            <div>
              <label
                htmlFor="reg"
                className="block text-xs font-medium text-zinc-400 mb-1.5"
              >
                Registration Number
              </label>
              <input
                ref={regRef}
                id="reg"
                name="reg"
                type="text"
                inputMode="numeric"
                maxLength={32}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="done"
                required
                value={reg}
                onChange={(e) => handleFieldChange("reg", e.target.value)}
                onBlur={(e) => handleFieldBlur("reg", e.target.value)}
                placeholder="e.g. 22101234567"
                aria-invalid={fieldErrors.reg ? "true" : "false"}
                aria-describedby={fieldErrors.reg ? "reg-error" : undefined}
                className={`${inputBaseClass} ${inputStateClass(Boolean(fieldErrors.reg))}`}
              />
              {fieldErrors.reg && (
                <p id="reg-error" className="mt-1 text-xs text-red-400">
                  {fieldErrors.reg}
                </p>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full min-h-12 rounded-xl bg-cyan-400 hover:bg-cyan-300 active:bg-cyan-500 text-zinc-950 font-semibold text-sm px-4 py-3 flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Fetching Result...</span>
              </>
            ) : (
              <>
                <Activity className="h-4 w-4" aria-hidden="true" />
                <span>Calculate CGPA</span>
              </>
            )}
          </button>
        </form>

        {/* Polite status announcer for screen readers */}
        <div aria-live="polite" className="sr-only">
          {statusAnnouncement}
        </div>

        {/* Error Box */}
        {error && (
          <div
            role="alert"
            className="print:hidden rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300 flex items-start gap-2.5"
          >
            <AlertCircle
              className="h-4 w-4 shrink-0 mt-0.5 text-red-400"
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        )}

        {/* Result Display */}
        {result && (
          <div className="space-y-3.5 pt-1">
            <div className="nu-print-summary rounded-xl border border-[#242428] bg-[#19191d] p-4 flex items-center justify-between gap-4">
              <div className="min-w-0 space-y-1.5">
                <p className="text-sm font-semibold text-zinc-100 print:text-zinc-950 truncate">
                  {result.name}
                </p>
                <p className="text-xs text-zinc-400 print:text-zinc-600 tabular-nums">
                  Roll: {result.roll} &middot; {result.totalCredits} Credits
                </p>
                <p className="hidden print:block text-xs text-zinc-600 tabular-nums">
                  Reg: {result.registration} &middot; Exam Year: {result.examYear}
                </p>
                <span
                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium border ${
                    isPositiveStatus(result.status)
                      ? "border-cyan-400/30 bg-cyan-400/10 text-cyan-300 print:text-cyan-800 print:border-cyan-700/30"
                      : "border-red-400/30 bg-red-400/10 text-red-300 print:text-red-700 print:border-red-700/30"
                  }`}
                >
                  {result.status}
                </span>
              </div>

              <div className="text-right shrink-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 print:text-zinc-600">
                  CGPA
                </p>
                <p className="text-3xl font-bold tracking-tight tabular-nums text-cyan-400 print:text-cyan-700">
                  {result.cgpa.toFixed(2)}
                </p>
              </div>
            </div>

            {/* Scrollable 3-column Course Table */}
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="courses-table-caption"
              className="nu-table-scroll max-h-60 overflow-y-auto rounded-xl border border-[#242428] bg-[#111113] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
            >
              <table className="w-full text-left text-sm border-separate border-spacing-0">
                <caption id="courses-table-caption" className="sr-only">
                  Course grades and credits for {result.name}
                </caption>
                <thead className="sticky top-0 z-10 bg-[#18181c] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  <tr>
                    <th
                      scope="col"
                      className="px-3.5 py-2.5 border-b border-[#242428]"
                    >
                      Course
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-2.5 text-center border-b border-[#242428]"
                    >
                      Credits
                    </th>
                    <th
                      scope="col"
                      className="px-3.5 py-2.5 text-right border-b border-[#242428]"
                    >
                      Grade
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1f1f24]">
                  {result.courses.map((course) => {
                    const failing = isFailingGrade(course.grade);
                    return (
                      <tr
                        key={course.code}
                        className="hover:bg-[#18181c]/70 transition-colors"
                      >
                        <td className="px-3.5 py-2.5 font-mono text-xs text-zinc-200 tabular-nums">
                          {course.code}
                        </td>
                        <td className="px-3 py-2.5 text-center text-xs text-zinc-400 tabular-nums">
                          {course.credits}
                        </td>
                        <td
                          className={`px-3.5 py-2.5 text-right text-xs font-semibold ${
                            failing
                              ? "nu-grade-fail text-red-400"
                              : "nu-grade-pass text-cyan-300"
                          }`}
                        >
                          {course.grade}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Download PDF & Print Actions */}
            <div className="print:hidden flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={isGeneratingPdf}
                className="flex-1 min-h-10 rounded-xl border border-cyan-400/35 bg-cyan-400/10 hover:bg-cyan-400/20 text-cyan-300 font-medium text-xs px-3.5 py-2.5 flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
              >
                {isGeneratingPdf ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Generating PDF...</span>
                  </>
                ) : (
                  <>
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download PDF</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="min-h-10 rounded-xl border border-[#2a2a2f] bg-[#1c1c1f] hover:bg-[#242429] text-zinc-200 font-medium text-xs px-3.5 py-2.5 flex items-center justify-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Print</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Footer Bar */}
      <footer className="print:hidden border-t border-[#222226] px-6 py-4 flex items-center justify-between text-xs">
        <a
          href="http://result.nu.ac.bd/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-zinc-400 hover:text-cyan-300 transition-colors min-h-8 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 rounded"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          <span>NU Result Portal</span>
        </a>

        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 text-zinc-400 hover:text-zinc-100 transition-colors min-h-8 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 rounded"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset</span>
        </button>
      </footer>
    </section>
  );
}
