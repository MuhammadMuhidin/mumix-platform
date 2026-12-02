import PDFDocument from "pdfkit";
import path from "node:path";
import { formatMoney } from "@/modules/finance/input";
import { dateLabel, snapshotLabel } from "./labels";
import type { Cell, ReportDocument } from "./document";

const ink = "#18342f", muted = "#526862", accent = "#126451";
const margin = 36, pad = 7, fontSize = 9.5;
const segmenter = new Intl.Segmenter("id", { granularity: "grapheme" });

// Measure using the actual embedded font. Preserve long identifiers and words,
// breaking only where necessary; never cap the line count or use ellipses.
export function wrapPdfText(value: string, width: number, measure: (text: string) => number): string[] {
  if (!(width > 0)) throw new RangeError("Lebar kolom tidak valid");
  const lines: string[] = [];
  for (const paragraph of value.replace(/\r\n?/g, "\n").split("\n")) {
    let line = "";
    for (const word of paragraph.trim().split(/\s+/u).filter(Boolean)) {
      const candidate = line ? line + " " + word : word;
      if (measure(candidate) <= width) { line = candidate; continue; }
      if (line) { lines.push(line); line = ""; }
      if (measure(word) <= width) { line = word; continue; }
      for (const { segment } of segmenter.segment(word)) {
        if (line && measure(line + segment) > width) { lines.push(line); line = ""; }
        line += segment;
      }
    }
    lines.push(line);
  }
  return lines;
}

const valueOf = (cell: Cell) => typeof cell === "string" ? cell : formatMoney(cell.rupiah);
export async function renderPdf(report: ReportDocument): Promise<Uint8Array<ArrayBuffer>> {
  const wide = report.sections.some(section => section.columns.length >= 5);
  const fontDir = path.join(process.cwd(), "node_modules/@fontsource/noto-sans/files");
  const pdf = new PDFDocument({
    size: "A4", layout: wide ? "landscape" : "portrait", margin,
    font: path.join(fontDir, "noto-sans-latin-400-normal.woff"),
    info: { Title: report.title },
  });
  pdf.registerFont("Heading", path.join(fontDir, "noto-sans-latin-700-normal.woff"));
  pdf.registerFont("Body", path.join(fontDir, "noto-sans-latin-400-normal.woff"));
  const content = new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    pdf.on("data", (chunk: Buffer) => chunks.push(chunk));
    pdf.on("error", reject);
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
  });
  const width = pdf.page.width - 2 * margin;
  const bottom = pdf.page.height - margin - 25;
  let y = margin, page = 1;
  const font = (bold: boolean, size: number, color: string) =>
    pdf.font(bold ? "Heading" : "Body").fontSize(size).fillColor(color);
  const wrap = (s: string, w: number) => wrapPdfText(s, w, t => pdf.widthOfString(t));
  const lineHeight = () => pdf.currentLineHeight(true) + 2;
  const draw = (lines: string[], x: number, top: number, w: number, right = false) => {
    const step = lineHeight();
    lines.forEach((line, i) => {
      const left = right ? x + Math.max(0, w - pdf.widthOfString(line)) : x;
      pdf.text(line, left, top + i * step, { lineBreak: false });
    });
  };
  const rule = (at: number) => pdf.moveTo(margin, at).lineTo(margin + width, at).lineWidth(0.6).strokeColor("#d3dfdb").stroke();
  const footer = () => {
    rule(bottom + 9);
    font(false, 8, muted);
    draw(["MUMIX CASH"], margin, bottom + 15, width);
    draw(["Halaman " + page], margin, bottom + 15, width, true);
  };
  const newPage = () => {
    footer(); pdf.addPage(); page++; y = margin;
    font(true, 10, accent);
    draw(["MUMIX CASH  /  Dokumen keuangan"], margin, y, width);
    y += 23; rule(y); y += 13;
  };
  pdf.rect(margin, y, 28, 3).fill(accent);
  y += 14;
  font(true, 10, accent); draw(["MUMIX CASH"], margin, y, width); y += 21;
  font(true, 23, ink);
  const title = wrap(report.title, width);
  draw(title, margin, y, width); y += title.length * lineHeight() + 9;
  font(false, 10, muted);
  for (const info of [
    "Periode: " + dateLabel(report.from) + " – " + dateLabel(report.to),
    "Akses: " + report.privacy,
    "Waktu laporan: " + snapshotLabel(report.asOf, report.timezone) + " · " + report.timezone,
  ]) {
    const lines = wrap(info, width);
    draw(lines, margin, y, width); y += lines.length * lineHeight() + 2;
  }
  y += 9; rule(y); y += 15;

  for (const section of report.sections) {
    const count = section.columns.length;
    if (!count) continue;
    const monetary = section.columns.map((col, i) => /nominal/i.test(col) || (section.rows.length > 0 && section.rows.every(row => typeof row[i] === "object")));
    font(false, fontSize, ink);
    const weights = section.columns.map((col, i) => {
      if (monetary[i]) {
        // Keep even full-width signed bigint amounts intact whenever possible.
        return Math.min(width * .45, section.rows.reduce((max, row) => Math.max(max, pdf.widthOfString(valueOf(row[i] ?? "")) + 2 * pad), 105));
      }
      if (count === 2) return i === 0 ? 110 : 260;
      if (/keterangan|anggota|jenis iuran|referensi/i.test(col)) return 155;
      if (/status|jenis/i.test(col)) return 112;
      return 84;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    const widths = weights.map(w => width * w / total);
    const xs = widths.map((_, i) => margin + widths.slice(0, i).reduce((a, b) => a + b, 0));
    font(true, fontSize, "#ffffff");
    const headers = section.columns.map((col, i) => wrap(col, widths[i] - 2 * pad));
    const headerHeight = Math.max(...headers.map(l => l.length)) * lineHeight() + 2 * pad;
    const heading = (continued: boolean) => {
      font(true, 13, accent);
      const lines = wrap(section.heading + (continued ? " (lanjutan)" : ""), width);
      draw(lines, margin, y, width); y += lines.length * lineHeight() + 6;
      pdf.rect(margin, y, width, headerHeight).fill(accent);
      font(true, fontSize, "#ffffff");
      headers.forEach((lines, i) => draw(lines, xs[i] + pad, y + pad, widths[i] - 2 * pad, monetary[i]));
      y += headerHeight;
    };
    if (y + headerHeight + 75 > bottom) newPage();
    heading(false);
    if (!section.rows.length) {
      font(false, fontSize, muted); draw(["Belum ada data pada periode ini."], margin + pad, y + pad, width - 2 * pad);
      y += lineHeight() + 2 * pad;
    }
    for (const [index, row] of section.rows.entries()) {
      font(false, fontSize, ink);
      const lines = section.columns.map((_, i) => wrap(valueOf(row[i] ?? ""), widths[i] - 2 * pad));
      const step = lineHeight(), longest = Math.max(...lines.map(l => l.length));
      const height = longest * step + 2 * pad;
      const freshCapacity = bottom - margin - 75 - headerHeight;
      if (y + height > bottom && height <= freshCapacity) { newPage(); heading(true); }
      let offset = 0;
      while (offset < longest) {
        const capacity = Math.floor((bottom - y - 2 * pad) / step);
        if (capacity < 1) { newPage(); heading(true); continue; }
        const take = Math.min(capacity, longest - offset);
        const h = take * step + 2 * pad;
        pdf.rect(margin, y, width, h).fill(index % 2 ? "#f2f7f5" : "#ffffff");
        font(false, fontSize, ink);
        lines.forEach((cell, i) => draw(cell.slice(offset, offset + take), xs[i] + pad, y + pad, widths[i] - 2 * pad, typeof row[i] === "object"));
        y += h; rule(y); offset += take;
        if (offset < longest) { newPage(); heading(true); }
      }
    }
    y += 19;
  }
  footer(); pdf.end();
  return Uint8Array.from(await content);
}
