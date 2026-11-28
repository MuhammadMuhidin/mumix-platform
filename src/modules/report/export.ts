import { NextResponse } from "next/server";
import { z } from "zod";
import PDFDocument from "pdfkit";
import path from "node:path";
import { formatMoney } from "@/modules/finance/input";
import { dateLabel, snapshotLabel } from "./labels";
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

async function renderPdf(
  report: ReportDocument,
): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = new PDFDocument({
    size: "A4",
    margin: 48,
    font: path.join(
      process.cwd(),
      "node_modules/@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff",
    ),
    info: { Title: report.title },
  });
  const content = new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    pdf.on("data", (chunk: Buffer) => chunks.push(chunk));
    pdf.on("error", reject);
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
  });
  pdf.fontSize(23).text(report.title).moveDown(0.4);
  pdf
    .fontSize(10)
    .fillColor("#405855")
    .text(
      dateLabel(report.from) +
        " – " +
        dateLabel(report.to) +
        " · " +
        report.privacy,
    )
    .text(
      snapshotLabel(report.asOf, report.timezone) + " · " + report.timezone,
    );
  for (const section of report.sections) {
    const bottom = pdf.page.height - pdf.page.margins.bottom;
    if (pdf.y > bottom - 75) pdf.addPage();
    pdf
      .moveDown()
      .fontSize(14)
      .fillColor("#123c34")
      .text(section.heading)
      .moveDown(0.4);
    pdf.fontSize(10).fillColor("#162e2b");
    if (!section.rows.length) pdf.text("Belum ada data pada periode ini.");
    for (const row of section.rows) {
      const lines = row
        .map(
          (cell, index) =>
            section.columns[index] +
            " · " +
            (typeof cell === "string"
              ? cell.replace(/[\r\n\t]+/g, " ")
              : formatMoney(cell.rupiah)),
        )
        .join("\n");
      if (pdf.y + pdf.heightOfString(lines) > bottom - 10) pdf.addPage();
      pdf.text(lines).moveDown(0.6);
    }
  }
  pdf.end();
  return Uint8Array.from(await content);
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
