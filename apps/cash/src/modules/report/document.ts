import type { PrivateReport } from "./service";
import type { PublicPortal } from "@/modules/transparency/dto";
import { reportLabels } from "./labels";

export type Cell = string | { rupiah: string };
type Section = { heading: string; columns: string[]; rows: Cell[][] };
export type ReportDocument = {
  title: string;
  from: string;
  to: string;
  asOf: string;
  timezone: string;
  privacy: string;
  sections: Section[];
};

function metric(
  heading: string,
  pairs: [string, string | undefined][],
): Section {
  return {
    heading,
    columns: ["Uraian", "Nominal (IDR)"],
    rows: pairs.flatMap(([name, value]) =>
      value === undefined ? [] : [[name, { rupiah: value }]],
    ),
  };
}

export function privateDocument(report: PrivateReport): ReportDocument {
  const { from, to, asOf, timezone, totals } = report;
  return {
    title: "Laporan kas",
    from,
    to,
    asOf: asOf.toISOString(),
    timezone,
    privacy: "Privat",
    sections: [
      metric("Ringkasan kas", [
        ["Saldo awal", totals.opening],
        ["Pemasukan", totals.income],
        ["Pengeluaran", totals.expense],
        ["Saldo akhir", totals.closing],
      ]),
      metric("Ringkasan tagihan iuran", [
        ["Total iuran", totals.billed],
        ["Lunas", totals.paid],
        ["Belum lunas", totals.unpaid],
        ["Tunggakan periode", totals.period_arrears],
      ]),
      {
        heading: "Pemasukan dan pengeluaran",
        columns: ["Tanggal", "Arah", "Jenis", "Keterangan", "Nominal (IDR)"],
        rows: report.ledger.map((e) => [
          e.day,
          reportLabels[e.direction],
          reportLabels[e.kind],
          e.note,
          { rupiah: e.amount },
        ]),
      },
      {
        heading: "Tagihan iuran dan tunggakan",
        columns: [
          "Jatuh tempo",
          "Bulan iuran",
          "Anggota",
          "Jenis iuran",
          "Status saat laporan dibuat",
          "Nominal (IDR)",
        ],
        rows: report.invoices.map((i) => [
          i.day,
          i.period,
          i.member,
          i.contribution,
          reportLabels[i.status],
          { rupiah: i.amount },
        ]),
      },
      {
        heading: "Pembayaran dan pembalikan",
        columns: ["Tanggal kas", "Anggota", "Metode", "Jenis", "Nominal (IDR)"],
        rows: report.payments.map((p) => [
          p.day,
          p.member,
          reportLabels[p.method],
          reportLabels[p.status],
          { rupiah: p.amount },
        ]),
      },
    ],
  };
}

export function publicDocument(
  portal: PublicPortal & { period: NonNullable<PublicPortal["period"]> },
): ReportDocument {
  const data = portal.data;
  const sections = [
    metric("Ringkasan kas", [
      ["Saldo awal", data?.opening],
      ["Pemasukan", data?.income],
      ["Pengeluaran", data?.expense],
      ["Saldo akhir", data?.balance],
    ]),
    metric("Tagihan iuran", [
      ["Total iuran", data?.contributions?.billed],
      ["Lunas", data?.payments?.paid],
      ["Belum lunas", data?.payments?.unpaid],
      ["Tunggakan periode", data?.payments?.arrears],
    ]),
  ].filter((section) => section.rows.length);
  if (data?.payments)
    sections.push({
      heading: "Status pembayaran",
      columns: ["Status", "Jumlah tagihan"],
      rows: [
        ["Lunas", String(data.payments.paidCount)],
        ["Belum jatuh tempo", String(data.payments.unpaidCount)],
        ["Menunggak", String(data.payments.overdueCount)],
      ],
    });
  if (data?.transactions)
    sections.push({
      heading: "Transaksi publik terbaru (maks. 100)",
      columns: ["Tanggal", "Arah", "Jenis", "Keterangan publik", "Nominal (IDR)"],
      rows: data.transactions.map((e) => [
        e.day,
        reportLabels[e.direction],
        reportLabels[e.kind],
        e.description ?? "",
        { rupiah: e.amount },
      ]),
    });
  return {
    title: "Laporan publik · " + portal.name,
    ...portal.period,
    privacy: "Publik",
    sections,
  };
}
