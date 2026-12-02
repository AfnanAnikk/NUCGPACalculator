import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { isFailingGrade, type GradedCourse } from "./nu-grading";

export interface PrintableStudentResult {
  name: string;
  roll: string;
  registration: string;
  examYear: string;
  status: string;
  cgpa: number;
  totalCredits: number;
  courses: GradedCourse[];
}

function isPositiveStatus(status: string): boolean {
  const normalized = status.trim().toLowerCase();
  return (
    (normalized.includes("promoted") && !normalized.includes("not promoted")) ||
    normalized.includes("pass")
  );
}

/**
 * Generates an A4 academic result PDF document containing the student summary
 * and the complete course-by-course breakdown.
 */
export function buildResultPdfDocument(result: PrintableStudentResult): jsPDF {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  // Cyan header banner matching the web card branding
  doc.setFillColor(6, 182, 212);
  doc.roundedRect(margin, 14, contentWidth, 22, 3, 3, "F");

  // Subtle decorative highlight circle in the top-right of the header
  doc.setFillColor(103, 232, 249);
  doc.circle(pageWidth - margin - 10, 21, 9, "F");
  // Re-clip edge cleanly if needed by drawing white outside right margin
  doc.setFillColor(255, 255, 255);
  doc.rect(pageWidth - margin, 10, margin, 30, "F");

  doc.setTextColor(9, 9, 11);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text("NU CGPA Calculator", margin + 6, 23);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text("National University Exam Result Summary", margin + 6, 29.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text(`Exam Year: ${result.examYear}`, pageWidth - margin - 6, 23, {
    align: "right",
  });

  // Student info & CGPA summary box
  const summaryTop = 42;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12.5);
  const nameLines = doc.splitTextToSize(
    result.name || "Student",
    contentWidth - 48,
  ) as string[];
  const nameBlockHeight = Math.max(1, nameLines.length) * 5.5;
  const summaryHeight = Math.max(30, 18 + nameBlockHeight);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(228, 228, 231);
  doc.roundedRect(margin, summaryTop, contentWidth, summaryHeight, 2.5, 2.5, "FD");

  doc.setTextColor(9, 9, 11);
  doc.text(nameLines, margin + 5, summaryTop + 8);

  const metaY = summaryTop + 8 + nameBlockHeight + 1;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(63, 63, 70);
  doc.text(
    `Roll: ${result.roll}   |   Reg: ${result.registration}`,
    margin + 5,
    metaY,
  );

  const statusPositive = isPositiveStatus(result.status);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(statusPositive ? 14 : 185, statusPositive ? 116 : 28, statusPositive ? 144 : 28);
  doc.text(
    `Status: ${result.status}   |   Total Credits: ${result.totalCredits}`,
    margin + 5,
    metaY + 5.5,
  );

  // CGPA callout on the right side of the summary box
  const cgpaCenterX = pageWidth - margin - 20;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(113, 113, 122);
  doc.text("CGPA", cgpaCenterX, summaryTop + 9.5, { align: "center" });

  doc.setFontSize(22);
  doc.setTextColor(8, 145, 178);
  doc.text(result.cgpa.toFixed(2), cgpaCenterX, summaryTop + 18.5, {
    align: "center",
  });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(113, 113, 122);
  doc.text("out of 4.00", cgpaCenterX, summaryTop + 23.5, { align: "center" });

  // Full course breakdown table
  const tableStartY = summaryTop + summaryHeight + 7;
  const generatedLabel = `Generated ${new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  })}  |  Source: result.nu.ac.bd`;

  autoTable(doc, {
    startY: tableStartY,
    margin: { left: margin, right: margin, bottom: 20 },
    head: [["Course Code", "Credits", "Grade", "Grade Point"]],
    body: result.courses.map((course) => [
      course.code,
      String(course.credits),
      course.grade,
      course.gradePoint.toFixed(2),
    ]),
    foot: [
      [
        `Total (${result.courses.length} Courses)`,
        String(result.totalCredits),
        "CGPA",
        result.cgpa.toFixed(2),
      ],
    ],
    theme: "grid",
    headStyles: {
      fillColor: [24, 24, 27],
      textColor: [250, 250, 250],
      fontStyle: "bold",
      fontSize: 9.5,
      halign: "left",
    },
    footStyles: {
      fillColor: [236, 254, 255],
      textColor: [14, 116, 144],
      fontStyle: "bold",
      fontSize: 9.5,
    },
    bodyStyles: {
      textColor: [24, 24, 27],
      fontSize: 9.5,
      cellPadding: 3,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: "auto", fontStyle: "bold" },
      1: { cellWidth: 32, halign: "center" },
      2: { cellWidth: 36, halign: "center" },
      3: { cellWidth: 36, halign: "right" },
    },
    didParseCell(data) {
      if (data.section === "head" || data.section === "foot") {
        if (data.column.index === 1 || data.column.index === 2) {
          data.cell.styles.halign = "center";
        } else if (data.column.index === 3) {
          data.cell.styles.halign = "right";
        }
      }
      if (data.section === "body" && (data.column.index === 2 || data.column.index === 3)) {
        const course = result.courses[data.row.index];
        if (course && isFailingGrade(course.grade)) {
          data.cell.styles.textColor = [220, 38, 38];
          data.cell.styles.fontStyle = "bold";
        } else if (data.column.index === 2) {
          data.cell.styles.textColor = [14, 116, 144];
          data.cell.styles.fontStyle = "bold";
        }
      }
    },
  });

  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setDrawColor(228, 228, 231);
    doc.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(113, 113, 122);
    doc.text(generatedLabel, margin, pageHeight - 9);
    doc.text(
      `Page ${page} of ${totalPages}`,
      pageWidth - margin,
      pageHeight - 9,
      { align: "right" },
    );
  }

  return doc;
}

export function buildPdfFilename(roll: string, examYear: string): string {
  const safeRoll = roll.replace(/[^a-zA-Z0-9_-]/g, "") || "student";
  const safeYear = examYear.replace(/[^0-9]/g, "") || "result";
  return `nu-result-${safeRoll}-${safeYear}.pdf`;
}

/**
 * Generates and triggers browser download of the complete student result PDF.
 */
export function downloadResultPdf(result: PrintableStudentResult): string {
  const doc = buildResultPdfDocument(result);
  const filename = buildPdfFilename(result.roll, result.examYear);
  doc.save(filename);
  return filename;
}
