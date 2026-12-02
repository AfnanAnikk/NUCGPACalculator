import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateCgpa,
  getCourseCredits,
  getGradePoint,
  isFailingGrade,
  normalizeGrade,
} from "../nu-grading";
import { parseNuResultHtml } from "../nu-parser";
import { buildPdfFilename, buildResultPdfDocument } from "../result-pdf";

test("NU grade scale and failing detection", () => {
  assert.equal(getGradePoint("A+"), 4.0);
  assert.equal(getGradePoint("A"), 3.75);
  assert.equal(getGradePoint("A-"), 3.5);
  assert.equal(getGradePoint("B+"), 3.25);
  assert.equal(getGradePoint("B"), 3.0);
  assert.equal(getGradePoint("B-"), 2.75);
  assert.equal(getGradePoint("C+"), 2.5);
  assert.equal(getGradePoint("C"), 2.25);
  assert.equal(getGradePoint("D"), 2.0);
  assert.equal(getGradePoint("F"), 0.0);
  assert.equal(getGradePoint("Fail"), 0.0);
  assert.equal(getGradePoint("Absent"), 0.0);
  assert.equal(normalizeGrade("  abs "), "Absent");
  assert.equal(normalizeGrade("fail"), "Fail");
  assert.equal(normalizeGrade("b+"), "B+");
  assert.equal(normalizeGrade("Z"), null);

  assert.equal(isFailingGrade("F"), true);
  assert.equal(isFailingGrade("Fail"), true);
  assert.equal(isFailingGrade("Absent"), true);
  assert.equal(isFailingGrade("D"), false);
  assert.equal(isFailingGrade("A+"), false);
});

test("Honours 1st Year course credits sum to 36 and unlisted defaults to 4", () => {
  const codes = [
    "8211571",
    "8212857",
    "8212858",
    "8213051",
    "8213053",
    "8213055",
    "8213056",
    "8213157",
    "8213158",
    "8216651",
    "8216652",
  ];
  const total = codes.reduce((sum, code) => sum + getCourseCredits(code), 0);
  assert.equal(total, 36);
  assert.equal(getCourseCredits("8216651"), 3);
  assert.equal(getCourseCredits("8216652"), 1);
  assert.equal(getCourseCredits("8212858"), 2);
  assert.equal(getCourseCredits("211501"), 4);
});

test("calculateCgpa computes credit-weighted CGPA rounded to 2 decimals", () => {
  const summary = calculateCgpa([
    { code: "8211571", grade: "A+" }, // 4 * 4.00 = 16.00
    { code: "8212857", grade: "A" }, // 4 * 3.75 = 15.00
    { code: "8212858", grade: "B+" }, // 2 * 3.25 = 6.50
    { code: "8213051", grade: "A-" }, // 4 * 3.50 = 14.00
    { code: "8213053", grade: "B" }, // 4 * 3.00 = 12.00
    { code: "8213055", grade: "B-" }, // 4 * 2.75 = 11.00
    { code: "8213056", grade: "C+" }, // 4 * 2.50 = 10.00
    { code: "8213157", grade: "C" }, // 4 * 2.25 = 9.00
    { code: "8213158", grade: "D" }, // 2 * 2.00 = 4.00
    { code: "8216651", grade: "Fail" }, // 3 * 0.00 = 0.00
    { code: "8216652", grade: "Absent" }, // 1 * 0.00 = 0.00
  ]);

  // Total weighted points = 97.50, total credits = 36 => 97.50 / 36 = 2.70833... => 2.71
  assert.equal(summary.totalCredits, 36);
  assert.equal(summary.cgpa, 2.71);
});

test("parseNuResultHtml extracts student name, status, and courses from NU #customers markup", () => {
  const html = `
    <html>
      <body>
        <table class="tble">
          <tr><td>Name of Student</td><td>MD. ASHRAFUL ISLAM</td></tr>
          <tr><td>Roll No</td><td>1234567</td></tr>
          <tr><td>Reg. No</td><td>22101234567</td></tr>
          <tr><td>College</td><td>[1234] DHAKA COLLEGE</td></tr>
          <tr><td>Result</td><td>Promoted</td></tr>
        </table>
        <table id="customers">
          <tr><th>Course Code</th><th>Course Title</th><th>Letter Grade</th></tr>
          <tr><td>8211571</td><td>Course A</td><td>A+</td></tr>
          <tr><td>8212857</td><td>Course B</td><td>A-</td></tr>
          <tr><td>8212858</td><td>Lab A</td><td>Fail</td></tr>
          <tr><td>8216652</td><td>Viva</td><td>Absent</td></tr>
        </table>
      </body>
    </html>
  `;

  const parsed = parseNuResultHtml(html);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.equal(parsed.data.name, "MD. ASHRAFUL ISLAM");
  assert.equal(parsed.data.status, "Promoted");
  assert.deepEqual(parsed.data.courses, [
    { code: "8211571", grade: "A+" },
    { code: "8212857", grade: "A-" },
    { code: "8212858", grade: "Fail" },
    { code: "8216652", grade: "Absent" },
  ]);
});

test("parseNuResultHtml handles colon-separator tables and nested layouts", () => {
  const html = `
    <table>
      <tr>
        <td>
          <table>
            <tr><td>Student's Name</td><td>:</td><td>FARHANA AKTER</td></tr>
            <tr><td>Final Result</td><td>:</td><td>Not Promoted</td></tr>
          </table>
        </td>
      </tr>
      <tr>
        <td>
          <table>
            <tr><td>211501</td><td>History</td><td>4</td><td>B+</td></tr>
            <tr><td>8213051 - Programming</td><td>C</td></tr>
          </table>
        </td>
      </tr>
    </table>
  `;

  const parsed = parseNuResultHtml(html);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.equal(parsed.data.name, "FARHANA AKTER");
  assert.equal(parsed.data.status, "Not Promoted");
  assert.deepEqual(parsed.data.courses, [
    { code: "211501", grade: "B+" },
    { code: "8213051", grade: "C" },
  ]);
});

test("parseNuResultHtml classifies NU not-found and unparseable responses cleanly", () => {
  const notFoundHtml = `
    <html><body>
      <table width="387">
        <tr><td>&nbsp;</td><td><font color="#FF0000"><strong>Data not found. Please input correct data </strong></font></td></tr>
      </table>
    </body></html>
  `;
  const notFound = parseNuResultHtml(notFoundHtml);
  assert.equal(notFound.ok, false);
  if (!notFound.ok) assert.equal(notFound.reason, "not_found");

  const garbled = parseNuResultHtml("<html><body><div>Maintenance</div></body></html>");
  assert.equal(garbled.ok, false);
  if (!garbled.ok) assert.equal(garbled.reason, "parse_error");
});

test("parseNuResultHtml handles live result_show.php malformed nested table layout", () => {
  const liveLayoutHtml = `
    <html><body>
      <div style="width:60%; margin:auto;">
        <table width="100%" align="center" id="customers">
          <tr bgcolor="#FFFFFF">
            <td><strong> Name of Student </strong></td>
            <td><b>SAMPLE STUDENT</b></td>
          </tr>
          <tr bgcolor="#FFFFFF">
            <td>Exam. Roll </td>
            <td>9000001</td>
          </tr>
          <tr bgcolor="#FFFFFF">
            <td>Registration No. </td>
            <td>24000000001</td>
          </tr>
          <tr bgcolor="#FFFFFF">
            <td><strong>Result</strong></td>
            <td>Promoted          </td>
          </tr>
        </table>
        <table width="100%" align="center">
          <tr><td><strong>Course-wise Letter Grade</strong></td></tr>
          <tr><td></td></tr>
          <table border="0" width="100%" id="customers">
            <tr><td><b>Course Code</b></td><td><b>Obtained Grade</b></td></tr>
            <tr><td>8211571</td><td>B+</td></tr>
            <tr><td>8212551</td><td>C+</td></tr>
            <tr><td>8216651</td><td>C+</td></tr>
            <tr><td>8216652</td><td>A+</td></tr>
          </table>
        </table>
      </div>
    </body></html>
  `;

  const parsed = parseNuResultHtml(liveLayoutHtml);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.equal(parsed.data.name, "SAMPLE STUDENT");
  assert.equal(parsed.data.status, "Promoted");
  assert.deepEqual(parsed.data.courses, [
    { code: "8211571", grade: "B+" },
    { code: "8212551", grade: "C+" },
    { code: "8216651", grade: "C+" },
    { code: "8216652", grade: "A+" },
  ]);
});

test("buildResultPdfDocument generates valid single and multi-page PDF bytes", () => {
  const courses = calculateCgpa([
    { code: "8211571", grade: "A+" },
    { code: "8212857", grade: "A" },
    { code: "8212858", grade: "Fail" },
    { code: "8216652", grade: "Absent" },
  ]);

  const doc = buildResultPdfDocument({
    name: "MD. ASHRAFUL ISLAM",
    roll: "1234567",
    registration: "22101234567",
    examYear: "2025",
    status: "Promoted",
    cgpa: courses.cgpa,
    totalCredits: courses.totalCredits,
    courses: courses.courses,
  });

  const bytes = new Uint8Array(doc.output("arraybuffer"));
  const header = Buffer.from(bytes.subarray(0, 5)).toString("ascii");
  assert.equal(header, "%PDF-");
  assert.ok(bytes.byteLength > 1000);
  assert.equal(buildPdfFilename("1234567", "2025"), "nu-result-1234567-2025.pdf");

  // Ensure a long course list paginates cleanly into multiple pages.
  const manyCourses = Array.from({ length: 30 }, (_, idx) => ({
    code: String(8211500 + idx),
    credits: 4,
    grade: idx % 5 === 0 ? ("Fail" as const) : ("A" as const),
    gradePoint: idx % 5 === 0 ? 0 : 3.75,
  }));
  const multiPageDoc = buildResultPdfDocument({
    name: "FARHANA AKTER",
    roll: "7654321",
    registration: "22109998887",
    examYear: "2025",
    status: "Promoted",
    cgpa: 3.0,
    totalCredits: 120,
    courses: manyCourses,
  });
  assert.ok(multiPageDoc.getNumberOfPages() >= 2);
});
