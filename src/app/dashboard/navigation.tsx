import Link from "next/link";
import type { FinanceView } from "@/modules/finance/input";
export const titles: Record<FinanceView, string> = {
  ledger: "Transaksi kas",
  members: "Anggota",
  categories: "Kategori",
  contributions: "Jenis iuran",
  rates: "Riwayat tarif",
  invoices: "Tagihan dan tunggakan",
  payments: "Pembayaran",
  proofs: "Verifikasi bukti",
  activity: "Aktivitas kas",
};
export function CashNav({ current }: { current?: FinanceView }) {
  return (
    <nav className="cash-nav" aria-label="Pengelolaan kas">
      <Link href="/dashboard" aria-current={!current ? "page" : undefined}>
        Ringkasan
      </Link>
      {Object.entries(titles).map(([key, label]) => (
        <Link
          key={key}
          href={"/dashboard/" + key}
          aria-current={key === current ? "page" : undefined}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
