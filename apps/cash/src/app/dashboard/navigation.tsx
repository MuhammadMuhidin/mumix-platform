import Link from "next/link";
import type { FinanceView } from "@/modules/finance/input";

export const titles: Record<FinanceView, string> = {
  ledger: "Cashflow",
  members: "Anggota",
  categories: "Kategori",
  contributions: "Jenis iuran",
  rates: "Riwayat tarif",
  invoices: "Tagihan dan tunggakan",
  payments: "Pembayaran",
  bookings: "Booking pembayaran",
  proofs: "Verifikasi bukti",
  activity: "Aktivitas kas",
};
type Tab = FinanceView | "reports" | "transparency" | "settings";
const navigation = [
  ["", "Ringkasan"],
  ["ledger", "Cashflow"],
  ["members", "Anggota"],
  ["contributions", "Iuran"],
  ["payments", "Pembayaran"],
  ["bookings", "Booking"],
  ["proofs", "Verifikasi"],
  ["reports", "Laporan"],
  ["activity", "Aktivitas"],
  ["transparency", "Transparansi"],
  ["settings", "Pengaturan"],
] as const;
const groups = {
  ledger: [
    ["ledger", "Transaksi kas"],
    ["categories", "Kategori"],
  ],
  contributions: [
    ["contributions", "Jenis iuran"],
    ["rates", "Riwayat tarif"],
    ["invoices", "Tagihan dan tunggakan"],
  ],
} as const;
export function CashNav({ current = "" }: { current?: Tab | "" }) {
  const group =
    current === "categories"
      ? "ledger"
      : current === "rates" || current === "invoices"
        ? "contributions"
        : current;
  const secondary =
    group === "ledger" || group === "contributions" ? groups[group] : null;
  return (
    <>
      <nav className="tabs" aria-label="Pengelolaan kas">
        {navigation.map(([key, label]) => (
          <Link
            key={key}
            href={"/dashboard" + (key ? "/" + key : "")}
            prefetch={false}
            aria-current={key === group ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
      {secondary && (
        <nav className="subnav" aria-label="Bagian kas">
          {secondary.map(([key, label]) => (
            <Link
              key={key}
              href={"/dashboard/" + key}
              prefetch={false}
              aria-current={key === current ? "page" : undefined}
            >
              {label}
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}
