import { NextResponse } from "next/server";
import { z } from "zod";
import { renderPdf } from "./pdf";
import type { ReportDocument } from "./document";

export const exportFormat = z.enum(["csv", "pdf"]);

export function csvText(value: string) {
  const text = /^[\s\p{Cf}]*[=+@-]|^[\t\r\n]/u.test(value)
    ? "'" + value
    : value;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function renderCsv(report: ReportDocument) {
  const rows = [
    [report.title],
    ["Akses", report.privacy],
    ["Mulai", report.from],
    ["Sampai", report.to],
    ["Waktu laporan (UTC)", report.asOf],
    ["Zona waktu", report.timezone],
  ].map((row) => row.map(csvText).join(","));
  for (const section of report.sections) {
    rows.push(
      "",
      csvText(section.heading),
      section.columns.map(csvText).join(","),
    );
    for (const row of section.rows)
      rows.push(
        row
          .map((cell) => {
            if (typeof cell === "string") return csvText(cell);
            // Excel only preserves 15 significant digits in its numeric cells.
            return /^-?\d{1,15}$/.test(cell.rupiah)
              ? cell.rupiah
              : csvText("'" + cell.rupiah);
          })
          .join(","),
      );
  }
  return "\uFEFF" + rows.join("\r\n") + "\r\n";
}

export async function reportResponse(
  report: ReportDocument,
  format: z.infer<typeof exportFormat>,
) {
  return new NextResponse(
    format === "csv" ? renderCsv(report) : await renderPdf(report),
    {
      headers: {
        "Content-Type":
          format === "csv" ? "text/csv; charset=utf-8" : "application/pdf",
        "Content-Disposition":
          'attachment; filename="laporan-' +
          report.from +
          "_" +
          report.to +
          "." +
          format +
          '"',
      },
    },
  );
}
